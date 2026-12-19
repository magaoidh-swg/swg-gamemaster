/**
 * Use case and worked examples for every tool of this driver. They are
 * appended to each tool's description (so every MCP client's agent reads
 * them), printed in docs/tools/swg-source.md, and checked against the tool's
 * own schema by tool-docs.test.ts: an example that no longer fits fails CI.
 */
import { docLines as lines, type ToolDocs } from "../../packages/core/tool-docs.js";

export const TOOL_DOCS: ToolDocs = {
  approval: {
    when: "After a call of yours answered `waiting for approval <n>`: to see whether a person has approved or refused it, and what the call answered when it ran. At the start of a session, to see what is still waiting. It only reads: nobody approves through a tool.",
    examples: [
      { ask: "Has anyone decided on the grant I asked for?", args: { action: "read", id: 17 } },
      { ask: "What of mine is waiting for a person?", args: { action: "list" } },
      { ask: "What was decided while I was away?", args: { action: "list", all: true } },
    ],
  },
  feedback: {
    when: "In a review of the feedback people left on finished work (the review job): first list what is open, then read the rows whose words point at the same problem. Not for a player's own words: a ticket keeps those.",
    examples: [
      { ask: "What did people say about the last tickets?", args: { action: "list" } },
      { ask: "Read feedback 12 with what it was about.", args: { action: "read", n: 12 } },
    ],
  },
  proposal: {
    when: "In a review, when several feedback rows show the same problem: draft the one lesson, prompt version or issue text that answers it, resting on those rows. A person approves each draft; nothing is live until then.",
    examples: [
      { ask: "Three tickets say Support warped players into walls.", args: { action: "lesson", scope: "name:support", text: "Warp a stuck player to a city's starport or a good spot, never to coordinates near them.", why: "Three players were warped into walls.", feedback: [12, 15, 19] } },
      { ask: "What does Support's prompt say now?", args: { action: "live", slot: "name:support" } },
      { ask: "The ticket tool should say when a plan expires.", args: { action: "issue", title: "Say when a ticket's plan expires", body: "Two people found a plan expired without warning. The ticket's answer could say when it expires.", why: "Feedback 4 and 9: plans expired unseen.", feedback: [4, 9] } },
    ],
  },
  notes: {
    when: "When a player says something the next conversation should know (how they like to be called, a problem they keep having, what they were told would happen), and when a note you were given no longer holds. Not for what happened in a story (story keeps that) or a support problem (ticket keeps that).",
    examples: [
      { ask: "kira asks to be called Captain from now on.", args: { action: "add", player: "kira", name: "support", text: "Prefers to be called Captain." } },
      { ask: "What do we know about kira?", args: { action: "read", player: "kira" } },
      { ask: "She is not stuck on the Legacy quest any more: note 4 no longer holds.", args: { action: "remove", note: 4 } },
    ],
  },
  ticket: {
    when: "Whenever a player reports that something is wrong with their character, and for every step of putting it right: it is the only way the support role changes anything. Also at the start of a session, to see which tickets are open and which wait for a player's answer. Not for a story or a quest you are telling (story), and not to look at a player (your read tools do that; the ticket keeps what you read).",
    examples: [
      { ask: "Which problems are open?", args: { action: "list" } },
      { ask: "kira says: I lost the datapad for the Legacy quest when I died.", args: { action: "open", player: "kira", text: "I lost the datapad for the Legacy quest when I died and now I cannot hand it in." } },
      { ask: "I read her quest and her inventory: the quest is active and the datapad is gone.", args: { action: "verify", ticket: 7, text: "legacy_head_start is active at the hand-in step. The inventory holds no item_quest_datapad. The quest's table gives that item at step 2." } },
      { ask: "He says a trader cheated him yesterday; nothing I can read shows it.", args: { action: "verify", ticket: 8, unverified: true, text: "A trade between two players leaves nothing I can read: no log of it is kept." } },
      { ask: "Propose giving the quest item back.", args: { action: "plan", ticket: 7, text: "Give the quest's datapad back, once: the quest is active and the item it gave is gone.", calls: [{ tool: "grant", args: { player: "kira", kind: "static_item", name: "item_quest_datapad" } }] } },
      { ask: "Was the plan approved? Where does the ticket stand?", args: { action: "read", ticket: 7 } },
      { ask: "The plan is approved: make its next call.", args: { action: "act", ticket: 7 } },
      { ask: "The item is back in her inventory. Ask her whether it is fixed.", args: { action: "ask", ticket: 7 } },
      { ask: "kira answers: yes, got it, thanks.", args: { action: "confirm", ticket: 7, fixed: true, text: "yes, got it, thanks" } },
      { ask: "Close it.", args: { action: "close", ticket: 7, closed_as: "fixed", text: "kira lost the datapad of legacy_head_start when she died. The quest was active and her inventory did not hold the item. One datapad was given back after approval, and she confirmed she has it." } },
      { ask: "Nothing was wrong: the quest needs level 10 and he is level 8.", args: { action: "close", ticket: 9, closed_as: "not_a_fault", text: "The quest will not start because it needs level 10 and the character is level 8. Nothing was changed. He was told." } },
    ],
  },
  status: {
    when: "First call of a session, before a restart, and whenever something seems wrong with the server. Not for one character (inspect).",
    examples: [{ ask: "Is the server up? When did it last save?", args: {} }],
  },
  online: {
    when: "To see who is in the world before acting on someone, and before a restart (it must be empty). Not for a character's details (inspect).",
    examples: [{ ask: "Who is on right now?", args: {} }],
  },
  logs: {
    when: "To find out why something failed: a game server that stopped, a login that did not work, what a player said in a tell. Not for results of your own calls (events).",
    examples: [
      { ask: "Did a game server crash in the last hour?", args: { since: "1h", grep: "FATAL|SIGSEGV|not ready" } },
      { ask: "When did kira last log in?", args: { source: "chat", grep: "kira", tail: 20 } },
    ],
  },
  console: {
    when: "To ask CentralServer about the cluster itself: is it running, which scenes have a server. Read-only; it cannot change anything.",
    examples: [
      { ask: "Is Dathomir's server started?", args: { command: "hasPlanetServer dathomir" } },
      { ask: "Which game servers are running?", args: { command: "game enumerate" } },
    ],
  },
  sql: {
    when: "For what is stored in the world database: accounts, characters, object positions, last login. Works for offline characters. Not for live state such as active quests or current buffs (inspect, quest).",
    examples: [
      { ask: "Which characters exist and when did they last play?", args: { query: "select character_full_name, to_char(last_login_time, 'YYYY-MM-DD HH24:MI') from players order by last_login_time desc" } },
      { ask: "What columns does the PLAYERS table have?", args: { query: "select column_name from user_tab_columns where table_name = 'PLAYERS'" } },
    ],
  },
  find: {
    when: "To explore what the game contains: quest tables, item and creature names, script functions, config keys. This is how you look things up; never run code in the game to explore.",
    examples: [
      { ask: "Which quests belong to the Legacy line?", args: { pattern: "legacy", path: "dsrc/sku.0/sys.shared/compiled/game/datatables/questlist/quest", max: 80 } },
      { ask: "Which script function gives a player credits?", args: { pattern: "public static .* (deposit|transferBankCredits)", regex: true, path: "dsrc/sku.0/sys.server/compiled/game/script/base_class.java" } },
    ],
  },
  read: {
    when: "To read a file find pointed at: a quest table, a script, a config file.",
    examples: [
      { ask: "What does the quest legacy_head_start reward and require?", args: { path: "dsrc/sku.0/sys.shared/compiled/game/datatables/questlist/quest/legacy_head_start.tab" } },
      { ask: "Show the server's custom rules.", args: { path: "exe/linux/localOptions.cfg", from_line: 1, max_lines: 120 } },
    ],
  },
  catalog: {
    when: "To turn what a player asked for (\"a good rifle\", \"a krayt\") into the exact name grant or spawn needs. Always look the name up; do not guess it.",
    examples: [
      { ask: "What rifles can I hand out?", args: { query: "rifle", kind: "item" } },
      { ask: "What is the creature name for a krayt dragon?", args: { query: "krayt", kind: "creature", max: 20 } },
      { ask: "Which chronicle relics send a comm call from a bounty hunter?", args: { query: "relic_comm", kind: "relic", max: 60 } },
      { ask: "Which item did the quest A Speeder For Me give kira, and may support give it back?", args: { query: "A Speeder For Me", kind: "quest_item" } },
      { ask: "Which lair types are there for a bantha hunting ground?", args: { query: "bantha", kind: "lair" } },
      { ask: "What tent can a phase of an arc place?", args: { query: "tent", kind: "prop", max: 20 } },
      { ask: "May I put this crate beside the cantina in Mos Eisley?", args: { query: "object/tangible/container/drum/large_plain_crate_s01.iff", kind: "fit", use: "place", at: "tatooine 3470 -4850" } },
      { ask: "Which Krayt loot tables can be used for a direct roll?", args: { query: "krayt", kind: "loot" } },
      { ask: "Can kira be given this pistol, and why?", args: { query: "weapon_pistol_02_01", kind: "fit", use: "give" } },
    ],
  },
  grant: {
    when: "To give an online character an item, credits, a skill, experience, a buff, or the character-builder terminal. Look the name up with catalog first. Give little: a gift above what the game's own quests pay at the character's level, or over the day's budget, waits for a person (history shows what is left of a character's day).",
    examples: [
      { ask: "I checked an unsettled grant. Read the inventory and clear its claim.", args: { player: "kira", action: "clear_unsettled", request: "request-123" } },
      { ask: "Give kira a DLT-20 rifle.", args: { player: "kira", kind: "static_item", name: "weapon_rifle_02_01" } },
      { ask: "Give kira 2,000 credits for the delivery.", args: { player: "kira", kind: "credits", count: 2000 } },
      { ask: "Roll two rewards from a reviewed Krayt table for kira, who is level 80.", args: { player: "kira", kind: "loot", name: "creature/krayt_dragon_high", count: 2, level: 80 } },
      { ask: "kira's inventory has room now: pay the quest reward she is still owed.", args: { player: "kira", action: "pay_owed", reward: "chronicle:700:0" } },
      { ask: "Give kira the blue frog.", args: { player: "kira", kind: "frog" } },
    ],
  },
  inspect: {
    when: "First, whenever asked to help a character: it tells you they are online, where they are, their level, profession, faction and credits. Read-only.",
    examples: [{ ask: "What level is kira and where is she?", args: { player: "kira" } }],
  },
  quest: {
    when: "For anything about a character's ground quests: what they have, whether one is done, starting, finishing or resetting one. Do not use eval for quests.",
    examples: [
      { ask: "Which Legacy quests does kira have open?", args: { player: "kira", action: "list", match: "legacy" } },
      { ask: "Has kira finished legacy_head_start?", args: { player: "kira", action: "status", name: "legacy_head_start" } },
      { ask: "Finish kira's current Legacy quest; it is bugged.", args: { player: "kira", action: "complete", name: "legacy_head_start" } },
      { ask: "Let kira take that quest again.", args: { player: "kira", action: "clear", name: "legacy_head_start" } },
    ],
  },
  faction: {
    when: "For a character's faction or faction standing: reading it, switching side, going declared or on leave, fixing standing. Not for GCW rank.",
    examples: [
      { ask: "Which side is kira on?", args: { player: "kira", action: "get" } },
      { ask: "Make kira a declared Rebel.", args: { player: "kira", action: "set", faction: "Rebel", status: "declared" } },
      { ask: "Set kira's Rebel standing to 2000.", args: { player: "kira", action: "standing", faction: "Rebel", value: 2000 } },
    ],
  },
  badge: {
    when: "To check, award or take away a badge. Look the slot name up first; do not guess it from the badge's title.",
    examples: [
      { ask: "Does kira have the Ben Kenobi's hut badge?", args: { player: "kira", action: "has", name: "exp_tat_bens_hut" } },
      { ask: "Award kira that badge.", args: { player: "kira", action: "grant", name: "exp_tat_bens_hut" } },
    ],
  },
  collection: {
    when: "For collections: how far a character is, or advancing a slot that bugged. Badges have their own tool (badge).",
    examples: [
      { ask: "How far is kira in that collection?", args: { player: "kira", action: "status", name: "col_enzyme_colors" } },
      { ask: "The red enzyme did not count for kira, add it.", args: { player: "kira", action: "add", name: "col_red_enzyme", count: 1 } },
    ],
  },
  objvar: {
    when: "For a character's script flags and counters, when a script-driven state is stuck (an event flag, a cooldown) and you have read the script that uses the variable. Not a general way to change the game: prefer the typed tool when one exists.",
    examples: [
      { ask: "Which event flags does kira have?", args: { player: "kira", action: "list", name: "event" } },
      { ask: "Mark kira as having seen the event intro.", args: { player: "kira", action: "set", name: "event.intro_seen", type: "int", value: "1" } },
      { ask: "Clear that flag again.", args: { player: "kira", action: "remove", name: "event.intro_seen" } },
    ],
  },
  inventory: {
    when: "To see what a character carries: to check a grant arrived, to find an object's id, or to answer \"did I lose my item\". Read-only.",
    examples: [{ ask: "What is in kira's inventory?", args: { player: "kira" } }],
  },
  effect: {
    when: "For a moment a player should see happen, with nothing left behind: an explosion where a story's bomb goes off, an artillery strike on a camp an arc's phase names, smoke where a ship came down. The names are the game's own (action=list).",
    examples: [
      { ask: "Which effects can the game play?", args: { action: "list" } },
      { ask: "An explosion beside kira as the bomb goes off.", args: { action: "play", name: "st_ie_explosion_01", player: "kira" } },
      { ask: "An artillery strike on the camp outside Anchorhead, for everyone within 120 m.", args: { action: "play", name: "st_ie_artillery_strike_01_01", planet: "tatooine", x: 60, z: -5340, range: 120 } },
    ],
  },
  handback: {
    when: "To read the login message and handback mode on each game server process, or check the bridge's scripts and objvars on an online character and what they carry. The Setup page starts a clean, starts handback mode or ends it.",
    examples: [
      { ask: "Did the bridge leave anything server-wide?", args: {} },
      { ask: "What did the bridge leave on kira?", args: { player: "kira" } },
      { ask: "The next page of kira's inventory.", args: { player: "kira", from: 1000 } },
    ],
  },
  lots: {
    when: "When a character cannot place a structure because the account is out of lots, or lots are stuck after a structure was removed.",
    examples: [
      { ask: "How many lots has kira used?", args: { player: "kira" } },
      { ask: "Free two of kira's lots.", args: { player: "kira", delta: -2 } },
    ],
  },
  broadcast: {
    when: "To announce something to many players: an event starting nearby, a planned restart. For one player use tell.",
    examples: [
      { ask: "Tell everyone near kira the event is starting.", args: { scope: "area", player: "kira", range: 100, text: "The event starts now at the starport." } },
      { ask: "Announce the restart to the whole galaxy. (It is parked: a person approves the text on the Approvals page.)", args: { scope: "galaxy", text: "The server restarts in 10 minutes. Please find a safe place to log out." } },
    ],
  },
  player: {
    when: "To fix a character's body or place: heal, revive after death, move them, remove buffs, or strip skill trees that do not belong on this server.",
    examples: [
      { ask: "kira is dead and stuck, bring her back.", args: { player: "kira", action: "revive" } },
      { ask: "Move kira to Mos Eisley.", args: { player: "kira", action: "warp", scene: "tatooine", x: 3528, z: -4804 } },
      { ask: "Remove the old brawler skills from kira.", args: { player: "kira", action: "revoke_skills", prefixes: "combat_brawler" } },
      { ask: "Make kira invulnerable for the event.", args: { player: "kira", action: "invulnerable" } },
      { ask: "Show kira where the old well is, without a quest.", args: { player: "kira", action: "waypoint", planet: "tatooine", x: 3900, z: -4600, name: "The old well", color: "yellow" } },
      { ask: "Take that waypoint back.", args: { player: "kira", action: "waypoint_remove", waypoint: "281474993487213" } },
      { ask: "Which waypoints does kira have?", args: { player: "kira", action: "waypoints" } },
    ],
  },
  ask: {
    when: "When the next step depends on what the player decides, and it should be their own click: take the job or refuse it, which of a few paths, a name or a password they type. Not for telling them something (narrate), not for a playable story's branch (that is a choice step of the story, which asks by itself), and not for a ticket's \"is it fixed?\" (ticket action=ask opens the window).",
    examples: [
      { ask: "Will kira take the smuggler's job? Let her say.", args: { action: "open", player: "kira", kind: "yesno", title: "Dravis's offer", text: "Dravis slides a datapad across the table. \"Four thousand, and you ask no questions.\" Do you take the job?" } },
      { ask: "Three ways into the compound: let her pick.", args: { action: "open", player: "kira", kind: "list", title: "The compound", text: "How do you go in?", choices: ["Over the wall at night", "Through the gate, as a trader", "Wait for the patrol to leave"], minutes: 10 } },
      { ask: "What name does she give the guard?", args: { action: "open", player: "kira", kind: "text", title: "The guard", text: "\"Name?\" the guard asks, stylus ready." } },
      { ask: "What did she answer?", args: { action: "answer", id: "qa-ak3f9a2bc1", wait_seconds: 30 } },
      { ask: "Which questions are still open?", args: { action: "list" } },
      { ask: "She took the job by tell after all: take the window away.", args: { action: "close", id: "qa-ak3f9a2bc1" } },
    ],
  },
  spawn: {
    when: "To put creatures or NPCs next to an online character, for an event or a test. They are journalled, so undo removes them.",
    examples: [{ ask: "Spawn three womp rats near kira, level 5.", args: { player: "kira", mobile: "lesser_desert_womprat", count: 3, radius: 10, level: 5 } }],
  },
  undo: {
    when: "When asked to take back what you just did, or to clean up after an event: removes granted items and spawned creatures, or runs an eval's undo.",
    examples: [
      { ask: "Undo that.", args: {} },
      { ask: "Remove the rats from earlier.", args: { id: "amxooz8diy28rum" } },
    ],
  },
  journal: {
    when: "To see what has been changed through this server, by whom it was asked and whether it can be undone. Use it before undo with an id, and when reporting what you did.",
    examples: [{ ask: "What have you changed today?", args: { limit: 30 } }],
  },
  tell: {
    when: "To say something to a character in game as the game master. In a turn that answers a player, your answer is sent to them as the reply: use this only to message someone else.",
    examples: [{ ask: "Tell kira the event starts in five minutes.", args: { to: "kira", text: "The event starts in five minutes at the Mos Eisley starport." } }],
  },
  events: {
    when: "To see logins and logouts, or to find the result of a call that answered \"no result within N s\".",
    examples: [
      { ask: "Who logged in during the last hour?", args: { since: "1h", types: ["login", "logout"] } },
      { ask: "Did my last grant arrive?", args: { types: ["result"], tail: 5 } },
    ],
  },
  lore: {
    when: "Before you plan a story, stage a scene or write a quest: it is what the people who run this server have decided about its world. Also to find a recurring character, a named place or an approved playable story to work from.",
    examples: [
      { ask: "What is going on in this world right now?", args: {} },
      { ask: "Who are the recurring characters?", args: { kind: "cast" } },
      { ask: "Read the Boonta Eve event in full.", args: { id: "boonta-eve-races-k3f9" } },
      { ask: "Which story arcs has the owner written?", args: { kind: "arc" } },
      { ask: "Which recurring characters belong on Naboo?", args: { kind: "cast", planet: "naboo" } },
    ],
  },
  draft: {
    when: "When a person asks you to write or revise content for their world (a setting, a theme, a server event, a character, a place, a playable story, an arc), or when a story you ran produced something worth keeping, such as a character players liked. It is a proposal: a person approves it.",
    examples: [
      {
        ask: "Draft a weekend event around the Boonta Eve races.",
        args: {
          kind: "event",
          title: "Boonta Eve Races",
          summary: "Three days of podracing fever in Mos Espa: bets, sabotage and a missing champion.",
          text: "From Friday evening to Sunday night Mos Espa fills with racing crews, gamblers and Hutt enforcers. Game masters: point players at the arena, colour every scene with the races, and use the missing champion as a hook for smugglers and bounty hunters.",
          starts: "2026-12-19T18:00:00Z",
          ends: "2026-12-21T23:00:00Z",
          planets: ["tatooine"],
        },
      },
      {
        ask: "Keep Vess Tarkin as a recurring character.",
        args: { kind: "cast", title: "Vess Tarkin", summary: "A moisture farmer east of Mos Eisley who owes money to the smuggler Dravis.", text: "Nervous, proud, speaks in short sentences. Wants to be left alone and cannot afford to be. Knows which caravans Dravis pays the raiders to hit.", planets: ["tatooine"], data: { mobile: "commoner", mood: "nervous", knows: ["Dravis pays the raiders to hit the caravans out of Bestine."] } },
      },
    ],
  },
  activity: {
    when: "To see what agents did and why something went wrong: which calls were made for a story, what a tool answered, what was refused. Not for changes to the game that can be undone (journal), and not for what the game reported (events).",
    examples: [
      { ask: "What went wrong in the last hour?", args: { errors_only: true, since: "1h" } },
      { ask: "Everything that was done for this story.", args: { story: "the-well-at-dusk-k3f9", limit: 100 } },
      { ask: "What did the game master tell that actor to say?", args: { tool: "actor", role: "gamemaster", full: true, limit: 10 } },
    ],
  },
  audit: {
    when: "When the owner asks what was given or changed and by whom, what the team sells on the bazaar, or what the game itself does not record. Read only; the developer's alone.",
    examples: [
      { ask: "What did the agents and the team give out this month?", args: {} },
      { ask: "Anything given or changed in the last week?", args: { days: 7 } },
    ],
  },
  story: {
    when: "At the start of every storytelling session (list), before the first change of a new story (open, with your brief), after each beat (note), and when it ends (close). It is how a story survives your conversation ending, a server restart, or the player being away for a week.",
    examples: [
      { ask: "Start the story about Pell's debt for kira.", args: { action: "start", plan: "what-pell-owes-k3f9", player: "kira" } },
      { ask: "Kira says the men at the cantina are gone and her quest will not move.", args: { action: "restage", story: "what-pell-owes-x2b7" } },
      { ask: "What stories are in progress?", args: { action: "list" } },
      { ask: "Cancel the queued story about Pell for kira.", args: { action: "cancel", plan: "what-pell-owes-k3f9", player: "kira" } },
      {
        ask: "Start a story for kira.",
        args: {
          action: "open",
          player: "kira",
          title: "The Well at Dusk",
          brief: "For: kira, smuggler 34, neutral, Twi'lek. Here: Mos Eisley, contested, night. Premise: a farmer who once hid her cargo is being bled by raiders. Hook: his comm call. Journey: the old well, then the raider camp. Turn: the raiders are paid by a rival smuggler. Ending A: she drives them off and learns the name. Ending B: she walks away; the farmer sells her out. Witnesses: none expected. Limits: no rewards beyond the chronicle's own.",
        },
      },
      { ask: "Record what just happened.", args: { action: "note", story: "the-well-at-dusk-k3f9", text: "Kira spared the last raider. He named Dravis as the one paying them. Next: Dravis sends a warning by mail." } },
      { ask: "Pick the story up again.", args: { action: "read", story: "the-well-at-dusk-k3f9" } },
    ],
  },
  situation: {
    // full=true is the read for planning; the plain read is for each beat
    when: "Before you stage a scene or write a quest for someone, and whenever you need to know what is around them: the place, who holds it in the war, who the character is, and who else is there. A story that ignores these reads as tone deaf. For a character's inventory or exact skills use inspect and inventory.",
    examples: [
      { ask: "What is going on around kira right now?", args: { player: "kira" } },
      { ask: "I am about to plan a story for kira: who is she, beyond her class?", args: { player: "kira", full: true } },
      { ask: "Who and what is within earshot of kira?", args: { player: "kira", range: 24 } },
    ],
  },
  resources: {
    when: "Before a story touches what players dig up, craft from or trade: to learn which resource types a planet has now, which are rare, which leave within days, how many harvesters work them and what they are offered for. Also when a player asks what is worth surveying or what something goes for. It reads this server's own report of the game's database; it names no player, and it cannot give, end or sell a resource. richest asks the planet's own game server where a type is richest (for a waypoint, a travel task or a camp), and density how rich one point is; both need the planet to be running.",
    examples: [
      { ask: "Where on Tatooine is Oxaxis richest? I want to send surveyors there.", args: { action: "richest", planet: "tatooine", name: "Oxaxis" } },
      { ask: "How good is the Oxaxis ground where kira's camp stands, at 1200, -800?", args: { action: "density", planet: "tatooine", name: "Oxaxis", x: 1200, z: -800 } },
      { ask: "What is in the ground on Naboo right now?", args: { planet: "naboo" } },
      { ask: "Is there a good iron on Tatooine?", args: { action: "report", planet: "tatooine", filter: "iron" } },
      { ask: "Tell me everything about Oxaxis.", args: { action: "type", name: "Oxaxis" } },
      { ask: "What arrived or ran out on Naboo this week?", args: { action: "changes", planet: "naboo", days: 7 } },
      { ask: "The report is twenty minutes old. Read it again.", args: { action: "refresh" } },
    ],
  },
  scene: {
    when: "To stage an encounter you will direct: NPCs that talk, react and fight on your cue, and that tell you what the player says and does. For creatures that should just be there, use spawn.",
    examples: [
      { ask: "Set up a nervous informant who wants to talk to kira.", args: { player: "kira", scene: "informant", mobile: "commoner", name: "Vess Tarkin", radius: 4, minutes: 20 } },
      { ask: "Three thugs close in on kira, ready to fight when I say.", args: { player: "kira", scene: "alley-ambush", mobile: "thug", count: 3, radius: 12 } },
      { ask: "A lone bounty hunter, a little tougher than kira (who is level 40).", args: { player: "kira", scene: "hunter", mobile: "bounty_hunter", level: 43, toughness: "elite", radius: 20, hold: false } },
    ],
  },
  actor: {
    when: "During a scene, for every line an actor speaks and every move it makes. Load reactions (do=react) right after scene for anything that must happen at once, such as what an actor shouts at half health.",
    examples: [
      { ask: "The informant greets kira.", args: { actor: "4398046511104", do: "say", text: "You came. Good. Keep your voice down.", target: "kira" } },
      { ask: "The thug attacks kira.", args: { actor: "4398046511105", do: "attack", target: "kira" } },
      { ask: "At half health the thug gives up and runs.", args: { actor: "4398046511105", do: "react", when: "half", text: "Enough! I yield!", then: "flee" } },
      { ask: "The informant walks ten metres north.", args: { actor: "4398046511104", do: "move", dz: 10 } },
    ],
  },
  scene_events: {
    when: "While a scene is live, to learn what the player said to an actor, who came near, and how a fight is going. Not for the result of your own calls (they answer directly).",
    examples: [
      { ask: "What has happened in the ambush scene?", args: { scene: "alley-ambush" } },
      { ask: "Anything new, without waiting?", args: { scene: "informant", wait_seconds: 0 } },
    ],
  },
  narrate: {
    when: "To tell one player a piece of story: a line of narration, a pop-up, a comm call from a character, a mail they keep, or the countdown bar of a step with a time limit. For a plain message from you as game master, use tell.",
    examples: [
      { ask: "Narrate the end of the fight to kira.", args: { player: "kira", how: "message", text: "The last thug drops his blade and bolts into the dunes. The alley is quiet again." } },
      { ask: "Send kira a mail from the informant.", args: { player: "kira", how: "mail", from: "Vess Tarkin", title: "What I could not say", text: "They were listening. Meet me at the old well outside Anchorhead after dark." } },
      { ask: "A comm call from an Imperial officer.", args: { player: "kira", how: "comm", text: "Citizen. You were seen in the alley. Report to the garrison.", portrait: "object/mobile/dressed_imperial_officer_m.iff" } },
      { ask: "Kira has fifteen minutes to reach the shuttle: show her the clock.", args: { player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 900 } },
      { ask: "Kira logged in again five minutes into the fifteen: show the rest of it.", args: { player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 900, elapsed: 300 } },
      { ask: "She made the shuttle: take the clock away.", args: { player: "kira", how: "timer_close", page: 412 } },
    ],
  },
  arc: {
    when: "At the start of a storytelling session (list), before writing a story while an arc runs (read: your story belongs inside its current phase), when something the phase counts just happened (count), when an outcome ends a phase early (advance), and when the owner asks to start or stop an arc, or to put it on the roadmap to start by itself.",
    examples: [
      { ask: "Is a server-wide story running?", args: { action: "list" } },
      { ask: "What runs or is planned in the next 90 days?", args: { action: "roadmap" } },
      { ask: "I am asked for an arc for May next year: what is planned then, before I choose its dates?", args: { action: "roadmap", from: "2027-05-01", to: "2027-05-31" } },
      { ask: "What does the smuggler war arc say right now?", args: { action: "read", arc: "the-smuggler-war-k3f9" } },
      { ask: "Start the smuggler war tonight. (It is parked until a person approves it.)", args: { action: "start", arc: "the-smuggler-war-k3f9" } },
      { ask: "Kira just cleared a raider camp of six.", args: { action: "count", arc: "the-smuggler-war-k3f9", n: 6, player: "kira", text: "the camp north of Anchorhead" } },
      { ask: "Tobin carried the warning to the farmers in a scene of yours: he took part. (Parked for a person when the game reported nothing he did in this phase.)", args: { action: "credit", arc: "the-smuggler-war-k3f9", player: "tobin", text: "carried the warning to the farms" } },
      { ask: "The players exposed Dravis: the raids phase is over.", args: { action: "advance", arc: "the-smuggler-war-k3f9", text: "Dravis was named in the cantina in front of a dozen players." } },
      { ask: "The last stand at Anchorhead is over and the town held. (The arc names its outcomes: held or fell.)", args: { action: "advance", arc: "the-raids-on-anchorhead-p2x7", outcome: "held", text: "The militia broke the last raid at the south gate." } },
      { ask: "Let the Reprisal start by itself when the Smugglers' Winter ends. (It is parked until a person approves it.)", args: { action: "schedule", arc: "the-reprisal-m4t1" } },
      { ask: "Do not let the Long Dark start by itself after all.", args: { action: "unschedule", arc: "the-long-dark-q8w2" } },
    ],
  },
  prop: {
    when: "When a story has something to find: a cache at the end of a journey, a datapad on a body, a crate a smuggler hid. With a find task in a chronicle it gives the player an objective that completes when they open it, and not before. For a creature use scene or spawn; for an item straight into the inventory use grant.",
    examples: [
      { ask: "Leave a crate next to kira with a clue in it.", args: { player: "kira", name: "A dusty crate", text: "Inside: a datapad with one name on it. Pell." } },
      {
        ask: "The cache at the old well completes task 2 of her quest.",
        args: { player: "kira", name: "A buried cache", text: "Stims, still sealed. Someone meant to come back for these.", x: 3900, z: -4600, chronicle: "4398046511200", task: 2, minutes: 180, story: "the-well-at-dusk-k3f9" },
      },
    ],
  },
  stop: {
    when: "Only when the owner says to stop everything: a scene that got out of hand, an arc that misleads players, an agent that keeps staging things. It is the one call that quiets all of it at once. For one scene use undo; for one arc, arc action=suspend.",
    examples: [{ ask: "Stop everything, now. (From an agent it is parked for a person; a person stops at once on the Now page.)", args: { text: "a scene went wrong in Mos Eisley" } }],
  },
  world: {
    when: "When the owner wants something to be in the world for everyone and to stay: a character standing in a town, a patrol on a road, a camp. Also to see what an arc has changed, why a change is not in the game, and who holds a war region now (gcw_status). For one player's encounter use scene; for something one player should find, prop.",
    examples: [
      { ask: "What have we changed in the world?", args: { action: "list" } },
      {
        ask: "Put Vess Tarkin by the fountain in Theed; she should hear people who talk to her.",
        args: { action: "place", kind: "npc", cast: "vess-tarkin-k3f9", planet: "naboo", x: -4895, z: 4106, yaw: 180, listens: true },
      },
      {
        ask: "Raiders on the road north of Anchorhead, six of them, until I say otherwise.",
        args: { action: "place", kind: "npc", mobile: "tusken_raider", name: "a sand raider", count: 6, radius: 25, wander: true, attackable: true, respawn: 600, planet: "tatooine", x: 60, z: -5100 },
      },
      { ask: "A tent beside them, and put the camp on everyone's map.", args: { action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 64, z: -5104, onMap: { name: "The raiders' camp", category: "camp" } } },
      { ask: "Who holds Bestine's war region now?", args: { action: "gcw_status", region: "gcw_region_tatooine_9" } },
      { ask: "How does the war stand on Tatooine?", args: { action: "gcw_status", planet: "tatooine" } },
      { ask: "Make Bestine lean Rebel.", args: { action: "place", kind: "gcw", region: "gcw_region_tatooine_9", side: "rebel", points: 5000 } },
      { ask: "A sandstorm over Tatooine for the raid.", args: { action: "place", kind: "weather", planet: "tatooine", weather: "severe" } },
      { ask: "A bantha herd to hunt north of the raiders' camp.", args: { action: "place", kind: "lair", lair: "bantha_herd", level: 12, planet: "tatooine", x: 80, z: -4700 } },
      { ask: "Take the raiders away again.", args: { action: "remove", change: "w-k3f9a2bc" } },
    ],
  },
  news: {
    when: "Before a scene or a conversation, to know what people in town are talking about. When the owner asks what the news says, or to take a headline out. To report something that happened in a story and that the rules did not catch: such a headline waits for a person's approval. The news of an arc's phases and of finished stories is written without you.",
    examples: [
      { ask: "What is the news on Naboo?", args: { action: "read", planet: "naboo" } },
      { ask: "Show me every headline.", args: {} },
      { ask: "The fair's lanterns were lit last night; put that in the news on Naboo for three days.", args: { action: "add", planet: "naboo", text: "The lanterns of the harvest fair were lit on the palace plaza in Theed last night.", days: 3 } },
      { ask: "Take that headline about the raid out again.", args: { action: "remove", id: "n-k3f9a2bc" } },
      { ask: "Tell everyone at login that the server restarts tonight.", args: { action: "login_set", text: "The server restarts tonight at 20:00 UTC for an update. It is back within half an hour." } },
      { ask: "What does the login message say now?", args: { action: "login_read" } },
      { ask: "The restart is done: take the notice away.", args: { action: "login_clear" } },
    ],
  },
  history: {
    when: "Before you write for a player you have met before: what they have already done with you is the best material for what comes next. Before you plan a reward: it ends with what the character was given and what is left of their budget for today. Also when a player asks what they did, and when the owner asks who took part in an arc.",
    examples: [
      { ask: "What has kira done with us so far?", args: { player: "kira" } },
      { ask: "Who took part in the smuggler war?", args: { arc: "the-smuggler-war-k3f9" } },
    ],
  },
  chronicle: {
    when: "To give a player a quest of your own writing that shows in their journal with tasks, waypoints and the game's chronicle rewards: a journey, a hunt, a message from a character. Pair it with a scene: a travel task brings the player to the place, your scene plays there, and advance completes the task.",
    examples: [
      {
        ask: "A short quest for kira: a comm call, a trip to an old well, then clear out some Tuskens.",
        args: {
          player: "kira",
          action: "create",
          title: "The Well at Dusk",
          text: "A moisture farmer swears something has been taking water from the old well east of Mos Eisley. He is afraid to go himself.",
          by: "Vess Tarkin",
          tasks: [
            { relic: "relic_comm_message_box", title: "A plea for help", text: "Read the farmer's message.", message: "They come at dusk. I can hear them from the house. Please, go and look. I will pay what I can." },
            { relic: "relic_goto_global_generic", title: "Find the old well", text: "Travel to the well east of Mos Eisley.", planet: "tatooine", x: 3900, z: -4600, place: "The Old Well" },
            { relic: "relic_destroy_tusken_raider", title: "Drive them off", text: "Defeat the raiders camped at the well.", count: 5, target: "tusken_raider", planet: "tatooine", x: 3910, z: -4600, place: "Raider Camp" },
          ],
        },
      },
      { ask: "Which chronicles does kira have running?", args: { player: "kira", action: "status" } },
      { ask: "The scene at the well is over: complete that task.", args: { player: "kira", action: "advance", chronicle: "4398046511200" } },
      { ask: "She talked the guard round: that was her quest's second task.", args: { player: "kira", action: "advance", chronicle: "4398046511200", task: 2 } },
      {
        ask: "Two errands for kira in Mos Eisley, in whatever order she likes, then a call to report.",
        args: {
          player: "kira",
          action: "create",
          title: "Two Errands",
          text: "Dravis wants the cantina watched and a crate found. He does not care which comes first.",
          by: "Dravis",
          tasks: [
            { relic: "relic_goto_global_generic", title: "The cantina", text: "Go to the cantina and look who is drinking there.", planet: "tatooine", x: 3470, z: -4850, place: "The cantina" },
            { find: true, with_previous: true, title: "The crate", text: "Find the crate behind the starport.", planet: "tatooine", x: 3600, z: -4780, place: "Behind the starport" },
            { relic: "relic_comm_trandoshan_male", title: "Report", text: "Dravis calls.", message: "Both done. You are quicker than you look." },
          ],
        },
      },
      {
        ask: "A quest for kira: go to the old well, then find the cache hidden there.",
        args: {
          player: "kira",
          action: "create",
          title: "What the Well Hides",
          text: "A farmer swears something is buried at the old well.",
          tasks: [
            { relic: "relic_goto_global_generic", title: "The old well", text: "Travel to the well east of Mos Eisley.", planet: "tatooine", x: 3900, z: -4600, place: "The Old Well" },
            { find: true, title: "Find the cache", text: "Search around the well.", planet: "tatooine", x: 3900, z: -4600, place: "The cache" },
          ],
        },
      },
      {
        ask: "A two-part job for kira that pays by itself: scout the camp for 500 credits, then a second quest to clear it.",
        args: {
          player: "kira",
          action: "create",
          title: "Eyes on the Camp",
          text: "Find the raider camp north of Anchorhead. Dravis pays 500 credits for its position.",
          by: "Dravis",
          tasks: [{ relic: "relic_goto_global_generic", title: "Find the camp", text: "Get close enough to count them.", planet: "tatooine", x: 120, z: -5200, place: "Raider camp" }],
          rewards: [{ kind: "credits", count: 500 }],
          then: {
            title: "Break the Camp",
            text: "Dravis wants the raiders gone. Five of them, and the job is done.",
            by: "Dravis",
            tasks: [{ relic: "relic_destroy_tusken_raider", title: "Drive them off", text: "Defeat the raiders at the camp.", count: 5, target: "tusken_raider", planet: "tatooine", x: 120, z: -5200, place: "Raider camp" }],
            rewards: [{ kind: "xp", name: "quest_combat", count: 2000 }],
          },
        },
      },
    ],
  },
  qatool: {
    when: "Only when a staff character with god mode on asks for a QA tool function on their look-at target that no typed tool covers.",
    examples: [{ ask: "Run the QA tool's help for me.", args: { player: "dele", command: "help" } }],
  },
  eval: {
    when: "Last resort, when no typed tool can do the job. Never to look things up, never in a loop. Say what you are about to run first. The server must have eval switched on.",
    examples: [
      {
        ask: "Which skills does kira hold? (no typed tool lists them)",
        args: { player: "kira", mode: "read", code: 'String[] skills = getSkillListingForPlayer(self);\nreturn skills == null ? "none" : String.join(", ", skills);', summary: "list kira's skills" },
      },
      {
        ask: "Mark kira as having seen the event intro.",
        args: {
          player: "kira",
          mode: "change",
          code: 'setObjVar(self, "event.intro_seen", 1);\nreturn "set";',
          undo: 'removeObjVar(self, "event.intro_seen");\nreturn "removed";',
          summary: "set event.intro_seen on kira",
        },
      },
    ],
  },
  guide: {
    when: "Before multi-step work you have not done in this conversation: a quest chain, looking something up, a server that misbehaves, a restart. Call it with no topic to see what guides exist.",
    examples: [
      { ask: "What guides are there?", args: {} },
      { ask: "How do I move a character along a quest line?", args: { topic: "swg-source-quests" } },
    ],
  },
  backup: {
    when: "Before anything risky (the tools that require one take it themselves), before a restart, and when the owner asks for one.",
    examples: [{ ask: "Take a backup before the event.", args: { label: "pre-event" } }],
  },
  restart: {
    when: "Only when the owner asks, with nobody online and a fresh backup. It stops the whole galaxy; it is never the fix for one character.",
    examples: [{ ask: "Restart the server now that everyone has logged off. (It is parked until a person approves it.)", args: { action: "restart" } }],
  },
};

/** The lines appended to a tool's description. */
export function docLines(name: string): string[] {
  return lines(TOOL_DOCS, name);
}
