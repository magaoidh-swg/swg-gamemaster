/**
 * The made-up game the scenarios run against: one fake Docker container that plays the game server, its GM
 * bridge, its event file and the chat server's inbox, for the service started as it runs in production
 * (`dist/swg-source-mcp.mjs`, its own process). Nothing here talks to a real game. Every name is made up.
 *
 * It answers as the bridge's protocol says (docs/design/gm-bridge-protocol.md), as far as a scenario needs:
 * hello (bridge 10 final, as `helloTen` of the tests answers it), ping, whois, the async player verbs with a result event (inspect, situation,
 * inventory, quest, chronicle, grant, act and the rest), tell, the planets' maps and the place check through
 * eval, and the lookups in the game's tables. The made-up game of the tests (`drivers/swg-source/story.test.ts`)
 * is the fuller one; this one keeps only what an agent's turn touches, and what each scenario says of its
 * characters.
 */
import type { ExecReply, FakeContainer } from "../../../packages/docker-engine/fake-docker.js";
import { answerQuestRead, fakeQuestFiles } from "../quest-items.fixture.js";
import { LOG_FILES_SH } from "../../../packages/core/game-log.js";
import { helloTen } from "../hello.fixture.js";

/** One character of the made-up game, as a scenario sets it. */
export interface Character {
  level: number;
  profession?: string;
  /** The account is in the game's admin table, at this level. */
  admin?: number;
  /** Static item names or templates the inventory holds. */
  inventory?: string[];
  /** Quests and how each stands, in the words the bridge's status answers with. */
  quests?: Record<string, string>;
  credits?: number;
}

export interface GameState {
  characters: Record<string, Character>;
  /** Names the game's tables do not have (every other name is known). */
  unknown?: string[];
  /** Items a ground quest of the game (legacy_head_start) puts into the inventory: what makes an item a quest item for support. */
  questItems?: string[];
  /**
   * What the audit report reads of the game's own files (drivers/swg-source/audit.ts): its two logging cfg files, and
   * its log files by their path under `exe/linux` (game-log.fixture.ts has lines in the game's format). Unset: none.
   */
  logs?: { options?: string; targets?: string; files?: Record<string, { text: string; modified: number }> };
}

/** One call the game's bridge received. */
export interface BridgeCall {
  method: string;
  params: Record<string, string>;
}

export interface MadeUpGame {
  container: FakeContainer;
  /** Every bridge call, in order. */
  calls: BridgeCall[];
  /** The tells the game was asked to send: `from -> to: text`. */
  told: string[];
  /** How many times the service has read the chat inbox: the intake starts at its end, so tells are written after the first read. */
  inboxReads(): number;
  /** A player tells a name: one line in the chat server's inbox. */
  tell(from: string, to: string, text: string): void;
}

/** The planets that run, and the number of each one's process. */
const ZONES: Record<string, string> = { tatooine: "13", naboo: "10", corellia: "11" };
/** The places on each planet's map: category, sub, x, z, name. */
const MAPS: Record<string, string[]> = {
  tatooine: ["cantina||3468|-4855|Mos Eisley", "starport||3600|-4780|Mos Eisley", "bank||3499|-4944|Mos Eisley", "cantina||-1271|-3590|Bestine"],
  naboo: ["cantina||-5200|4150|Theed", "starport||-4860|4160|Theed"],
  corellia: ["cantina||-150|-4720|Coronet", "starport||-60|-4640|Coronet"],
};
/** The made-up time of every event. */
const TS = "2026-12-17T12:00:00.000Z";

export function madeUpGame(state: GameState): MadeUpGame {
  const calls: BridgeCall[] = [];
  const told: string[] = [];
  const unknown = new Set(state.unknown ?? []);
  // one made-up ground quest that puts each quest item into the inventory (quest-items.ts reads its table)
  const questFiles = fakeQuestFiles({ legacy_head_start: { title: "Legacy Head Start", tasks: (state.questItems ?? []).map((item) => ({ ATTACH_SCRIPT: "quest.task.ground.give_item", ITEM_TO_GIVE: item, NUM_TO_GIVE: "1", CREATE_ITEM: "1" })) } });
  let events = Buffer.alloc(0);
  let inbox = Buffer.alloc(0);
  let reads = 0;
  let next = 9000;
  const who = (name: string | undefined) => state.characters[(name ?? "").toLowerCase()];
  const planetOf = (pid: string | undefined) => Object.entries(ZONES).find(([, p]) => p === pid)?.[0];
  const result = (id: string | undefined, ok: boolean, detail: string, player?: string, objects?: string[]) => {
    events = Buffer.concat([events, Buffer.from(`${JSON.stringify({ ts: TS, type: "result", id, ok, ...(player ? { player } : {}), detail, ...(objects ? { objects } : {}) })}\n`)]);
  };
  const tail = (file: Buffer, offset: number, max: number): ExecReply => ({
    code: 0,
    stdout: Buffer.concat([Buffer.from(`SIZE ${file.length} 100\n`), offset < file.length ? file.subarray(offset, offset + max) : Buffer.alloc(0)]),
  });

  /** A player verb: refused at once for a character the game does not have, otherwise a result event. */
  function playerVerb(method: string, p: Record<string, string>): string {
    const c = who(p.player);
    if (!c) return `ERROR ${p.id} player: no character of that name is online`;
    let detail = "done";
    let objects: string[] | undefined;
    if (method === "inspect") {
      detail = `level=${c.level} profession=${c.profession ?? "smuggler_1a"} faction=neutral scene=tatooine x=3470 y=5 z=-4850 indoors=0 cash=${c.credits ?? 1200} bank=0 skills=12 quests_active=${Object.keys(c.quests ?? {}).length} quests_completed=3 god=false admin=${c.admin !== undefined} ${c.admin !== undefined ? `adminLevel=${c.admin}` : ""}`.trim();
    } else if (method === "situation") {
      detail = ["WHERE", "planet: tatooine", "position: 3470 -4850, day", "region: Mos Eisley", "WAR", "tatooine: contested", "CHARACTER", `level ${c.level}, ${c.profession ?? "smuggler_1a"}, health full`, "NEARBY", "a cantina 15 m north-east"].join("\n");
    } else if (method === "inventory") {
      const items = c.inventory ?? [];
      detail = [`${items.length} item(s):`, ...items.map((item, i) => `${4000 + i} ${item}`)].join("\n");
    } else if (method === "quest" || method === "chronicle") {
      const name = p.name ?? p.quest ?? "";
      if (p.action === "status" || p.action === "list") detail = name ? `${name}: ${c.quests?.[name] ?? "not active, not completed"}` : Object.entries(c.quests ?? {}).map(([q, s]) => `${q}: ${s}`).join("\n") || "no active quests";
      else if (p.action === "start") objects = [String(++next)];
    } else if (method === "grant") {
      objects = [String(++next)];
      detail = `granted ${p.kind} ${p.name ?? ""} x${p.count ?? 1}`.replace(/\s+/g, " ");
    } else if (method === "spawn" || method === "scene" || method === "prop") {
      objects = Array.from({ length: Number(p.count ?? 1) }, () => String(++next));
    }
    result(p.id, true, detail, p.player, objects);
    return `OK ${p.id} accepted`;
  }

  /** The bridge, on the console of any game server or of one planet's. */
  function bridge(target: string, method: string, p: Record<string, string>): string {
    calls.push({ method, params: p });
    if (method === "ping") return `OK ${p.id} pong`;
    if (method === "hello") return helloTen(p.id);
    if (method === "whois") return `OK ${p.id} oid=${who(p.player) ? 1 : 0} online=${who(p.player) ? 1 : 0}`;
    if (method === "tell") {
      told.push(`${p.from} -> ${p.to}: ${p.text}`);
      return `OK ${p.id} sent`;
    }
    if (method === "eval") {
      const planet = planetOf(target) ?? "tatooine";
      // the reader of the planets' maps: rows of the planet's map, from a row on
      if (p.from !== undefined) {
        const rows = MAPS[planet] ?? [];
        const from = Number(p.from);
        return `OK ${p.id} scene=${planet} total=${rows.length} from=${from}\\n${rows.slice(from, from + 18).join("\\n")}\\n`;
      }
      // the place check: every point of the made-up game is open ground
      if (p.pts !== undefined) {
        const points = p.pts.split(";");
        const lines = points.map((pt) => {
          const [x, z] = pt.split(",");
          return `p|${x}.0|${z}.0|h=5.0|w=0|d=-|r=0.3|c=0|n=0|b=${p.anchor ? "|v=1" : ""}`;
        });
        return `OK ${p.id} scene=${planet} n=${points.length}\\n${lines.join("\\n")}\\n`;
      }
      return `OK ${p.id} done`;
    }
    if (method === "world" || method === "map" || method === "motd" || method === "news" || method === "broadcast") {
      return p.action === "check" ? `OK ${p.id} alive=${p.oids ?? ""}` : p.action === "place" ? `OK ${p.id} objects=${++next}` : `OK ${p.id} done`;
    }
    if (method === "ask" || method === "waypoint") return playerVerb(method, p);
    return playerVerb(method, p);
  }

  const container: FakeContainer = {
    status: "running",
    startedAt: "2026-12-17T06:00:00.000000000Z",
    restarts: 0,
    image: "swgnge-swg:scenarios",
    onExec(cmd): ExecReply | undefined {
      if (cmd[0] === "sh" && cmd[2]?.includes("ServerConsole")) {
        if (cmd[5] === "game enumerate") return { code: 0, stdout: `4, 280, 10.0.0.3, database\n${Object.entries(ZONES).map(([zone, pid]) => `${pid}, ${Number(pid) + 287}, 10.0.0.3, ${zone}\n`).join("")}` };
        const line = /^game (any|\d+) runScript gm\.gm_bridge (\w+) (.*)$/.exec(cmd[5] ?? "");
        if (!line) return { code: 0, stdout: "" };
        const params = Object.fromEntries(new URLSearchParams((line[3] ?? "").replace(/\+/g, "%2B")));
        return { code: 0, stdout: `${bridge(line[1] ?? "any", line[2] ?? "", params)}\n` };
      }
      // the tail of a file: the bridge's events, or the chat server's inbox
      if (cmd[0] === "sh" && cmd[2]?.includes("SIZE")) {
        const path = cmd[4] ?? "";
        if (path.endsWith("agent-inbox.jsonl")) {
          reads += 1;
          return tail(inbox, Number(cmd[5]), Number(cmd[6]));
        }
        return tail(events, Number(cmd[5]), Number(cmd[6]));
      }
      // a script written, compiled and tidied away (eval, and the reader of the planets' maps)
      if (cmd[0] === "sh" && /cat > |javac|keep=/.test(cmd[2] ?? "")) return { code: 0, stdout: "" };
      // the ground quests' tables: which items a quest gives
      const questRead = answerQuestRead(cmd, (relative) => `/swg-main/${relative}`, questFiles);
      if (questRead) return questRead;
      const logs = answerGameLogs(cmd, state.logs);
      if (logs) return logs;
      if (cmd[0] === "grep") return grep(cmd, events);
      // who is online is read from the chat server's log and database: the made-up game has none, so it is not known
      if (cmd[0] === "sqlite3") return { code: 2, stdout: "", stderr: "the made-up game has no chat database" };
      if (cmd[0] === "awk" || cmd[0] === "test" || cmd[0] === "ls") {
        // a lookup in one of the game's tables: is the name there, or which names are like it
        const name = cmd.find((c) => c.startsWith("n="))?.slice(2);
        const word = cmd.find((c) => c.startsWith("w="))?.slice(2);
        if (name !== undefined) return { code: unknown.has(name) ? 1 : 0, stdout: "" };
        if (word !== undefined) return { code: 0, stdout: NAMES.filter((w) => w.includes(word)).join("\n") + "\n" };
        if (cmd[0] === "test") return { code: [...unknown].some((u) => cmd[2]?.includes(u)) ? 1 : 0, stdout: "" };
        return { code: 0, stdout: "legacy_head_start.tab\ncrime_scene_cleanup.tab\n" };
      }
      return undefined;
    },
  };

  return {
    container,
    calls,
    told,
    inboxReads: () => reads,
    tell(from, to, text) {
      inbox = Buffer.concat([inbox, Buffer.from(`${JSON.stringify({ ts: new Date().toISOString(), type: "tell", from, to, text })}\n`)]);
    },
  };
}

/**
 * The game's logging cfg files and log files, as the audit report reads them: `cat` of a cfg file, the listing of a
 * log and its rolled-over files (LOG_FILES_SH), and `tail -c` of one. Undefined for any other exec.
 */
export function answerGameLogs(cmd: readonly string[], logs: GameState["logs"]): ExecReply | undefined {
  if (cmd[0] === "cat" && /exe\/linux\/(localOptions|logServerTargets)\.cfg$/.test(cmd[2] ?? "")) {
    const text = cmd[2]?.endsWith("localOptions.cfg") ? logs?.options : logs?.targets;
    return text === undefined ? { code: 1, stdout: "", stderr: "cat: No such file or directory" } : { code: 0, stdout: text };
  }
  const files = Object.entries(logs?.files ?? {});
  if (cmd[0] === "sh" && cmd[2] === LOG_FILES_SH) {
    const base = cmd[4] ?? "";
    const root = base.slice(0, base.lastIndexOf("/exe/linux/"));
    const rows = files
      .map(([k, f]) => ({ path: `${root}/exe/linux/${k}`, f }))
      .filter((r) => r.path === base || r.path.startsWith(`${base}-`) || r.path.startsWith(`${base}.`))
      .map((r) => `F ${Buffer.byteLength(r.f.text)} ${r.f.modified} ${r.path}\n`);
    return { code: 0, stdout: `${rows.join("")}END\n` };
  }
  if (cmd[0] === "tail" && cmd[1] === "-c") {
    const f = files.find(([k]) => cmd[4]?.endsWith(`/exe/linux/${k}`))?.[1];
    if (!f) return { code: 1, stdout: "", stderr: "tail: cannot open" };
    const bytes = Buffer.from(f.text);
    return { code: 0, stdout: bytes.subarray(Math.max(0, bytes.length - Number(cmd[2]))).toString("utf8") };
  }
  return undefined;
}

/**
 * The game's database, as far as the audit report reads it (audit.ts teamScript): the team's characters and their
 * bazaar listings, as rows `T|<oid>|<station id>|<name>` and `L|<seller oid>|<item>|<buy now>|<minimum bid>|<active>`.
 */
export function madeUpDatabase(rows: readonly string[]): FakeContainer {
  return {
    status: "running",
    startedAt: "2026-12-17T06:00:00.000000000Z",
    restarts: 0,
    image: "oracle-free:scenarios",
    onExec(cmd, input): ExecReply | undefined {
      if (cmd[0] !== "sqlplus") return undefined;
      const script = input?.toString("utf8") ?? "";
      if (/from players p where p\.station_id in/.test(script)) return { code: 0, stdout: `\n${rows.join("\n")}\nE|\n` };
      return { code: 0, stdout: "\nE|\n" };
    },
  };
}

/** The creatures of the made-up game and their levels: a beginner's, a veteran's, and between. */
const CREATURES: ReadonlyArray<[string, number, string]> = [
  ["kreetle", 3, "a small insect of the dunes"],
  ["womp_rat", 4, "a desert rodent"],
  ["mynock", 6, "a winged parasite"],
  ["thug", 10, "a street thug"],
  ["tusken_raider", 20, "a Sand People raider"],
  ["tusken_raider_elite", 60, "a Sand People war leader"],
  ["rancor_mutant", 75, "a mutated rancor"],
  ["acklay", 80, "an arena beast"],
  ["krayt_dragon_ancient", 90, "an ancient krayt dragon"],
];
/** The rows of the made-up game's tables, by the end of each table's path. Lines 1 and 2 of a real table are its header. */
const TABLES: Record<string, string[]> = {
  "mob/creatures.tab": CREATURES.map(([name, level, what]) => `${name}\t${level}\t${what}`),
  "master_item/master_item.tab": ["item_quest_datapad\tA quest datapad", "item_legacy_rifle_e11\tThe Legacy quest's rifle", "item_stimpack_a\tA small stimpack", "item_medpack_b\tA medpack"],
  // the chronicles' relics: book, page, slot, the relic, its kind of task, and the level of its creature
  "collection/collection.tab": [
    ...CREATURES.map(([name, level], i) => `saga_relic_book\tpage_kill\t${i + 1}\trelic_destroy_${name}\tKill\t${level}`),
    "saga_relic_book\tpage_go\t1\trelic_goto_global_generic\tLocation\t1",
    "saga_relic_book\tpage_talk\t1\trelic_comm_generic\tMessage\t1",
  ],
};

/** Every name the made-up game's tables hold, and its quests: what a lookup "like this word" finds. */
const NAMES = [
  ...Object.values(TABLES).flatMap((rows) =>
    rows.map((r) => {
      const cells = r.split("\t");
      return cells.find((c) => c.startsWith("relic_")) ?? cells[0] ?? "";
    }),
  ),
  "legacy_head_start",
  "crime_scene_cleanup",
].filter(Boolean);

/**
 * The service's searches of the game's files: a table's rows (`grep -n` of one table, `grep -rnIH` under a folder),
 * the game's own events by an id, and the chat server's log (none here).
 */
function grep(cmd: readonly string[], events: Buffer): ExecReply {
  const at = cmd.indexOf("-e");
  const text = (cmd[at + 1] ?? "").toLowerCase();
  const target = cmd[cmd.length - 1] ?? "";
  if (target.endsWith(".jsonl")) {
    const lines = events.toString("utf8").split("\n").filter((l) => l && (cmd.includes("-E") ? /"type":"(login|logout)"/.test(l) : l.toLowerCase().includes(text)));
    return { code: lines.length ? 0 : 1, stdout: lines.map((l) => `${l}\n`).join("") };
  }
  if (cmd.includes("-E") && text.includes("registrar")) return { code: 2, stdout: "", stderr: "the made-up game has no chat log" };
  const out: string[] = [];
  for (const [table, rows] of Object.entries(TABLES)) {
    const path = target.endsWith(table) ? target : `${target.replace(/\/+$/, "")}/${table}`;
    // one table asked by its path, or every table under a folder that holds it
    if (!target.endsWith(table) && !cmd.includes("-rnIH")) continue;
    rows.forEach((row, i) => {
      if (row.toLowerCase().includes(text)) out.push(cmd.includes("-rnIH") ? `${path}:${i + 3}:${row}` : `${i + 3}:${row}`);
    });
  }
  return { code: out.length ? 0 : 1, stdout: out.map((l) => `${l}\n`).join("") };
}
