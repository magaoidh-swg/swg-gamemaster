// bun run agents:setup: what an agent who works on this repository needs beyond what is in git.
//
// 1. The third-party skills pinned in scripts/agent-skills.json, fetched at their commit and
//    copied into .agents/skills/ (Codex and the harnesses that read it) and .claude/skills/
//    (Claude Code). Git ignores them: every clone fetches the pinned version.
// 2. The shared SWG agent skills (magaoidh-swg/swg-agent-skills), installed from the release
//    pinned in swg-agent-skills.lock.json by tools/install-skills.mjs (apply, then check). Git
//    ignores what it writes. No harness plugin is installed: one route per skill.
//
// The documentation servers need no step: .mcp.json and .codex/config.toml declare them.
// Flags: --no-shared skips step 2. Run it again to update; it replaces what it copied.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { basename, join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const LIST = JSON.parse(readFileSync(join(ROOT, "scripts/agent-skills.json"), "utf8"));
const CACHE = join(ROOT, ".agents/.cache");
const TARGETS = [".agents/skills", ".claude/skills"];
const noShared = process.argv.includes("--no-shared");

// On Windows a command line may be a .cmd, which only a shell starts. Every argument
// here is fixed text of this script or of agent-skills.json, so one command line is safe.
const WINDOWS = process.platform === "win32";
const spawn = (command, args, options) => (WINDOWS ? spawnSync([command, ...args].join(" "), { ...options, shell: true }) : spawnSync(command, args, options));

function run(command, args, cwd = ROOT) {
  const done = spawn(command, args, { cwd, stdio: "pipe", encoding: "utf8" });
  if (done.status !== 0) throw new Error(`${command} ${args.join(" ")}: ${(done.stderr || done.stdout || String(done.error ?? "")).trim()}`);
  return done.stdout.trim();
}

/** The pinned commit of a source, with only the skills' folders checked out. */
function fetchSource({ repo, commit, skills }) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`${repo}: the commit must be a full sha, not ${commit}`);
  const dir = join(CACHE, `${repo.replace("/", "-")}-${commit.slice(0, 12)}`);
  if (!existsSync(join(dir, ".git"))) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    run("git", ["init", "-q"], dir);
    run("git", ["remote", "add", "origin", `https://github.com/${repo}.git`], dir);
    run("git", ["sparse-checkout", "set", "--no-cone", ...skills.map((s) => `/${s}/`)], dir);
    run("git", ["fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit], dir);
    run("git", ["-c", "advice.detachedHead=false", "checkout", "-q", "FETCH_HEAD"], dir);
  }
  return dir;
}

for (const source of LIST.sources) {
  const dir = fetchSource(source);
  for (const path of source.skills) {
    const name = basename(path);
    if (!existsSync(join(dir, path, "SKILL.md"))) throw new Error(`${source.repo}@${source.commit.slice(0, 12)} has no ${path}/SKILL.md`);
    for (const target of TARGETS) {
      const to = join(ROOT, target, name);
      rmSync(to, { recursive: true, force: true });
      cpSync(join(dir, path), to, { recursive: true });
    }
    console.log(`skill ${name}: ${source.repo}@${source.commit.slice(0, 12)} (${source.licence})`);
  }
}

if (noShared) {
  console.log("shared skills: skipped (--no-shared)");
} else {
  // node, not bun: the installer is tested with Node. Its arguments are fixed text of this script.
  for (const mode of ["apply", "check"]) {
    const done = spawn("node", ["tools/install-skills.mjs", mode, "--lock", "swg-agent-skills.lock.json"], { cwd: ROOT, stdio: "inherit" });
    if (done.status !== 0) throw new Error(`tools/install-skills.mjs ${mode} failed`);
  }
}
