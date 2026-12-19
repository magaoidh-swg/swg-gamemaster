#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Install selected skills of this repository into a checkout, from the exact commit a lock names.
// Node built-ins and git only; runs the same from PowerShell 7 and bash.
//
//   node install-skills.mjs dry-run --lock <lock.json> [--target <dir>] [--source <git url or dir>]
//   node install-skills.mjs apply   --lock <lock.json> [--target <dir>] [--source <git url or dir>]
//   node install-skills.mjs check   --lock <lock.json> [--target <dir>]
//   node install-skills.mjs update-lock --lock <lock.json> --inventory <inventory.json> [--plugins a,b]
//
// dry-run and apply fetch the lock's commit into a temporary repository (or read an existing local
// repository given by --source), rebuild the release inventory from it and refuse unless its digest
// equals the lock's. Only then does apply write. check is offline: it compares the install record
// and the files on disk with the lock. dry-run and check never write into the target.
// Docs: docs/adopting.md in this repository.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const INVENTORY_FORMAT = "swg-agent-skills-inventory/1";
export const LOCK_FORMAT = "swg-agent-skills-lock/1";
export const RECORD_FORMAT = "swg-agent-skills-install/1";
export const RECORD_PATH = ".agents/swg-agent-skills-installed.json";
const SKILLS_DIR = ".agents/skills";
const POINTERS_DIR = ".claude/skills";
const COMMIT = /^[0-9a-f]{40}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RELEASE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const INSTALLER_PATH = "scripts/install-skills.mjs";

export class InstallError extends Error {}
const fail = (message) => { throw new InstallError(message); };
export const sha256 = (data) => createHash("sha256").update(data).digest("hex");

function git(cwd, args, input) {
  const r = spawnSync("git", args, { cwd, input, maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) fail(`git ${args[0]} failed: ${String(r.stderr).trim().split("\n").pop()}`);
  return r.stdout;
}

// A repository-relative path that cannot escape: no absolute, drive, backslash, empty or dot segment.
function safeRelative(path) {
  return typeof path === "string" && path.length > 0 && !path.includes("\\") && !path.includes(":") &&
    path.split("/").every((s) => s !== "" && s !== "." && s !== "..");
}

// Read every file under plugins/ (and this installer) at a commit, refusing links and submodules.
export function readSnapshot(repo, commit) {
  if (!COMMIT.test(commit)) fail(`not a full commit id: ${commit}`);
  const resolved = spawnSync("git", ["rev-parse", "--verify", "--quiet", `${commit}^{commit}`], { cwd: repo, encoding: "utf8" });
  if (resolved.status !== 0 || resolved.stdout.trim() !== commit) fail(`the source does not have commit ${commit}`);
  const entries = git(repo, ["ls-tree", "-r", "-z", "--full-tree", commit, "--", "plugins", INSTALLER_PATH]).toString("utf8").split("\0").filter(Boolean);
  const files = [];
  for (const entry of entries) {
    const [meta, path] = [entry.slice(0, entry.indexOf("\t")), entry.slice(entry.indexOf("\t") + 1)];
    const [mode, type, sha] = meta.split(" ");
    if (!safeRelative(path)) fail(`unsafe path in source: ${JSON.stringify(path)}`);
    if (mode === "120000") fail(`unexpected link in source: ${path}`);
    if (type !== "blob") fail(`unexpected ${type} in source: ${path}`);
    files.push({ path, sha });
  }
  if (files.length) {
    const out = git(repo, ["cat-file", "--batch"], files.map((f) => f.sha).join("\n") + "\n");
    let at = 0;
    for (const f of files) {
      const nl = out.indexOf(10, at);
      const size = Number(out.subarray(at, nl).toString("latin1").split(" ")[2]);
      f.data = out.subarray(nl + 1, nl + 1 + size);
      at = nl + 1 + size + 1;
    }
  }
  return new Map(files.map((f) => [f.path, f.data]));
}

function frontMatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end < 0) return null;
  const raw = {};
  for (const line of lines.slice(1, end)) {
    const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (m) raw[m[1]] = m[2].trim();
  }
  return raw;
}
const unquote = (v) => (/^(['"]).*\1$/.test(v ?? "") ? v.slice(1, -1) : v);

// The release inventory of a snapshot: plugins, versions, skills and every file's digest.
export function buildInventory(snapshot, commit, release) {
  if (!RELEASE.test(release ?? "")) fail(`not a release name: ${release}`);
  const byPlugin = new Map();
  const installer = snapshot.get(INSTALLER_PATH);
  for (const [path, data] of snapshot) {
    if (path === INSTALLER_PATH) continue;
    const [, plugin, ...rest] = path.split("/");
    if (!byPlugin.has(plugin)) byPlugin.set(plugin, []);
    byPlugin.get(plugin).push({ path: rest.join("/"), data });
  }
  const plugins = [];
  const skillOwner = new Map();
  for (const plugin of [...byPlugin.keys()].sort()) {
    const files = byPlugin.get(plugin);
    const json = (p) => {
      const f = files.find((x) => x.path === p);
      if (!f) fail(`plugin ${plugin} has no ${p}`);
      try { return JSON.parse(f.data.toString("utf8")); } catch { fail(`plugin ${plugin}: ${p} is not valid JSON`); }
    };
    const claude = json(".claude-plugin/plugin.json");
    const portable = json("plugin.json");
    if (claude.version !== portable.version) fail(`plugin ${plugin}: manifests disagree on version (${claude.version} and ${portable.version})`);
    if (!/^\d+\.\d+\.\d+$/.test(claude.version ?? "")) fail(`plugin ${plugin}: version must be MAJOR.MINOR.PATCH`);
    const skills = new Map();
    const other = [];
    for (const f of files) {
      const m = /^skills\/([^/]+)\/(.+)$/.exec(f.path);
      const entry = { path: m ? m[2] : f.path, sha256: sha256(f.data) };
      if (!m) { other.push(entry); continue; }
      if (!skills.has(m[1])) skills.set(m[1], []);
      skills.get(m[1]).push(entry);
    }
    const skillList = [];
    for (const name of [...skills.keys()].sort()) {
      if (!NAME.test(name)) fail(`plugin ${plugin}: skill folder name ${name} is not valid`);
      if (skillOwner.has(name)) fail(`duplicate skill name ${name} in plugins ${skillOwner.get(name)} and ${plugin}`);
      skillOwner.set(name, plugin);
      const md = snapshot.get(`plugins/${plugin}/skills/${name}/SKILL.md`);
      if (!md) fail(`skill ${name} has no SKILL.md`);
      if (unquote(frontMatter(md.toString("utf8"))?.name) !== name) fail(`skill ${name}: front matter name must equal its folder`);
      skillList.push({ name, files: skills.get(name).sort((a, b) => (a.path < b.path ? -1 : 1)) });
    }
    plugins.push({ name: plugin, version: claude.version, skills: skillList, files: other.sort((a, b) => (a.path < b.path ? -1 : 1)) });
  }
  return {
    format: INVENTORY_FORMAT, release, commit,
    installer: installer ? { path: INSTALLER_PATH, sha256: sha256(installer) } : null,
    plugins,
  };
}

// The published bytes of an inventory; the lock pins sha256 of exactly these bytes.
export const inventoryText = (inventory) => JSON.stringify(inventory, null, 2) + "\n";

// --- Lock ------------------------------------------------------------------------------------
export function readLock(file) {
  let lock;
  try { lock = JSON.parse(readFileSync(file, "utf8")); } catch { fail(`cannot read the lock ${file}`); }
  if (lock.format !== LOCK_FORMAT) fail(`lock format must be ${LOCK_FORMAT}`);
  if (typeof lock.source !== "string" || !lock.source) fail("lock source is missing");
  if (!RELEASE.test(lock.release ?? "")) fail("lock release is missing or invalid");
  if (!COMMIT.test(lock.commit ?? "")) fail("lock commit must be a full 40-character commit id");
  if (!DIGEST.test(lock.inventory_sha256 ?? "")) fail("lock inventory_sha256 must be a sha256 hex digest");
  if (!Array.isArray(lock.plugins) || !lock.plugins.length || !lock.plugins.every((p) => NAME.test(p))) fail("lock plugins must name at least one plugin");
  if (lock.skills !== undefined && (!Array.isArray(lock.skills) || !lock.skills.every((s) => NAME.test(s)))) fail("lock skills must be a list of skill names");
  if (lock.claude_pointers !== undefined && typeof lock.claude_pointers !== "boolean") fail("lock claude_pointers must be true or false");
  return lock;
}

export function updateLock(lock, inventoryBytes, plugins) {
  const inventory = JSON.parse(inventoryBytes.toString("utf8"));
  if (inventory.format !== INVENTORY_FORMAT) fail(`inventory format must be ${INVENTORY_FORMAT}`);
  const next = { ...lock, release: inventory.release, commit: inventory.commit, inventory_sha256: sha256(inventoryBytes) };
  if (plugins) next.plugins = plugins;
  const known = new Set(inventory.plugins.map((p) => p.name));
  for (const p of next.plugins) if (!known.has(p)) fail(`release ${inventory.release} has no plugin ${p}`);
  return next;
}

// --- Desired files ---------------------------------------------------------------------------
function pointer(name, description, lock) {
  return [
    "---",
    `name: ${name}`,
    `description: ${description}`,
    "---",
    "",
    `# ${name}`,
    "",
    `This is a pointer. The skill is \`${SKILLS_DIR}/${name}/SKILL.md\` from the root of this checkout:`,
    `[open it](../../../${SKILLS_DIR}/${name}/SKILL.md). Read that file, and resolve its \`references/\` and`,
    "`scripts/` from that folder.",
    "",
    `Source: ${lock.source} at commit ${lock.commit} (release ${lock.release}).`,
    "Generated by install-skills.mjs; do not edit. Run its check mode to confirm the revision.",
    "",
  ].join("\n");
}

function markdownLinks(text) {
  const plain = text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  return [...plain.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1])
    .filter((t) => !/^[a-z][a-z0-9+.-]*:/i.test(t) && !t.startsWith("#"));
}

export function desiredFiles(snapshot, inventory, lock) {
  const selected = inventory.plugins.filter((p) => lock.plugins.includes(p.name));
  for (const p of lock.plugins) if (!selected.some((s) => s.name === p)) fail(`release ${inventory.release} has no plugin ${p}`);
  const skills = selected.flatMap((p) => p.skills.map((s) => ({ plugin: p.name, ...s })))
    .filter((s) => !lock.skills || lock.skills.includes(s.name));
  for (const s of lock.skills ?? []) if (!skills.some((k) => k.name === s)) fail(`the selected plugins have no skill ${s}`);
  const files = new Map();
  for (const skill of skills) {
    const base = `plugins/${skill.plugin}/skills/${skill.name}/`;
    const paths = new Set(skill.files.map((f) => f.path));
    for (const f of skill.files) {
      const data = snapshot.get(base + f.path);
      files.set(`${SKILLS_DIR}/${skill.name}/${f.path}`, data);
      if (!f.path.endsWith(".md")) continue;
      for (const target of markdownLinks(data.toString("utf8"))) {
        const parts = [...f.path.split("/").slice(0, -1)];
        for (const seg of decodeURIComponent(target.split("#")[0]).split("/")) {
          if (seg === "..") { if (!parts.length) fail(`broken reference in ${skill.name}/${f.path}: ${target} leaves the skill`); parts.pop(); }
          else if (seg && seg !== ".") parts.push(seg);
        }
        const resolvedPath = parts.join("/");
        if (resolvedPath && !paths.has(resolvedPath) && ![...paths].some((p) => p.startsWith(resolvedPath + "/"))) {
          fail(`broken reference in ${skill.name}/${f.path}: ${target}`);
        }
      }
    }
    if (lock.claude_pointers !== false) {
      const fm = frontMatter(snapshot.get(base + "SKILL.md").toString("utf8"));
      files.set(`${POINTERS_DIR}/${skill.name}/SKILL.md`, Buffer.from(pointer(skill.name, fm.description ?? "", lock)));
    }
  }
  return { files, skills: skills.map((s) => s.name) };
}

// --- Target ----------------------------------------------------------------------------------
// Refuse a link or junction anywhere between the target root and the path, the path included.
function assertNoLinks(root, rel) {
  let at = root;
  for (const seg of rel.split("/")) {
    at = join(at, seg);
    const st = lstatSync(at, { throwIfNoEntry: false });
    if (!st) return;
    if (st.isSymbolicLink()) fail(`unexpected link in the target: ${rel}`);
  }
}

function fileDigest(root, rel) {
  const st = lstatSync(join(root, rel), { throwIfNoEntry: false });
  if (!st) return null;
  if (!st.isFile()) fail(`not a regular file in the target: ${rel}`);
  return sha256(readFileSync(join(root, rel)));
}

function listFiles(root, rel) {
  const dir = join(root, rel);
  const st = lstatSync(dir, { throwIfNoEntry: false });
  if (!st) return [];
  if (st.isSymbolicLink()) fail(`unexpected link in the target: ${rel}`);
  if (!st.isDirectory()) return [rel];
  return readdirSync(dir).flatMap((e) => listFiles(root, `${rel}/${e}`));
}

export function readRecord(root) {
  const file = join(root, RECORD_PATH);
  if (!existsSync(file)) return null;
  assertNoLinks(root, RECORD_PATH);
  let record;
  try { record = JSON.parse(readFileSync(file, "utf8")); } catch { fail(`the install record ${RECORD_PATH} is not valid JSON`); }
  if (record.format !== RECORD_FORMAT || typeof record.files !== "object") fail(`the install record ${RECORD_PATH} is not understood`);
  for (const p of Object.keys(record.files)) {
    if (!safeRelative(p) || !(p.startsWith(SKILLS_DIR + "/") || p.startsWith(POINTERS_DIR + "/"))) fail(`the install record lists a path outside the skill folders: ${p}`);
  }
  return record;
}

const skillFolder = (rel) => rel.split("/").slice(0, 3).join("/");

export function plan(root, desired) {
  const record = readRecord(root);
  const managed = new Map(Object.entries(record?.files ?? {}));
  const problems = [];
  const actions = { add: [], update: [], remove: [], unchanged: [] };
  for (const rel of new Set([...managed.keys(), ...desired.keys(), RECORD_PATH])) assertNoLinks(root, rel);
  for (const [rel, recorded] of managed) {
    const now = fileDigest(root, rel);
    if (now !== null && now !== recorded) problems.push(`locally modified: ${rel}`);
  }
  for (const [rel, data] of desired) {
    const now = fileDigest(root, rel);
    const want = sha256(data);
    if (now === null) actions.add.push(rel);
    else if (now === want) actions.unchanged.push(rel);
    else if (managed.has(rel)) actions.update.push(rel);
    else problems.push(`collision with a file the installer did not write: ${rel}`);
  }
  for (const rel of managed.keys()) if (!desired.has(rel)) actions.remove.push(rel);
  const folders = new Set([...desired.keys()].map(skillFolder));
  for (const folder of folders) {
    for (const rel of listFiles(root, folder)) {
      if (!desired.has(rel) && !managed.has(rel)) problems.push(`unrelated file inside a managed skill folder: ${rel}`);
    }
  }
  return { record, actions, problems };
}

function removeEmptyParents(root, rel) {
  const stops = new Set([SKILLS_DIR, POINTERS_DIR, ".agents", ".claude", ""]);
  let dir = dirname(rel).split("\\").join("/");
  while (!stops.has(dir) && dir !== ".") {
    const abs = join(root, dir);
    if (!existsSync(abs) || readdirSync(abs).length) return;
    rmdirSync(abs);
    dir = dirname(dir).split("\\").join("/");
  }
}

export function apply(root, desired, lock, skills, planned) {
  const { actions } = planned;
  for (const rel of [...actions.add, ...actions.update]) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    assertNoLinks(root, rel);
    const tmp = abs + ".swg-install-tmp";
    writeFileSync(tmp, desired.get(rel));
    renameSync(tmp, abs);
  }
  for (const rel of actions.remove) {
    if (existsSync(join(root, rel))) unlinkSync(join(root, rel));
    removeEmptyParents(root, rel);
  }
  const files = {};
  for (const rel of [...desired.keys()].sort()) files[rel] = sha256(desired.get(rel));
  const record = {
    format: RECORD_FORMAT, source: lock.source, release: lock.release, commit: lock.commit,
    inventory_sha256: lock.inventory_sha256, plugins: [...lock.plugins].sort(), skills: [...skills].sort(),
    claude_pointers: lock.claude_pointers !== false, files,
  };
  mkdirSync(join(root, ".agents"), { recursive: true });
  writeFileSync(join(root, RECORD_PATH), JSON.stringify(record, null, 2) + "\n");
}

// Offline check of a target against its lock: stale record, missing, modified and extra files.
export function check(root, lock) {
  const record = readRecord(root);
  if (!record) return [`not installed: ${RECORD_PATH} is missing`];
  const findings = [];
  const same = (a, b) => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort());
  if (record.commit !== lock.commit || record.inventory_sha256 !== lock.inventory_sha256) {
    findings.push(`stale: installed ${record.release} at ${record.commit}; the lock wants ${lock.release} at ${lock.commit}`);
  }
  if (!same(record.plugins, lock.plugins)) findings.push(`stale: installed plugins ${record.plugins} differ from the lock's ${lock.plugins}`);
  if (lock.skills && !same(record.skills, lock.skills)) findings.push("stale: installed skills differ from the lock's selection");
  if (record.claude_pointers !== (lock.claude_pointers !== false)) findings.push("stale: pointer setting differs from the lock");
  const managed = new Map(Object.entries(record.files));
  for (const [rel, want] of managed) {
    assertNoLinks(root, rel);
    const now = fileDigest(root, rel);
    if (now === null) findings.push(`missing: ${rel}`);
    else if (now !== want) findings.push(`modified: ${rel}`);
  }
  for (const folder of new Set([...managed.keys()].map(skillFolder))) {
    for (const rel of listFiles(root, folder)) if (!managed.has(rel)) findings.push(`extra: ${rel}`);
  }
  return findings;
}

// Fetch the commit into a temporary repository unless the source is a local repository.
export function withSource(source, commit, fn) {
  if (existsSync(source) && lstatSync(source).isDirectory()) return fn(resolve(source));
  const tmp = mkdtempSync(join(tmpdir(), "swg-skills-src-"));
  try {
    git(tmp, ["init", "--quiet", "--bare"]);
    git(tmp, ["fetch", "--quiet", "--depth=1", "--no-tags", source, commit]);
    return fn(tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export function prepare(repo, lock) {
  const snapshot = readSnapshot(repo, lock.commit);
  const inventory = buildInventory(snapshot, lock.commit, lock.release);
  const digest = sha256(inventoryText(inventory));
  if (digest !== lock.inventory_sha256) fail(`the source at ${lock.commit} does not match the lock's inventory digest (release ${lock.release})`);
  return { snapshot, inventory, ...desiredFiles(snapshot, inventory, lock) };
}

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) out[argv[i].slice(2)] = argv[i + 1]?.startsWith("--") || argv[i + 1] === undefined ? true : argv[++i];
    else out._.push(argv[i]);
  }
  return out;
}

export function main(argv) {
  const a = args(argv);
  const mode = a._[0];
  if (!["dry-run", "apply", "check", "update-lock"].includes(mode) || typeof a.lock !== "string") {
    console.error("Usage: node install-skills.mjs <dry-run|apply|check> --lock <file> [--target <dir>] [--source <git url or dir>]\n" +
      "       node install-skills.mjs update-lock --lock <file> --inventory <file> [--plugins a,b]");
    return 2;
  }
  try {
    if (mode === "update-lock") {
      if (typeof a.inventory !== "string") fail("update-lock needs --inventory");
      const next = updateLock(readLock(a.lock), readFileSync(a.inventory), typeof a.plugins === "string" ? a.plugins.split(",") : null);
      writeFileSync(a.lock, JSON.stringify(next, null, 2) + "\n");
      console.log(`lock: ${next.release} at ${next.commit}, inventory sha256 ${next.inventory_sha256}`);
      return 0;
    }
    const lock = readLock(a.lock);
    const root = resolve(typeof a.target === "string" ? a.target : ".");
    if (!existsSync(root) || !lstatSync(root).isDirectory()) fail(`the target is not a directory: ${root}`);
    if (mode === "check") {
      const findings = check(root, lock);
      for (const f of findings) console.log(f);
      const record = readRecord(root);
      console.log(findings.length ? `check: ${findings.length} problem(s)` : `check: OK, ${record.release} at ${record.commit}, ${record.skills.length} skill(s)`);
      return findings.length ? 1 : 0;
    }
    return withSource(typeof a.source === "string" ? a.source : lock.source, lock.commit, (repo) => {
      const { files, skills, inventory } = prepare(repo, lock);
      const own = sha256(readFileSync(fileURLToPath(import.meta.url), "utf8").replace(/\r\n/g, "\n"));
      if (inventory.installer && inventory.installer.sha256 !== own) {
        console.log(`warning: this installer differs from the one in ${lock.release}; refresh it from ${INSTALLER_PATH} at ${lock.commit}`);
      }
      const planned = plan(root, files);
      for (const p of planned.problems) console.log(`refused: ${p}`);
      if (planned.problems.length) fail(`${planned.problems.length} problem(s); nothing was written`);
      const { add, update, remove, unchanged } = planned.actions;
      for (const [label, list] of [["add", add], ["update", update], ["remove", remove]]) for (const rel of list) console.log(`${label}: ${rel}`);
      const summary = `${add.length} to add, ${update.length} to update, ${remove.length} to remove, ${unchanged.length} unchanged`;
      if (mode === "dry-run") { console.log(`dry-run: ${lock.release} at ${lock.commit}: ${summary}; nothing written`); return 0; }
      apply(root, files, lock, skills, planned);
      console.log(`apply: ${lock.release} at ${lock.commit}: ${summary}; ${skills.length} skill(s) installed`);
      return 0;
    });
  } catch (e) {
    if (!(e instanceof InstallError)) throw e;
    console.error(`error: ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = main(process.argv.slice(2));
