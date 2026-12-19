// The documentation outside docs/history/ describes the repository as it is now.
// Two rules are checked here: every relative link resolves, and no page outside
// docs/history/ tells the story of how the repository got here.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { describe, expect, it } from "vitest";

const SKIP = new Set(["node_modules", ".git", "dist", ".venv"]);

function markdownFiles(dir: string, out: string[] = [], ext = ".md"): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) markdownFiles(path, out, ext);
    else if (name.endsWith(ext)) out.push(path.replace(/\\/g, "/"));
  }
  return out;
}

// The shared SWG skills tools/install-skills.mjs installs (its record names them) are another
// repository's documentation, ignored by git: not checked here.
const RECORD = ".agents/swg-agent-skills-installed.json";
const installed: string[] = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, "utf8")).skills : [];
const isInstalled = (f: string) => installed.some((name) => f.startsWith(`.agents/skills/${name}/`) || f.startsWith(`.claude/skills/${name}/`));

// The project site is documentation too: the same two wording rules apply to its pages.
const files = [...markdownFiles("."), ...markdownFiles("site", [], ".html")].filter((f) => !isInstalled(f));
const isHistory = (f: string) => f.startsWith("docs/history/");

describe("documentation", () => {
  it("every relative link points at a file that exists", () => {
    const broken: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = (m[1] ?? "").split("#")[0] ?? "";
        if (!target || /^[a-z]+:/i.test(target)) continue;
        if (!existsSync(normalize(join(dirname(file), target)))) broken.push(`${file} -> ${m[1]}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("the past is kept only in docs/history/", () => {
    // Phrases that narrate a change of course. Version notes and decisions belong in docs/history/.
    const narration = /\b(formerly|used to be|was renamed|renamed from|upgrading from|is becoming|has become|pivot(ed)?|no longer (a|an|the)\b|superseded by|found and fixed|openclaw-swg\b(?!-))/i;
    const found: string[] = [];
    for (const file of files.filter((f) => !isHistory(f))) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (narration.test(line)) found.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("says game master, and names the repository as it is", () => {
    // DungeonMaster (one word) is the name of the Core3 fork's Lua module, an identifier in another repository.
    const old = /dungeon[ -]master|swg-mcp/i;
    const found: string[] = [];
    for (const file of files.filter((f) => !isHistory(f))) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (old.test(line)) found.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("names only tools that exist in the README", () => {
    const headings = (file: string) => [...readFileSync(file, "utf8").matchAll(/^## ([a-z_]+)/gm)].map((x) => x[1]);
    const known = new Set([...headings("docs/tools/swg-source.md"), ...headings("docs/tools/core3.md")]);
    // The README names tools in one place: the table of what the SWG Source driver can do.
    const table = /^## What the SWG Source driver can do\n([\s\S]*?)^## /m.exec(readFileSync("README.md", "utf8"))?.[1] ?? "";
    const named = [...table.matchAll(/`([a-z_]+)`/g)].map((x) => x[1] ?? "");
    expect(named.length).toBeGreaterThan(20);
    expect(named.filter((n) => !known.has(n))).toEqual([]);
  });

  it("docs/history/ has an index that names every file in it", () => {
    const index = readFileSync("docs/history/README.md", "utf8");
    const listed = markdownFiles("docs/history").filter((f) => f !== "docs/history/README.md");
    for (const f of listed) expect(index, f).toContain(f.replace("docs/history/", ""));
  });
});
