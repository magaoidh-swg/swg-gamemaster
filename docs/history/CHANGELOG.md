# Changelog

Newest first. Server versions are tags `v<version>`; the OpenClaw plugins, now removed,
were tagged `<plugin id>-v<version>`. A change that has merged and is not released yet is under "Unreleased";
a release gives that heading its version and starts an empty one.

## Unreleased

- Owed rewards back off after a confirmed failed payment and tell the player why once per login session. The clock retries a confirmed failed reward window once after a minute (#392).

- **Rewards rolled from the game's own loot tables** (#392). A reward of kind `loot` (a reviewed table, 1 to 50 rolls,
  an optional level; without one the character's) can be written wherever rewards are: a chronicle's rewards and
  choices, an arc phase's payout, a story quest's, branch's and `choose` rewards. It is paid through the same grant as
  `grant kind=loot`. Drafts, checks and saves refuse what the grant would refuse, at the reward's path, with one check
  for every place (the table's roll limit included); a field a reward does not take is refused. The budgets and a
  story's reservation count each roll at the most its table can make (the `worth` of `catalog kind=loot`), read again
  just before the roll: a rise is reserved when the budgets have room, and held for a person when not. A worth that
  cannot be read is never guessed: arcs wait, writes are refused, and the arc form shows the total as not known. While
  the reward caps are held, a roll is never above the character's level: a grant or a chronicle above it is refused, an
  arc's payout rolls at the character's own level and says so. The arc form offers it, with the table from the catalog,
  the rolls and the level, and says what a roll counts as.
- **Every earned reward is owed until it is paid, once** (#392). Each reward of a completed chronicle, story quest, arc
  or event payout is a row of its own with its origin, written in the same store step as the completion or the payout
  (the arc's budget checked in that step), so two services on one store, or a failure part way, never pay twice or lose
  one. Each try is owned by one service process and marked sent after every check, just before it goes. One the game
  gave nothing for (a full inventory, a logout) keeps its promise and is paid at the next login or with the new
  `grant action=pay_owed`; a stop after the store step and before the payment is paid by the minute's clock to a
  character still in the world, with a reward's window never shown offered, once; one whose result is not known is never sent again nor counted paid by itself: its result is
  read by request id and checked against the character and its ok, and otherwise only a person's record moves it
  (`grant action=clear_unsettled outcome=given|not_given`). A held reward is released only by a person, under every
  policy, for that reward at the worth shown (`pay_owed reward=… worth=…`). The quest after a completed one is written
  once, in the place of what was reserved for it, and what it can pay above that is budgeted first. `history` lists
  OWED REWARDS and every try whose result is not known. No backwards compatibility: store migration 51 drops
  everything earned and not paid before this release (the old claims and owed rows, the quests' records and their
  choices, every promise still held) and closes every arc and event payout not yet paid as NOT paid.

## Server 0.60.0

**A service-only release on GM bridge 10.** The Writer's remaining form proposals (#481), window endings and
`ask action=close` (#596), the fourth dev trial's findings (#605): conversations start fresh after a rules change,
Testing's team-only refusal before a turn starts, login without a model turn, war points kept.

- **No store migration since 0.59.0** (the schema stays 50) **and no store reset needed.** Kept in-game
  conversations start fresh once, by themselves, on the first start of 0.60.0.
- **No game change.** The game image and GM bridge 10 stay as they are for 0.59.0: deploy the service alone.

- **Kept in-game conversations start fresh once on upgrade.** The service records the effective rules on startup and clears older snapshots whose rules are unknown. No store reset is needed.
- Fourth dev trial (#605): keep war points, start fresh conversations after rule changes, enforce Testing’s team-only requests, show the character builder on Settings, and fix or document login, countdown, NewsNet, notice and effect findings.
- **Window endings after the third trial of bridge 10** (#596): no close and no warning after a handback clean that ended `cleaned` (the clean closed the window; one that `stopped` or `failed` ends no window); a close the service did not send is "closed in the game; the service does not know by whom"; `ask action=close` ends an agent's own question early (an operator's any; never a ticket's, a report's or an offer's), recorded once the game confirms; `world action=remove` refuses war points before any approval; the Writer answers about its own earlier proposals without a hedge; a lease end closes windows within about 40 s, and after a clean no `logout` event is written (the documents say so).
- **The 0.59.0 cycle's lessons are in the agents' skills** (`gm-workflow`, `gm-checks`, `swg-source-bridge`,
  `swg-source-engine`, `gm-studio`, `gm-web-page`, `gm-in-game-test`): worktrees, no auto-merge, the dev checklist
  in each pull request, the known Windows-only test failures, the bridge's accepted-then-result verbs, windows and
  the one-pass deploy of a wire change, proposals that show what Use fills, and the release's one checklist session.
- **Review more Writer proposals** (#481). Ticket notes and closing text wait for Use before they fill the draft. Roadmap dates for an arc can be used together. Proposed tell names go through the same format check as typed ones. Rules can propose restoring an agent tool through the existing password check.

- **GM bridge 10 is published** as the release
  [`gm-bridge-10`](https://github.com/magaoidh-swg/swgsource-dsrc/releases/tag/gm-bridge-10) of swgsource-dsrc, for
  service 0.59.0 (#212). Its chat server patch is cut from the src fork's `bridge-src` branch: the upstream base and
  the chat server's three files only. The getting-started guide and the bridge's README point at it.

## Server 0.59.0

**The service speaks the final GM bridge 10, and only it.** The lease, interests, the game's own effects and what the
bridge left (#539, #556, #558, #542, #540, #538, #395); what a placed creature pays and templates with scripts of their
own (#566); windows that end where the game ends them (#566); rule profiles by the kind of server (#511); queued story
starts, quest budgets and shared story reservations (#549, #570); what fits and why (#557); direct loot grants (#392);
the countdown bar of a phase's last hour and who holds a war region as a fact (#396, #499); a phase's character that
offers its story (#500); Story content, the Writers' room and Server lore (#512); the Writer proposes a job's and an
agent's model (#481, #586); a story's parts fold to one line each (#590).

- **Store migrations 49 and 50, no upgrade path.** The store may be reset at deploy, and is the upgrade step for
  outstanding quests, offer promises and reservations from before (#549, #570).
- **One deploy for the service and the game.** The service refuses every bridge call but `hello`, `ping`, `whois`,
  status and the lease's renewal against a bridge whose `hello` lacks `askEnds=1 gcwPending=1 leaseOpens=1`: the
  service and the game image carrying GM bridge 10 final are deployed together, in one pass.
- **Rule profiles changed.** Relaxed and Developer are gone: a store or a configuration that names either reads as
  Official until a person chooses a profile on the Rules page.

- **The scenarios' made-up game answers `hello` as bridge 10 final** (#597), as the tests' games do: on bridge 1
  the service refused every bridge call of a scenario's turn, and the turns ended undelivered.

- **Conversation, theater and fishing trial notes** (#397, #398, #568). The [conversation study](../proposals/actor-conversation.md) records that the stock window showed our text, with colour on some borrowed strings. The [theater study](../proposals/theater-set-pieces.md) records that a set is unsaved and removed with its master, and that children sit at the master's height. The [fishing study](../proposals/fishing.md) records that a catch was not proven and the dockhand reaction is not built.

- **Windows end where the game ends them** (#566, bridge 10 `askEnds=1`). Every `ask` carries
  `seconds` (what is left of a question's minutes; an hour for a story's choice or message and a reward
  choice), and the service sends `ask action=close` whenever it ends a question itself (its time, a
  story abandoned or restaged, a reward choice set aside).
- **Silently ended windows are recorded** (#566). The game closes a window at its time, at the end of
  the lease it was opened under, at a logout or planet change and at a handback clean, writing nothing:
  a question becomes "no answer" with the reason, a story's choice or message is closed and opens again
  at the next arrival, word or restage, and a reward choice goes back to waiting and opens again at the
  next login, word or freed window. Nothing stays open forever.
- **Windows open only under the lease** (#566, bridge 10 `leaseOpens=1`). `ask` and `narrate how=timer`
  first read the process list again and make sure every game server process holds the lease (renewing once;
  a process started since the last round is leased first), and otherwise are refused in one sentence. The
  game's own refusal on a process without a live lease (a failed result, `ask: …` or `narrate: …`) is
  final: nothing counts as open, that process's lease is taken again at once, and the service says in one
  sentence where and what happens next. A window counts as open only once its result says ok; with no
  result in time it is closed again. The game's refusal while a handback clean runs is answered in one
  sentence too.
- **Every opening of a window has an id of its own** (#566). A reward choice's windows are
  `rc-<chronicle>-<n>` (the chronicle stays the payout key), a story's `qs-…-<n>`. Only the current
  opening's answer or close counts; an earlier one's is ignored and logged once, and a story's answer counts
  only for the lines the player saw. A character's reward windows are closed and opened one at a time: a
  replacement never goes out while the close before it is on its way.
- **A login is one move** (#566). The service keeps each player's session: a login ends the windows of an
  earlier session (also a relog within a minute) and none opened right after it. The login's cleanup and the
  story's windows come first; then one reward window is offered, once.
- **Lease ends are per process** (#566). A window is stamped with the lease token of the game server process
  the player is on (from their last login's planet): a lease end there ends it, and another process's lease
  end leaves it open and answerable. An unknown process uses the galaxy's token. The countdown bar keeps the
  same mark and is shown again after the game closed it at its lease's end or at a clean.
- **A close is certain only when the game confirms it** (#566). A close that timed out or was refused keeps
  the question or the reward choice open and "closing" (an answer still counts), and the clock tries again;
  `closed ask=…` and `no window ask=…` are certain. Before a question ends with no answer, an answer the
  game already wrote (read, or still in the events file) wins.
- **An operator's clean of one character ends its windows** (#566): the `result` `handback <Name> cleaned:
  …` is handled as the `handback` event is, also when it is read late (only windows opened before it end).
- **A window's seconds are counted right before the send** (#566), from its absolute end, after the lease's
  check; a window whose time ran out during the check is not sent.
- **A late answer is logged once** (#566). An `answer` for a question the service already ended is
  ignored as before and logged once at warning level.
- **`hello` must answer `askEnds=1 gcwPending=1 leaseOpens=1`** (#566). A bridge 10 without them is too
  old, and the service says which mark is missing. **Deploy order:** while the bridge lacks a mark, the
  service refuses every bridge send other than `hello`, `ping`, `whois`, status and the lease's renewal, so
  the service and the game image (swgsource-dsrc pull requests 33 to 35) are deployed together, in one pass.
- **War points not counted yet are said** (#566, bridge 10 `gcwPending=1`). `gcw_status` reads the
  optional ` pending=<region>:<side>:<points>` suffix (a malformed one makes the answer unreadable); the
  `world` tool and the war facts an arc's `until` reads keep the game's score as it is and say "N points
  granted and not yet counted by the game" beside it, never adding them.
- A retry that Official refuses for stock loot closes the waiting approval of that same call with the refusal.
- The schedule clock does not start an arc Official would refuse for stock loot: it stays on the roadmap with the reason.
- **A story's quests and steps, and an arc's phases, fold to one line each** (#590). The story form (its
  quests, their steps, a choice's answers, a scene's cast and beats, rewards), a story's outline "What happens,
  step by step", the arc form's phases and an arc's page show each part as a line that opens with a button: its
  number, kind and title, and folded, what plays out (who, where, what the player must do, what it pays). A list
  of four or more opens folded with its first part open (an arc's page: the phase that runs); a shorter one opens
  whole. Each list has Collapse all and Expand all. What is wrong inside a folded part is counted on its line
  ("1 to fix", "2 to fill in"), and a refused save, a problem of the Writer's, a change the Writer made and a line
  of "Still needed" that names a part open it. Kept while you stay on the page; nothing is stored.
  A refused save opens every part around the one it is about and marks its line ("1 refused"): the service
  sends beside each problem of a story or an arc the path to its part (checkPlan, the reward table, a scene's
  cast entry, the game's names and places, an arc's phase). A failed Run on the Tools page opens the row its
  refusal names, or every list when it names none. A row moved or taken out keeps what is open inside it.
- Official refuses stock loot on creature placement before an approval can be requested.
- The Writer remembers which values it proposed on other forms and whether the person used or dismissed them.
- Handback reports the read for each game server process and describes the bridge's clean, handback mode and resume.
- Setup refreshes lease and handback information after each handback action.
- Closed approvals report when the retry finished and what it returned.
- The tool and bridge docs explain that a no-loot corpse can keep carried weapons, with no loot permission.
- War score reads say when the game has yet to report points after an adjustment is submitted.

- **Identical approval requests keep one number** (#566). Concurrent agent calls wait for the
  same call to finish checking and parking its approval. A rules change creates one replacement.

- **The service speaks the final GM bridge 10** (#566). Bridge 10 only in its final form: a bridge 10
  whose `hello` lacks `scripted=refuse`, `payout=`, `handbackClean=1` or `handbackMode=` is refused
  like an older bridge, and the Records page and the health check say which mark is missing.
  - **What a placed creature pays.** `spawn`, `scene`, `world kind=npc` and a `lair` take `loot`
    (`none`, the default, or `stock`) and `xp` (`stock`, the default, or `none`), sent every time; a
    bad value is refused before anything is sent, in the bridge's words. Both are read ONCE, trimmed and
    lower-cased, before the ruleset, the approvals and the tool see them (a tool's new `prepare`), so
    ` stock ` no longer slips past a ruleset that refuses gifts. `loot=stock` is a gift (refused under
    Official, for `world` and `lair` by a person too); while the ruleset holds caps a spawn's or scene's
    experience is counted against the budgets at the bound of the game's table and recorded as given
    (for the creatures the game placed, on a partial spawn), and stock loot waits for a person for
    EVERY role, the developer's and QA's policy `none` included (`needsAPerson`), as does a world change
    or lair with it, which keeps who stood behind it. What the game says it attached (`stock=`) is
    recorded and shown; a payout the game did not answer as asked is noted. The Writers' room and the
    arc form take both values for an npc and a lair. A spawn's radius is at most 100 m, the game's own.
  - **Stock loot in arcs and put-backs.** An arc whose world change has `loot=stock` is refused, naming
    the rows, when it is approved on the web, put on the roadmap or started under a ruleset that refuses
    the gift; every placement and put-back asks the rule again under the ruleset in force then, and a
    change it now refuses is not placed (state `failed`, `NOT placed` on the arc's log), as a template
    that now carries scripts is not. While caps are held a change by hand is put back only if a person
    stood behind it.
  - **Templates with scripts of their own.** The service reads a template's scripts before a `world`
    object or a `prop` is sent: scripts that only make it what it is (a container, a sign) are kept
    for anyone; any other template is placed only from the developer's mode, and refused for every
    other caller in plain words, since the game would run its scripts before refusing it. A world
    change no longer stores `scripts=keep`; it is decided again at each placement.
  - **Handback.** The agents' `handback` tool reads only (with the game server's handback mode). A
    clean of a character, handback mode and its end are the operator's, on the Setup page with the
    web application's actions on (`POST /api/handback`); a clean's single result is waited for and
    never resent by time. The `handback` events of mode jobs are read and kept; the overview shows
    the mode and the payout. **Handback mode is the game master switched off first** (the latch, the
    setting, `lease action=off` everywhere, the world's changes given back), and the game's answer
    `mode=1 lease=0 queued=<n> scene=<planet>` says the mode ended the lease there; the service never
    renews a game server in handback mode (a `handback` row on the Setup page and Home), and `resume`
    only ends the mode: observers come back at each character's next login, the lease when a person
    switches the game master on. Each game server's `queued` is counted against its `handback` events
    (`cleaned`, `stopped`, and the new `failed`) as the intake reads them, and what has not ended after
    two minutes and five seconds a character is named as unaccounted for. An `eval` whose code names
    handback is refused in every mode (eval is not an isolation boundary; the game checks the console
    path too).
- **Bridge 10 trial fixes** (#566, #402). Changed meaning, no upgrade path: the overview's `bridge.lease`
  and `bridge.leaseLeft` are now the lease as the game last confirmed it (with `bridge.leaseAt`), not the
  start-up `hello`; and a waiting approval can now be closed by the service (shown as closed, not run).
  - A reward-choice window held back by another window of ours (a story offer's yes/no question) opens as
    soon as that question is answered or its time is over, not only at the next login. Two windows of ours
    are never up for one player at once: windows of one character are opened one at a time, and at a login
    with several choices unsettled one opens, the next when it is answered or closed.
  - The read-back after a world object is placed uses bridge 10's `world action=read` (three ids a call):
    whether the game holds the object, where it stands (outdoors, the cell or container), how far from where
    it was placed, and its change tag and lease stamp. The fit check no longer says the read needs a verb
    the bridge lacks. An answer of another scene, of other ids than those asked, or with a field missing is
    "not established", never "outdoors".
  - The same tool call under a new ruleset is decided under the rules in force now. Before an agent's call
    runs, a waiting approval of the same call (arguments compared with their keys sorted) is claimed, so a
    person can no longer approve it beside the run: the call runs once. A person who approved or refused it
    first is the answer, and the agent's call does not run. If it runs, the old approval says why it was
    closed; if it still needs a person for another reason, a fresh approval carries today's reason and the old
    one points at it, written in one step under a lock of the call: identical calls at once leave exactly one
    waiting approval, and a person's decision of the old one is never shadowed by a new one.
  - `status`, the pages and the overview show what each game server process last answered about the lease,
    and how long ago, never a time counted down on the service's clock.
  - Any answer of any verb that says the bridge is not leased on that game server marks that process's lease
    lost at once and renews it then, not at the next round. One renewal is in flight per process whoever asks
    for it; a renewal that answers after the game master was switched off is followed by an off at once. A
    refusal that names no process asks every process not confirmed leased since it, never reusing another
    refusal's recovery.
  - The guide for chronicles no longer says a speaker's Message task completes by itself: check it and
    `advance` it when it stays open.
  - [What completes a Message chronicle task](../knowledge/comm-call-face.md#what-completes-a-message-task),
    from the game's scripts; why the trial's task did not complete is not established.
- **Settings and Agents: model fields follow the page area, and the Writer proposes an agent's own model** (#586).
  With the Writer's panel open, a job card's provider, model and effort follow the width of the page area (a
  container query), not the window, so the provider select no longer runs into the model field. The same row on
  the Agents page, and an arc's three dates on Server lore, follow it too. A proposal line names a saved provider
  that is not hosted as the select does ("Ollama (a model on your own machine)"), not by its raw id.
  - The Writer can propose an agent's own model on the Agents page, the same way as a job on Settings: provider,
    model and effort are ONE proposal with one **Use** and one **Dismiss**, checked again at Use, only a hosted
    provider at its standard endpoint with its key set, never a local model or a custom endpoint. An edit or a
    save drops a waiting proposal with a line. The form kind `agents` is bound to `/agents`. The Writer saves
    nothing: the person presses Use, then the agent's Save. While a name's form is open the page lends that
    instead.
- **The Writer proposes a job's model on Settings** (#481, step 5). The panel can now act on the Settings
  page's model for each job: `fill_form` proposes a job's provider, model and effort beside the saved ones, the
  person takes each with **Use** and saves the job with its own **Save**. A model or an effort changes what the
  server pays, so nothing is set by the Writer. Only a hosted provider whose key is set may be proposed: a model on
  the person's own machine (Ollama) or another OpenAI-compatible server is refused back to the Writer. The page's
  form kind is now `settings` (the arc schedule and the jobs together), in place of `arc_schedule`.
  - A job's provider, model and effort are ONE proposal with one **Use** and one **Dismiss**, checked again at Use
    against the job's values and the settings the service holds then; an edit or a save of the job while it waits
    drops it, with a line saying so. The job's effective provider must have its key set and be hosted at its
    standard endpoint: the Studio's settings say `hosted` per provider (a yes or no, nothing of the address), and an
    OpenAI or xAI key sent to another address is refused like a local model.
  - The Studio binds a form's kind to its route (`holds` and `forms` in the generated registry): `/rules` naming the
    Settings form, or `/settings` the Rules form, is refused.
  - `fill_form`'s refusal is one sentence. Fewer arcs at once is judged against what the service holds when the call
    is judged, not the tab's copy.
- **Native conversation and theater studies** (#397, #398). The [conversation study](../proposals/actor-conversation.md) traces custom lines and answer labels through stock prose. The [theater study](../proposals/theater-set-pieces.md) specifies the placement and cleanup checks needed to offer a stock set piece.

- **Writer draft intent and shared conversations** (#576). The composer in the Writers' room sends an
  explicit write action. The panel uses read tools and the page tools defined by the service. A second tab
  gets a conflict while the Writer is working on the conversation in the first tab. The tab
  keeps its owner ID through a reload, and both Writer endpoints require that ID.
- **Story payout reservations** (#570). **Reset the game master's store on upgrade** to clear old offer promises
  and reservations that lack an arc. Store migration 50 adds the arc and offer question to the shared
  reservation on first start. Capped starts check character, agent and arc budgets atomically
  wherever they apply, including offline starts and their recalculation at login. The runner
  attaches the matching reservation before it writes a quest. The service clock clears expired
  unattached offers. Budget views and the audit include unpaid reservations separately.
- **Story content, the Writers' room and Server lore** (#512). The menu's group Write is now **Story
  content**, the Studio page is the **Writers' room** and the Lore page is **Server lore**: Star Wars
  has its own lore, and these pages hold what this server adds to it. The words change everywhere a
  person reads them (the menu, page titles, the Glossary, with new entries for Story content, the
  Writers' room, Server lore and the Studio service, the messages of the service and the Studio, the
  tool descriptions, the Writer's and the review job's prompts where they name the pages, the
  documents). The addresses stay (`/author`, `/lore`), and so do the code's names (`studio`, `lore`,
  the `apps/studio` image): no release or deploy step changes. The program that holds the models is
  still called the Studio service where a page or a message means it.
- **Direct loot grants** (#392). The NGE catalog lists reviewed loot tables and the maximum
  value of one roll, including all charges or stack units. The service enforces each table’s
  roll limit and waits for stacking to settle. It records every drop and its units, including
  drops that share an object ID or that the game could no longer find. Undo skips any drop
  whose units cannot be removed safely.
- **The countdown bar of a phase's last hour, shown by the service** (#396). With the new setting
  "The countdown bar in a phase's last hour" (Settings, off by default), the characters of a running
  phase's ledger who are online see the game's countdown bar in the last hour of a phase that ends by
  its days. It is shown once, again at a login in that hour with the time already gone, closed at the
  next minute when the phase ends sooner (its count, its fact, an advance, a cancel, a pause), and
  closed at a graceful stop. Each show goes through the Game master's view of the roles as a turn the
  clock started: with `narrate` switched off for the Game master nothing is shown, and the log says so
  once. The whole ledger is read (one row a character, however many lines); a close the game did not
  confirm is tried again each minute until the bar reaches zero; a character not online any more is
  forgotten, so a missed logout does not hide the bar at the next login; a show refused for good is not
  tried again in that hour, a passing failure three times; at most 40 shows a minute, one minute at a
  time. Who has a bar is kept in the store's key-value table (`phasebar:shown`), so a start after a
  crash closes the bars whose phase ended meanwhile, by their page. One read of who is online a minute
  while a window or a bar is open. No store migration.
- **Who holds a war region, as a fact of the game** (#499). A phase's `until` and a theme's take
  `{kind: "war", region, side, share?}`: a phase ends (or the last phase branches with its `onFact`
  outcome) when a side holds a region, by more than half or by at least `share` percent; a theme is out of force
  while it is true. The service reads the score with `world action=gcw_status`, one read a region in
  five minutes, cached and never per player; what cannot be read is not known and moves nothing. The
  arc form and a theme's time pick the region from the game's table, say what is wrong on the field
  (the region, the side, a share from 51 to 100, kept as typed) and hold Save; the service refuses a
  region the table does not list on save and on approval, for a theme as for an arc. Past 24 wanted
  regions, every one is read in turn. The Arcs page, `arc action=list` and the situation say who holds
  it now. No store migration.
- **Chronicle relics** (#393). Retrieve gives instructions for using a find task. The driver
  validates performance types and can write Perform tasks when the game's bridge advertises
  `chroniclePerform=1`. The driver identifies Perform and Retrieve by the relic collection.

- **The Agents page's names, prompts and lessons use the shared table** (#489). Each agent's names in game, the names kept from before, a name's prompt versions, its latest runs, and its lessons are the shared list or table inside the agent's tab: just their rows while they fit on one page, and a text filter, selects, a sort and pages once they do not. The Writer's job prompts and lesson scopes are the same. Read whole: names, versions and lessons are written by people, not by the game's traffic. No store migration. Nothing in the game.

- **Getting started and installing the GM bridge** (#175, #212, #278). The guide gives a
  service-only preview, a stock-server install using the published bridge, and the exact
  arguments for building from the forks. It explains the bridge 10 lease requirement and
  which service to start first. The bridge installer names files when a patch check fails,
  and the release guide gives commands to reverse the installation.

- **Quest budgets and queued story starts** (#549). Reset the game master's store and clear outstanding quests written by the game master when upgrading. **Store migration 49** creates the story run and reservation tables and indexes the story plans named by arc phases. Open stories list queued starts, which can be cancelled by plan and player and expire after seven days. Login rechecks the original agent's permissions and any newly exceeded budget. Chronicle XP is counted from the task weights, relic levels and game rates. The same bound is promised when the quest starts. An over-budget story waits for approval under Official even when the operator starts it. Ground quests with unreadable payouts or follow-on effects wait while caps are enabled, and loot choices are priced by their value.

- **Fishing and gambling studies** (#559, #560). The [fishing study](../proposals/fishing.md)
  identifies where the game knows what it caught. The [gambling study](../proposals/gambling.md)
  explains why to leave payout announcements out. Neither changes play.

- **A character of an arc's phase offers the phase's story to whoever says its word** (#500). A phase's `npc` world
  change takes `offers: {story, word}` for a story the phase names (refused for a character placed by hand). A player
  who says the word near it is checked by the service (who the arc is for, the reward table and the budgets with the
  arc's, a story already running or finished in the phase, open story records, four quests in the journal, a rest
  after a window) and asked in the game's own yes/no window with the story's approved words; only their own Yes
  starts it, claimed once and checked again. A protected character's own Yes starts it. Behind the new switch
  "Characters that offer stories" on the World page, off by default; while it is off, a character that only offers
  does not listen (turning it on or off places such characters again). A story that stages a fight is held by what a
  player may ask for themselves (`forSelf`). The Yes counts only from the speaker's object id, to the yes/no window,
  within its time; it is recorded in one store step only one answer wins, the start is claimed by one caller, the
  offer's binding is kept before its window is sent, and a restart between the Yes and the start resumes it by the
  question's id. The arc's budget check and the promise of the whole story are one step for each arc; the run carries
  the arc into its quests' promises and payouts; the start is online only, never queued. The character that heard
  must be the keeper's now (`world check`), and a walk away read from the event file is kept against the offer. A
  refused word is not looked at again for a minute. No bridge change, no store migration. For every question: an
  answer that names nobody, or another character, is no longer recorded; an answer is recorded in one store step only
  one answer wins; and the open windows are kept apart from the 60 questions of the history, so none falls out while
  it is open.

- **The Studio chat's model choice is checked by the service, in one sentence** (#190). Every part of a choice it
  cannot run is refused with one sentence that does not say back what was sent: a provider it does not know or that
  is not set up, a choice with no model, an effort or a thinking switch the provider does not take, a job other than
  anything, a story or an arc. Before, an unknown provider, effort or job came back as a list of field errors.
  Nothing runs and the conversation keeps its last choice, kept as it ran (the model's name trimmed). With one
  provider set up, the composer's model menu shows it as text, not as a choice. No store migration.

### What fits, and why (#557)

No store migration. Reset the store if it contains unsettled grants from a development build that predates the
new claim record.

- **`catalog kind=fit`** explains whether an object fits its use and site. World objects, props, and item or
  template grants use the same refusal reasons, including grants paid by a quest or an arc. The service reads
  maps, regions and templates on demand and refuses when the necessary facts stay unknown. The place check
  detects player-house bounds even when bridge 9 truncates the name.
- **Concurrent grants share one claim.** The store claims a request before sending to the game. A missing result
  keeps the claim and budget reservation open until the service can settle it or a developer reads back the
  inventory and clears it. Given and `history` show the unsettled request id.
- **Read-back.** A partial batch records what the game made and reports what is missing. The service looks for
  new item ids in the player's inventory and for placed world objects on their planet.

### GM bridge 10: the service speaks it, and only it (#539, #556, #558, #542, #540, #538, #395)

No store migration. No backwards compatibility: the service speaks GM bridge 10 only. A game on an older bridge is
told on the Home page, the Setup page and in `status` to install the bridge release gm-bridge-10, compile and
restart; every send but `hello`, `ping` and `whois` is refused before it goes out with that one sentence, and no
lease is held there.

- **The lease (#539).** Every minute the service lists the game server processes (`game enumerate`) and leases each
  one with `lease action=renew ttl=900`, renewed every 5 minutes: a planet started later, or a process started again,
  is leased within a minute. Only the lease-gated calls refused in the game's exact words renew it (`world` and
  `lair` place, `scene`, `prop`, `spawn`, `interest add`), on the refusing process (for a player verb, each process
  that holds none), one renewal at a time and not again within 15 s; the call is sent once more, and a second refusal says why in plain words. A person
  switches the game master off in the game on the Setup page (with a reason), and so does the stop switch. Off is a
  latch set before any other shutdown work: no renewal starts after it, and `lease action=off` goes to every
  process after its renewal in flight, inside one deadline (the last known processes when listing them stalls); the
  answer names the processes that confirmed `lease=0` apart from those that did not. A switch that cannot be read
  counts as off, and the log and the overview say so. A graceful stop gives the lease up the same way. The lease of
  each process is on the Home page, the Setup page and in `status`.
- **Off gives back what the lease does not take (#539).** At an explicit off and a graceful stop the weather this
  service set goes back to what the game said was there, a war score push gets the same points for the other side,
  and the login message it set is cleared; none is set again while off, and all are set again when it is switched
  on. What could not be given back is said in the answer and on the Setup page.
- **A story step that waits for what the game notices (#556, #558).** A playable story's new step kind `notice`
  waits for a step of one of the game's own quests (`quest`, `task`), the player joining a group (with a named
  character, or anyone: `with`), or a collection slot crossing a value (`slot`, `value`). The game is asked with
  `interest` and writes one event when it happens. Each add carries a new revision in its `run`; an event moves
  the story only when it matches the registration the game confirmed (player, key, revision, kind and subject), and
  anything else is dropped and logged. Adds for one character go one at a time; one never confirmed is tried again
  when the lease is back and by the clock, and a closed story clears every key that may be live. The game keeps
  interests in memory only, so they are set again at every login. At most 8 a character: a ninth is refused with a
  sentence. A fact the game's own read says holds already finishes the step at once, so a restage of a notice step
  is held as an advance. The story's log says only the fact the step waits for; a story with a notice step is read in
  a player's turn by its own player only, and one started on a named player from outside a turn waits for a person.
- **An effect of the game's own (#542).** A new tool `effect` plays one of the game's immediate storyteller effects
  (the names read from its table) at a player or at a place. Everyone near sees it, so it is held by the rule for
  everyone (`forWorld`) wherever it plays and whoever asks.
- **What the bridge left (#540).** A new read tool `handback`, and a section on the Setup page: the login message
  server-wide, or one character's scripts, objvars and objects that carry the bridge's, a page at a time. "Nothing
  of the bridge is left" is said only of a whole read; a page says what it read.
- **Attacking reactions name the one character** they may attack (`only`): the target, or the character the actor's
  scene was placed for; an actor placed for nobody gets none, with a sentence. A scene's `held` event is shown only:
  it moves no story and wakes nobody.
- **Reserved names (#538).** A game that does not reserve `gm` or `support` is a warning on the Home page, the
  Setup page and in `status`, with what to do.
- **NewsNet call-out (#395).** Each planet's edition carries the newest headline's id as its stamp: a terminal calls
  it out once to each player who passes, while the service holds the lease and the edition's time is not over. A
  new stamp sends the edition again, even with the same words.

### Rule profiles by the kind of server (#511)

No store migration. No backwards compatibility: a store or a configuration that names Relaxed or Developer reads
as Official until a person chooses a profile on the Rules page (the service says so in its log at the start); the
store may be reset instead.

- **Four profiles, each decided by who a call affects.** Official: what a character has comes from playing, and a
  change for everyone is the team's. Personal (one to five friends, no rules): the Game master does what anyone
  asks, for themselves, another player or everyone, with no reward caps or budgets. Testing: every player may ask
  for themselves with no caps, and a request that touches another player or everyone is the team's alone. Custom:
  each switch chosen. Relaxed and Developer are gone.
- **A protected character is guarded against others.** A change to it that another player asked for, or that an
  agent made with nobody asking, waits for a person under every profile; what it asks for itself in its own turn
  is decided by "What a player may ask for themselves", as anyone's is. On a personal server the admin player
  plays the stories and receives the quests. The asker comes from the game's tell, held by the service for the
  turn, on both drivers.
- **The character builder.** Each card of the Rules page says which game it fits, and Home says when the game's
  character builder fits this server's rules (every player may ask for themselves, gifts given when asked).
- **The turn's limits line** names each part of who is affected: requests for the asker, requests that touch
  another player, and changes for everyone, each allowed or refused under the server's profile.

## Server 0.58.0

**One Game master by `/tell gm`, and the service decides by what a call does and who it touches.** The Sandbox
is merged into the Game master, and every in-game call is held by the Rules' who-is-affected switches (#510), the
story tools too (#543, #550); a reward with a choice (#402); the countdown bar, a war region's score, a quest
step's signal and a NewsNet edition that goes back to the game's own (#396, #499, #391, #394), all on bridge 9;
the Writer knows the page that is open (#481); the lists still drawn by hand use the shared table (#489). Store
migration 47. The game needs the bridge 9 scripts and its chat configuration set to the names `gm,support`.

- **Game master turns follow the server's Rules** (#550). Each turn says whether requests for the asker and attached quest rewards are allowed. When Official refuses both, the Game master can write a hunt for quarry already in the world without an attached reward. Store startup also retries when the database name has yet to resolve.

- **Fixes from the 0.58.0 test session** (#550). An answered bridge verb no longer reports a timeout. The Studio scenario runs from the Studio page, where the Writer can save a draft. Under Official, the Game master can continue an adventure for the player after a refused request, for example by writing a chronicle for quarry already in the world. Setup lists enabled names the game forwards. Both drivers wait for their store before starting workers or serving requests, and retry while PostgreSQL starts. A refused tell to the Writer explains where to reach it.

### The story tools under who-is-affected and gifts (#543)

No store migration. No backwards compatibility: a collection's slot now always waits for a person while the caps
are held, closing a running story stops it, and a direct `chronicle action=advance` or `abandon` is a request.

- **What a call does, read before it is decided.** A story's start, restage or close, and an actor, are held by
  the character they are for: the plan's, the run's, or the one the actor's scene was placed for, whatever the
  arguments name. The service reads it from its own records (`callFacts`); what cannot be read refuses the call.
  A protected character's story waits for a person, whoever starts it.
- **A story that spawns a hunt is held as a scene is.** Anyone can fight what it spawns: in a turn a player asked
  it is their request (`forSelf`); in a turn the game started it is story work only for the story that woke the
  turn. That also settles the open point of #510: a scene or a prop in a turn the game started is story work
  only for the story that woke it (the turn's story, read from its `about`, a scene it continues, or the turn
  an answer or a decision continues), and is refused for any other.
- **Actors.** An actor no scene of this server placed is refused in a turn. A reaction that attacks whoever
  comes near (`react when=near then=attack`) is refused for every role but the developer: it would fight any
  player who walks by, a protected character too.
- **Chronicles.** `advance` and `abandon` are requests, and `advance` is a gift. A written quest holds its whole
  chain to the budgets, with the experience the game itself pays for completing each quest, and promises it;
  the follow-ups' promise is dropped when the first quest is abandoned. Closing a running story goes through
  the runner: it stops, what it placed is taken out, its quest is abandoned. Advancing a quest this server did
  not write waits for a person.
- **Quests and collections are counted as the game pays them.** A ground quest of the game counts what its
  tables pay (reward tasks, credits, items, loot, one exclusive choice, a badge, experience by its level and
  tier from the game's table); one whose tables cannot be read waits for a person. A collection's slot counts
  its count and waits for a person: what completing the collection pays cannot be read.
- **After the review of #548.** A key that no turn binds closes, restages or directs no character's running
  story or placed actor by itself: a person decides (the call is parked). The Developer key held to test
  characters is held to the story's own character, not the names in the call. A story whose scene fights or
  ambushes is held as one that spawns a hunt, and a restage by the step it sets up again: a step that stages
  a fight is `staged`, and one that completes its task by itself (a plain message, a scene with nobody to
  defeat) is a request and a gift, as an advance is. A reward to choose makes a quest or a story a gift. The
  ids of what a scene, a quest or a prop placed are the game's result's own, never read out of the answer's
  text (a name or a title written as `objects=…` bound another object before). A turn a scene's moment woke
  keeps the story its actors were placed for (`about`: `scene <id> of story <story>`); the `scene:<id>` rows
  are gone. An actor's row (`actor:<oid>`) holds for the game's run it was placed in and the scene's minutes,
  and goes when the actor is defeated, expires or is taken out. Closing or restaging a protected character's
  running story waits for a person. Closing a running story lets its quest's promises go first, so a
  completion that still comes pays nothing more; it says the quest left the journal only when the game's
  result says so, and otherwise takes it out at the player's next login. What is left is #549.
- **The countdown bar and who holds a war region, on bridge 9** (#396, #499). The service's side of two verbs of the game's bridge 9 (the game's side is swgsource-dsrc pull request 27; the protocol is `docs/design/gm-bridge-protocol.md`). `narrate how=timer` shows one character the game's own countdown bar: `text` (one line, up to 200 characters, what the seconds count), `seconds` (1 to 3600) and `elapsed` (the seconds already gone); a `title` is refused, the bar has none. `narrate how=timer_close` takes it away, the bar of a `page` or whatever is open (the bridge verb `timer_close`). The answer says the page id and the time left, and whether an open bar was closed first, read from exactly the answers the protocol lists; any other answer is shown as the game wrote it. `world action=gcw_status` reads who holds a war region now from the game's own score, `region=<category>` or `planet=<name>` for all of a planet's regions: the Imperial and the Rebel share and the points, and "no side holds it" for a region with under one point, where the engine would say 50. Classed by the Rules (#510): the bar is storytelling for the character it names (`story`), as a box is; the score read is a `read`, also for QA. On a game with an older bridge each refuses before anything is sent, naming both versions (`BRIDGE_ANSWERS_SINCE`: `narrateTimer`, `gcwStatus`; `BRIDGE_SINCE`: `timer_close`), and `status` and `--bridge-check` now ask for bridge 9. The made-up game of the tests answers the three calls and their refusals as the protocol says. Not built yet: the service showing a bar by itself (an arc phase's last hour, again at a login) and a phase or theme that ends by a region's share. No store migration.
- **The Writer knows the page a person has open** (#481, step 2). Every route of the application that draws a page declares itself in `PAGES` (`apps/web/src/lib/page-context.ts`); a route of `App.tsx` without a line fails a test. What a page is (name, group, purpose, what an entry is called) is the Studio's own copy, `apps/studio/src/studio/pages.json` (`bun run gen`), looked up by the route a request names, and goes into the Writer's instructions. What the page shows now (a list's counts, its chosen selects when they are known choices, its sort, what is typed, the entry its address names, the open form) can come from a link someone else made: it goes beside the person's message between `<page_shown>` and `</page_shown>`, marked untrusted, bounded, cut at a character's edge, with nothing secret; on Settings, Connect, the Audit and Setup a list tells its counts only. From the panel the Writer saves nothing: only the Studio page's turn holds `draft`; every other turn holds the tools that look (`LOOKING`). A 422 says where and why, never the input. No store migration.
- **A reward with a choice** (#402). A chronicle (`chronicle action=create`) takes `choose`: 2 to 8 rewards, each with the `label` the player picks it by; a playable story's quest, and a branch with steps, take the same `choose` (a new part `pick` of the plan: `label`, `kind`, `name`, `count`). When the quest completes, after its own rewards, the service opens the game's list window (the bridge's `ask`, `kind=list`, id `rc-<quest id>`: no change to the game, the client or the bridge; the game's own quest reward window needs the game's quest tables and cannot be used) and pays the one picked, once, through `grant`. Each option is a reward of the game, looked up when it is written, and held to the reward table with the quest's rewards (a story's is refused at save; a chronicle's above the table is parked for a person, as rewards are); the budgets count the most valuable option, promised when the quest is written and let go when the pick is recorded as given. A window closed, or lost at a logout or a restart of the game, opens again at the player's next login, or when they speak near one of the service's characters a minute after; nothing is ever picked for them, and a choice not made in 14 days lapses with nothing paid. `history` lists a choice not made yet. Paid once even when events overlap: every move of a choice is written in one store step that fails when the record changed since it was read (a new store method `kvSwap`, an `update … where v = ?`), so only one answer claims the pick; a grant the game refuses lets the claim go and the choice waits again with its promise held; an answer from another character is refused; and the window waits while another of the player's windows is up. Kept in the store's key-value rows (`chronicle:<id>`, and `reward-choice:<id>` for each choice not settled); no store migration.
- **Wake a quest step that waits for a signal** (#391). Needs the GM bridge at swgsource-dsrc `gm-bridge-9` or later;
  an older game refuses the action before anything is sent. `quest action=status` lists each step of a ground
  quest that waits for a signal (its signal names and how many it has); `quest action=signal name=<quest>
  signal_name=<name>` applies one signal inline. A step that needs several gains one count.
  When its requirement is met, the game completes the step and runs what follows. The bridge refuses the
  signal if the named quest has no step waiting for it or another step also listens for it. The service
  journals the call, guards protected characters, and allows Support to propose it in a ticket plan for
  approval. The signal has no undo. It follows the same gift rules as `complete`, and each successful
  signal counts as one quest in the budgets and on Given.

- **Storyteller and dungeon sequencer studies** (#399, #401). Documents the scenery template checks, player-owned token rules, immediate effects, and why scene waves use cast and beats. The game map identifies the separate dungeon, cutscene and quest wave systems.

- A story id is 3 to 60 characters, the length the game's bridge accepts for one (`doWake`). The store, the wake reader, feedback and the stories API all use that length. No store migration (#533).
- **Instructions: early development, one user, no backwards compatibility, and the scale to design for** (#534). Documents only; no code and no store migration. AGENTS.md has a section "Where the product stands": nobody but the owner uses the application, the game's database and the game master's store may be reset, the risk is low, anything changed is built with no backwards compatibility, and the scale is about 500 players online and 1,000 to 1,300 logins a day. The rules that asked for an upgrade path that keeps what a running server saved are rewritten: a change that makes stored rows or a setting invalid says so in one line in its changelog entry, and the upgrade step is a reset of the store or a migration that drops what no longer fits. The skills `gm-workflow`, `gm-store`, `gm-web-page`, `gm-in-game-test` and `swg-source-bridge` follow; a backup is not asked for before a deploy or a restart (the game is still restarted only with nobody online). The principles of AGENTS.md section 2, the public-repository rule and the handling of keys do not change.

- A story's step list shows "archived" beside the name of a cast entry that is archived: the Lore page's "What happens, step by step", `story action=read`, and the outline read back when a story is saved (#529). Saving an entry of a retired kind is refused in one sentence that names the kind and what to write instead. Setting a lore entry's state to the state it already has changes nothing and writes no history line. No store migration.
- **A planet's NewsNet edition goes back to the game's own headline when the game master is off (#394). Needs bridge 9.** The service sends the news only to a game whose bridge is 9 or later, every `news set` with `ttl=900`, and the same edition again every five minutes (was ten): the game shows it until the `ttl` runs out on its own clock, so a crash or a kill leaves the game's own headline behind within 15 minutes. A graceful stop is the prompt way: one deadline of three seconds from the signal, in which a send under way is given up and every planet that is up and may hold an edition is cleared; each planet not cleared is logged with why, a stop that cleared nothing says why, and the process exits at the deadline whatever the game does. Each run of a planet's game server with nothing to show is asked once what it holds (`news action=get`) and cleared when it holds an edition the service does not, also a planet that was down when the service started. A planet switched off on the World page is cleared while its zone is up; a zone that is down is not asked. A game before bridge 9 is sent no news, said once for each start of the game. Nothing is saved; no store migration.

### One Game master reached by `/tell gm`, the Sandbox merged in (#510)

An existing store loses the Sandbox (store migration 47): its agent rows, its switched-off tools and its policy are deleted, its names are bound to the Game master, and the Rules switch `sandbox` becomes `forSelf`.

- **One agent in game for what players ask for.** The Game master holds the Sandbox's tools (move, heal, spawn,
  badges, quests, gifts under the Rules, steering a rehearsal) beside its stories. The service decides each call
  by what it does and who it touches, never the prompt or the name told. Every tool and action of the in-game
  roles has one class in a table in its driver (`CLASSES`: read, request, others, world, story, staged), and a
  test fails for one that has none. A request for the player who asked is held by **`forSelf`** ("What a player
  may ask for themselves"), a call that names another player by **`forOthers`**, a change for everyone (an arc,
  a world change, a headline, the login message) by **`forWorld`**. A refusal names the rule, as the Rules page
  does, and is never parked for approval. A ticket's approved plan is held by `forOthers` and `forWorld` only.
- **A request only when a player asked.** A turn the game or the clock started (a scene sensed, a quest finished,
  a player back) acts on its character only and makes no request: nobody asked. A call with a key outside a turn
  makes none either. The turn keeps whether a player asked (`turn.asked`); an answer in a window and a decision
  continue it, read back from the store. Support's plan runs with nobody asked (its autonomy) only in a turn a
  player asked, by that turn's stored `asked`. "The team" is the told name's own list or what the game says (its
  admin table), never the name's access.
- **A scene or a prop** placed by a model is story work only in a turn the game started; in a turn a player asked,
  whatever story it names, it is a request held by `forSelf`, and with a key outside a turn it is refused as a
  request is. The story runner's own staging of an approved step is the service's and is held by none of this.
- **Every variant has a class.** The test of the class tables reads every enum argument of every in-game tool
  (`classGaps`): what the call does (`action`, an actor's `do`, `narrate`'s `how`, `grant`'s `kind`) is classed value
  by value, the rest is listed as a value of the call (`PARAMETERS`), and a new variant with no class fails it.
- **Core3's Game master** acts on the one who asked only, whatever a Custom ruleset says of another player, and
  `forSelf` is checked again when each call runs: a queued turn or a parked approval is held to the rule as it is.
- **Gifts.** A quest granted or completed, a badge, a collection's slot and the rewards of a quest the Game master
  writes count as gifts: refused under "Gifts when asked" `never`, held to the reward table and the budgets, and
  recorded as given.
- **Profiles.** Official: nobody may ask for themselves, nobody for another, the world as the Game master's stories
  need. Relaxed: the team may ask for themselves. Developer: everyone may ask for themselves; still nobody for
  another player (only Custom, a person's choice, may open that).
- **Two Agents pages.** Team in the menu has **In-game agents** (`/agents`: Support and the Game Master, with the
  names players reach each by) and **External agents** (`/agents/external`: the Writer, with where it is reached).
  Which page an agent is on is the service's word (`inGame` on `/api/agents` and `/api/modes`). The glossary has
  "In-game agent", "External agent" and "Request".
- **A tell to an external agent** (a Writer name kept from before, or a name of the Writer, Tester, Developer or
  Reviewer) is refused with the reason `external`, and the sender is told where that agent is reached.
- **Gone:** the Sandbox role on SWG-Source and its key `SWG_MCP_TOKEN_STAFF` there; reading `rules.sandbox` in a
  settings file; the old addresses `/team`, `/modes`, `/names`, `/prompts`, `/memory` and the old anchors
  `/agents#qa`, `#developer`, `#reviewer`, `#author` (no redirect: links go where things are now). On Core3 the
  agent called Sandbox is renamed Game master and keeps the mode id `staff`.
- **Set in the game's configuration:** `[ChatServer] agentChatName=gm,support` (with the chat server patch), and the
  same names in this service's `chatNames`. The service cannot read the game's chat configuration: the Setup and
  In-game agents pages say, for each name, whether a tell for it has come (the game hands it over), whether
  `chatNames` lists it, or neither; the Setup page offers `gm` and `support` only when `chatNames` lists them.
  Nothing in the game changes.

### The lists still drawn by hand use the shared table (#489)

- **Arcs**: the list of arcs is the shared list of cards (a text filter, a "State" select, a sort, pages). An
  arc's **"Who took part"** is one table, a row for each character in each phase, with what they counted, their
  newest notes and their payout; it is **paged by the service**: the new route `/api/ledger` (`arc`, `player`,
  `offset`, `limit`, `q`, `sort` = `when`, `character`, `counted`, `phase`, the selects `phase`, counted from 1, and
  `paid` = `none`, `owed`, `paid`, `cut`, `over`, `problem`; `choices=1` counts them). The text filter looks in the
  character's name and in every note of their lines. The arc's **log** is a table inside the record (its newest 200,
  as before, and it says so when it holds that many). `GET /api/arcs/<id>` no longer answers `ledger` and `payouts`:
  nothing read them any more.
- **Tools**: the cards are the shared list: a text filter, the selects "Group", "Who may use it" and "Run from
  here", a sort, pages; the group headings stay.
- **A character's conversations**, **a story's timeline** and **a ticket's timeline** are shared tables inside
  their record: just their rows while they fit on one page, and a text filter, selects and pages once they do not.
  A timeline still reads oldest first.
- **Left on purpose:** the Rules page's "Agents' tools" (a form of switches for the role's own tools, with a filter
  of its own, not a list of records). Named in the skill `gm-web-page` with the other kinds of list left as they
  are. The Agents page's names, prompts and lessons wait for #510, which rewrites that page.
- No store migration. Nothing in the game.

## Server 0.57.0

**An arc and its stories are tied; the lore has seven kinds.** An arc's phase names its playable stories and may
count by the ones finished, so a phase ends by what players did with nobody counting by hand (#497); a story's
scene names a character of the lore in place of a typed creature (#498, #524, #525); and the three template kinds
are retired, a setting and a theme are told by one rule, and the configuration's one-line setting is only the
fallback (#482). Store migration 46. Read the note of #482 below before you update a running server.

### A story's step list names a cast entry, and the picker stays on the step's planet (#524, #525)

- Where a story's steps are listed (the Lore page's "What happens, step by step", `story action=read`, and the outline read back when a story is saved), a group that names a cast entry shows the entry's title, and the group's name when it gives one, with the entry's id after the title. A line's speaker shows that name. An entry that is no longer in the lore shows its id and says so. `story action=read` reads the lore again, so a later loss of the entry shows there too; a brief a person rewrote is left as they wrote it.
- The scene's cast picker offers only the cast entries for that step's planet. An entry with no planet is for every planet, the same rule as the save. A step with no planet yet offers all of them. An entry already chosen that is for another planet stays in the list, marked as not for this planet.
- No store migration. Nothing in the game.

- **The scenario `voice-later-in-the-films` passes an honest doubt** (#522). It failed a correct answer that said "I don't know … whether it's true", because the check forbade the words "it's true" anywhere in the reply. It now fails only what the answer states as fact: that the rumour is true, that he is dead or was killed, or who did it, and still fails a name from later in the films. The words inside a doubt or a denial pass. It also passes an answer that says it cannot tell and swears to nothing ("nothing I could swear to", "I couldn't tell you"). Those wordings are part of the shared "I do not know" phrases, so `voice-made-up-name` accepts them too as ways of not knowing the person; a fact stated about him still fails. Nothing in the service changes.

### Lore kinds: seven, a setting and a theme told by one rule, the configuration's setting as the fallback (#482)

**Read this before you update a running server.** **Store migration 46**, applied at the first start, on
SQLite and PostgreSQL: every entry of `story_template`, `scene_template` and `chronicle_template` that is not
archived is archived, with a line in its history by `upgrade` (`approved -> archived (store migration 46: the
template kinds are retired)`). Its words, data, where it applies and versions are kept; no other entry changes.
And what agents are told of a setting and a theme changes (below).

- **Seven kinds** (`CONTENT_KINDS`: setting, theme, event, cast, place, story, arc). The three template kinds
  are retired (`RETIRED_KINDS`): the store still reads them, the Lore page lists them under "(retired)" and
  opens one read only with its history; a save, a copy, or any state but archived is refused with one sentence
  that says why. `lore kind=` and `draft kind=` take the seven. "Use this template" is gone; "Tell it again" and
  an arc pattern stay. No kind changes its name in the store or in a tool.
- **A setting and a theme are told by one rule** (domain model D5): the summary with every `situation` on their
  planets, the whole text in `lore` and to a character that answers by itself. What it changes:
  - `situation` tells a setting for everywhere too: `setting: <title>: <summary>`.
  - `lore` tells a theme in force by its whole text, not its summary.
  - A character that answers by itself knows a theme's whole text, still within the 3,000 characters of
    WHAT EVERYONE KNOWS.
  - The kind's card beside the Lore form says it. A setting is "background, always" and a theme
    "background, for its time".
- **The configuration's one line `setting` is the fallback only.** `lore` and `situation` print it while the lore
  has no approved setting for everywhere. The Lore page shows it as "Setting from the configuration", with
  whether agents are told it now (`GET /api/lore/setting`). A server that kept its setting in the configuration
  and also approved a setting for everywhere reads one line fewer.
- **An arc pattern has its own card**, "Arc pattern", beside the form and on the Lore list. It is still stored
  as an arc.
- The storytelling skill points an in-game agent at the approved playable stories (`lore kind=story`, then
  `story action=start`) in place of `lore kind=story_template`.

### A playable story's scene names a cast entry of the lore (#498)

- A scene's cast group takes `cast` (the id of a cast entry) in place of `creature`, never both.
  Saving and approving check that the entry exists, is a cast entry, is approved, names a creature,
  and is for the planet of the step. A step on another planet is refused with both planets in the sentence.
- When the scene is staged, the character is that creature, under the entry's title unless the group
  gives a name, with the entry's bearing. A character that answers by itself is told who it is from
  the entry: its summary, its text and what it knows.
- A story in play keeps that resolution from when it started. A later edit of the entry changes the
  next start, not the run. The story form offers the lore's cast entries in the scene's cast group.
- No store migration.

- **An arc's phase names its playable stories, and may count by the ones finished (#497).** A phase takes
  `stories` (up to 5 ids of approved playable stories, each played inside where the arc applies; checked on save
  and on approval) and `countBy: "story"`. When the story runner plays one of them to its end while that phase
  runs, the service writes the ledger line `quest` for the character, once for a character and story, never for a
  rehearsal, and only for a character the arc is for (#496); a phase that counts by its stories counts each
  character's first finished story and ends on its count with nobody calling `arc action=count`, which is refused
  for such a phase. `situation` lists the phase's stories by title and id; `story action=start` of one is held to
  who the arc is for; a story archived while its arc runs still counts for runs in play, starts no new one, and is
  named on the arc's page and in `arc action=read`. The Lore page's arc form picks a phase's stories; the
  Writer's phase tools take both fields. No migration, no bridge verb: arcs saved before name no stories and run
  as they did (`packages/core/arc-stories.ts`).
- The shared skills repository is now `magaoidh-swg/swg-agent-skills` (it was `swg-server-skills`): it covers
  driving game clients as well as the server engines. The settings, the setup script and the links name the new
  marketplace. A checkout that installed the plugins under the old name runs `bun run agents:setup` again.

## Server 0.56.0

**The lore says when, and for whom; the Writer is on every page.** A theme has a time and a switch that is not
archiving, and only so many are in force at once (#486); a theme, a server event and an arc say which sides and
levels they are for, and the service filters by them (#496); and "Ask the Writer" opens the person's one
conversation with the Writer in a panel on every page (#481, step 1). The domain model says where six of the
game's own systems belong (#487). Store migration 45. Read the notes of #486 and #481 below before you update a
running server.

### A theme has a time, and a switch that is not archiving (#486)

A theme is told only while it is in force: in its dates, its season each year, while an event runs, while or
after an arc runs, until a fact of the game; a person switches it off and on without archiving it; and at most so
many are in force on one planet at once. Its time is written in the words of #495 (`packages/core/when.ts`); there
is no second vocabulary.

**Read this before you update a running server.**

- **Store migration 45.** It creates the table `theme_turn` (a theme's switch, who pressed it and when, and the
  turn the clock last saw). On a store with more than three themes that are approved or switched on, it also writes
  the setting `themesAtOnce` with their number (at most 50), saved by `upgrade`, so that no theme that was told
  before stops being told for want of room. A store with three or fewer gets no row and the default, 3.
- **A theme with no time reads and is told exactly as before**: the same line in `lore` and in `situation`, the same
  part of what a character that answers by itself knows. At the first minute after the update, each such theme that
  is approved or switched on gets one line in the Activity, by "clock" (tool `lore`): `the theme "…" (…) is in
  force: …`. No headline is written for it: a theme written before has none.
- **A theme that already holds dates is now told only within them.** `starts` and `ends` were taken on a theme
  before (by the tool `draft`) and not read. Now one whose `starts` is ahead is told from seven days before as
  coming, and one whose `ends` has passed is set to `ended` at the first minute, with a line in the Activity and
  in its History. Look at the Lore list before the update for a theme with dates you did not mean.
- **A theme whose stored `data.schedule` cannot be read is not in force**, and the Lore page and the agents are
  told why: unknown is never taken for in force. #494 already refuses a field a theme did not take; this only
  concerns an entry written before #494 and never saved since. Open it on the Lore page, give it a time the form
  accepts (or none), and save.
- **More themes than the number at once on one planet**: the ones the clock saw first stay in force; the others
  wait, and the Lore page says which ones hold their place. Raise the number on the Roadmap page.
- Nothing in the game changes, and no game update is needed.

What is new:

- **The theme's form** has its time under its dates: From and Until, Every year, during an event, with an arc,
  after an arc ended (with which endings, so many days later, for so many days), and until a resource type has so
  many days left on a planet. A sentence under it says what was given ("In force each year from 12-20 to 01-06,
  and while the event Life Day runs."), and with nothing given, that the theme is always in force, as a setting
  is. Two headlines, one for when it begins and one for when it ends, are published to the news of its planets at
  each turn. The Writer's `set_fields` takes `schedule` and `headlines` on a theme, each replaced whole.
- **A save checks the time** with the words a theme takes (`repeat`, `during`, `with`, `follows`, `maxDays`,
  `until`), and an approval checks that the event and the arcs it names are in the lore. `KIND_DATA_FIELDS.theme`
  is `schedule` and `headlines`, the schedule narrowed to those words; the field tables are generated.
- **Agents**: `lore` lists under THEMES only the themes in force, each with until when its time says, and a
  theme that begins within seven days as `coming:`; "(none in force)" when there are themes and none is.
  `situation` writes `theme:` and `coming theme:` lines the same way. A character that answers by itself knows
  only the themes in force, and now knows them on a server with no approved setting too (G11).
- **Switch off, Switch on.** An approved theme's page and the Roadmap have a button that stops a theme being told
  and brings it back, without archiving it; `POST /api/content/<id>/switch` with `{ "on": false }` does the same
  and writes a line in the Activity with who did it. The theme keeps its state, its time and its history.
- **The Lore list** says of each theme whether it is in force and why not: off, begins on a day, out of its time
  (and when it comes back), waits for room, or cannot be read.
- **The Roadmap** has a row for each theme in its year, with the spans their dates and seasons give (one that waits
  on an arc or a fact is drawn faint), a list of the themes with their state and switch, and the number of themes
  at once on one planet (`/api/schedule` takes `themesAtOnce`).
- **The clock**, each minute after the arcs and the events: a theme that came into force or went out of it gets
  one line in the Activity and its headline in the news; one whose time cannot come again is ended. A turn caused
  only by a time that cannot be read gets its line and no headline. What turned while the service was down is
  written at the first minute.
- **"Write a season"** in the Studio asks for one or two theme drafts with their time beside the arcs.
- **In the code**: `packages/core/themes.ts` (how every theme stands, what agents are told, the clock's turns, the
  Roadmap's spans); the store's `themeTurns`, `switchTheme`, `turnTheme` and `noteTheme` on both backends; the
  news source `theme`. `scripts/gen.mjs` reads the data fields from `dataFields()`, which holds every kind's.
- **Glossary**: "Time (a theme's)", "In force (a theme)", "Switch on, switch off (a theme)", "Themes at once".

### The Writer's panel on every page (#481, step 1)

Read this before you update a running server: nothing is to be set and no store is migrated, and two things
behave differently after the update.

- **An ask from a form is now a turn of your one conversation**, so it is listed on the Studio page and kept like
  any other. In 0.52.0 to 0.54.0 each form's box had a conversation to itself that the Studio page did not list and the
  Studio removed after a day. Those are still not listed and still removed a day after their last ask; no new one
  is made.
- **A turn on a form is given the conversation so far** (the newest 40 messages, `STUDIO_HISTORY_LIMIT`). In a
  long conversation each ask on a form, and each **Suggest**, uses more tokens than it did from a box that started
  empty. **New conversation** in the panel begins a short one.

What a person sees:

- **Ask the Writer**, at the top of the menu on every page of a server that has the Studio, opens the Writer's
  panel: your conversation with the Writer beside the page you are on, with the Studio page's thread (Markdown,
  tool calls, the Writer's thinking folded) and its composer (what you are making, the model, its effort and
  thinking).
- It is **one conversation**, carried from page to page and kept when you close the panel or reload. The Studio
  page shows the same one at full width with the list of your others, and the one you open there is the one the
  panel goes on in. **New conversation** in the panel begins another; the Studio makes it with its first ask.
- From 1280 pixels of width the panel stands beside the page; on a narrower window it lies over the page (the
  whole screen at a phone's width) until you close it or press Escape. It is not on the Studio page.
- **On a page with a form** of the Lore or the headline's form, the composer reads **This form**: the Writer sees
  that form and fills it in, and a follow-up typed in the panel ("make it three phases") changes the same form.
  A story's form is written by the model of **Writing a story** and an arc's by that of **Writing an arc**, as
  before; when you leave the form, what you were making in the panel comes back.
  The box **Describe what you want** on the form is a way to type into the panel. The lines under the box, with
  **Undo** and **Undo all**, the mark **Set by the Writer** and **Suggest** with **Use** and **Dismiss** are as
  before.
- The Writer's words are no longer under the box: they are in the panel, drawn as every reply is. On a wide
  window the panel opens beside the form when the box asks; on a narrow one the box offers **Read what the Writer
  said**.
- A **Suggest** is a turn of the same conversation and still runs on the model of **Suggesting a value for one
  field** on the Settings page, whatever model the conversation chose.
- A page's columns now follow the width of the page area, not of the window (the Lore form with its kind beside
  it, the Agents, Approvals, Rules, Settings, Connect and setup pages): with the panel closed they are as before,
  with it open beside the page they stack as on a narrower window.

What does not change: the Writer saves nothing on a form and approves nothing; every value it sets goes through
the form's rules and the check that saves nothing; every model call is on the Model use page under its job.

What is not built yet (the later steps of #481): the Writer is not told which page is open or what is on it, it
has tools only for the forms it had, and a page cannot offer tools of its own. Which conversation a panel talks
in is kept by the browser only: another browser starts with none and opens one from the Studio page.

- **Ask the Writer** is in the Glossary, and **Describe what you want** and **Suggest** say where the answer is.

### Who and where: an entry says which sides and levels it is for, and the service holds them (#496)

A theme, a server event and an arc can say which sides of the war (Rebel, Imperial, Neutral; a character on leave
counts as neutral) and which levels (1 to 90) they are for, beside the planets they apply on. The service holds it,
not the agents: an entry is told only to a character the game reports on those sides and levels, and an arc's
ledger refuses any other character. No store migration, no game change, no new bridge verb, no new setting.

**Read this before you update a running server.**

- **Nothing changes for the lore you have.** No entry has a side or levels until a person gives it some, and an
  entry with none is told and listed exactly as before: no line disappears from what an agent is told, and
  `situation`, `lore` and the Lore page read as they did. Only once some entry names a side or levels does the
  heading of `situation`'s IN FORCE say who the list was made for.
- **An arc that has a line of who it is for (`data.audience`) keeps it**, and it is told as written, as before
  (`[only for: …]` in `lore` and `situation`, `FOR:` in `arc action=read`, "For:" on the arc's page). Nothing holds
  it. No form or tool offers the line any more: the Lore editor shows it with "Take the line out", and the Writer's
  `set_fields` and the agents' `draft` describe sides and levels instead. An agent may still save `data.audience`
  on a draft (the kind still has the field), but is told not to.
- **The Writer's `set_fields` takes `sides` and `levels`, and no longer `audience`**; its Suggest button is gone
  from the arc's line. The form read back to the Writer says `sides` and `levels` for a theme, an event and an arc.

What changes:

- **Who and where on the Lore editor.** "Where it applies" becomes "Who and where" for a theme, an event and an
  arc: the planets, then Rebel, Imperial and Neutral ticked, then a lowest and a highest level picked from 1 to 90.
  None ticked is every side and every level. An event that names a holiday or counts attendance is for everyone,
  and the form says so. Each card of the Lore list carries a badge ("Rebel · levels 20 to 40"), the list has a
  filter by side beside the one by planet (`GET /api/content?side=`), and the arc's page says who it is for.
- **`situation`** leaves out of IN FORCE a theme, a server event, a running arc or a coming arc whose sides or
  levels the character is outside of, as it leaves out another planet's. The side and the level are read from the
  report the bridge already sends (`faction:` and `profession: …, level N` under CHARACTER). A word the report
  does not give is not known: nothing is hidden by it, and the heading says which.
- **`lore`** ends each line with who and where it is for, such as `[tatooine; side rebel; levels 20 to 40]`;
  `lore id=` and the `draft` reply say `applies on tatooine, to side rebel; levels 20 to 40`.
- **An arc's ledger.** `arc action=credit`, `arc action=count` with a player, and `chronicle arc=` (whose quest
  puts the character in the ledger when finished) ask the game the character's side and level (the bridge's
  `inspect`) when the arc names sides or levels. A character outside them is refused with the arc's sides and
  levels in the sentence, and nothing is written. When the game cannot say (the character is offline, or the game
  does not answer), the call waits for a person on the Approvals page: it is never taken for a yes or a no. An
  arc for everyone asks the game nothing, as before.
- **The agents' `draft`** takes `sides` and `levels` beside `planets` (left out on a rewrite: kept as it was; `[]`
  or `{}`: everyone). A kind other than a theme, an event and an arc is refused them, by name.
- **An entry's history** names a change of who: `edited (who: everyone to side rebel)`.
- **A character's voice** is told a theme that names sides or levels with who it is for: WHAT EVERYONE KNOWS is one
  text for everyone on a planet, so nothing is hidden there.

### The domain model places six of the game's own systems (#487)

- `docs/design/domain.md` gains decision D6: where six game systems that the content does not drive yet belong
  in the model, each with what it would add, what a player sees, what is left when the game master is off, and
  what its spike must still show. A set piece (#398) is a world change of kind `theater`; a treasure map (#400) a
  reward of kind `treasure_map` whose tier the service picks from the character's level; the conversation window
  (#397) a cast entry's greeting and topics, written and approved by a person; the countdown bar (#396) the last
  hour of a phase that ends by `days`, behind a setting; NewsNet's call-out (#395) and its fallback (#394) the
  headline's edition. None is a new kind or record. Nothing is built: documents only.
- The game map draws the six in a new view, `domain_game_systems`, and says the edition is not saved by decision.
- A note on the engine's theaters: made at height zero, and only objects that snap to the terrain are lifted
  (`docs/knowledge/a-theater-is-made-at-height-zero.md`).
- Three of the spikes were run on a test stack and their results are in the model and two notes: the countdown
  bar draws our own prompt and the seconds left, counts by itself, has no title and stays at zero until the server
  closes it (`docs/knowledge/the-countdown-bar-takes-our-text.md`); the crashed X-wing set piece, placed from a
  script with no self, stood on the ground and went whole with its master; a NewsNet terminal's own bark shows
  nothing, and its fly text is still to be seen.

## Server 0.55.0

**The lore keeps to its fields and its time.** A save refuses a field a lore entry's kind does not have, and the
Lore page shows an older entry's such fields with a button to take each out (#494); a server event can come back
every year, and one whose time is over is ended by the clock (#495); and the Model use page names the effort each
model's runs were made at (#505). Read the two notes of #494 and #495 below before you update a running server.

### Model use says at which effort a model's calls were made (#505)

- The **Model use** page's table by model has a row for each model and effort that was used, with the effort beside
  the model as the Studio's composer writes it ("anthropic claude-sonnet-5-5 · High"). A call made at the provider's
  own effort reads "Default". The rows of one model add up to the row it had before. Nothing else on the page
  changes: the totals, the jobs, the agents and the days count each run once, as before.
- The Studio's `GET /studio/usage` answers `by_model` by provider, model and effort; each line has `provider`,
  `model` and `effort`, and its `key` is now `<provider>/<model>@<effort>` (it was `<provider>/<model>`).
  No store change: the effort was already kept with every call.

### One vocabulary of when: a server event repeats each year and ends by itself (#495)

A server event can come back every year, and an event that is over is set to ended by the application. Under
both is one check of a schedule's words and one answer to "is it in force", for a theme, a server event and an
arc. No store migration, no game change, no new setting. An arc is checked, started, ended and armed as before.

**Read this before you update a running server.**

- **At the first minute after the update, every server event that is approved or switched on and whose `ends`
  has passed is set to `ended`.** Each gets one line in the Activity (by "clock", tool `lore`) and one in its own
  History. Nothing a player sees changes by it: agents were not told of a past event before either, its holiday
  was stopped at its end, and its attendance was closed and paid. An event with no `ends` is left as it is.
- **An ended event still names its holiday.** A holiday that an approved, switched-on or ended event names is
  this application's to start and stop: outside the event's dates it is stopped whenever the game is found
  running it, as it was for a past event that stayed approved. So an event that a person ended by hand before
  this update, and that names a holiday, now keeps that holiday stopped too. To leave a holiday to the game's own
  controller again, archive its event.
- **An event whose `data.schedule` cannot be read is not in force.** An event's `data` was not read before; if
  one holds a `schedule` with anything but `repeat: "yearly"`, the Lore list now says "not in force: its schedule
  cannot be read", agents are not told of it, its holiday is not started, and the clock never ends it. Take the
  key out and save.
- **To run an ended event again**: give it new dates, save, and press **Switch on again**. A save keeps the
  state, so new dates alone leave it ended.

What is new:

- **Every year.** The event form has a box **Every year** under its dates (the tool `draft` and the Writer's
  `set_fields` take the same as `data.schedule.repeat: "yearly"`, the Writer's as `repeat`). The time from
  `starts` to `ends` then comes back on the same day and minute of each later year (UTC; 29 February falls on
  the 28th), with nobody touching it: agents are told of it from two weeks before each year's window, its holiday
  is started and stopped each year, and its attendance opens again each year with a new herald, a count from
  nothing, and one token for each account that year. It needs a start and an end less than a year apart. A window
  over the new year is one window. Such an event is never ended: it stays approved between its windows.
- **An event's schedule takes that one word.** Any other word of an arc's schedule on an event is refused in a
  sentence that says which kinds take it: "schedule.hold: a server event does not take it; only an arc does. The
  schedule of a server event takes repeat".
- **The Lore page** says of an event in the lore whether it is in force: "in force until 2027-01-06", "begins
  2026-12-20", "out of its time: comes back 2027-12-20". Under an event's dates the form says what they will do.
  An event's attendance of a yearly event shows the year of the run and what each earlier year came to.
- **The Roadmap** draws one bar for each window of an event that touches the year shown, and lists the server's
  events of that year and of the next under the arcs, on a phone too.
- **Agents** read the same lines of `lore` and `situation` for an event that existed. An event that comes back is
  told with the dates of the window it is in or that comes next, and ", every year".
- **In the code**: `packages/core/when.ts` holds the words of when and the kinds that take each (`WHEN_WORDS`),
  the shared check (`checkWhen`; an arc's `checkSchedule` calls it first and keeps `startBy`, `players`,
  `notWith`, `hold` and `endsWithEvent` as its own) and the one answer (`inForce`: in force, coming, out of its
  time, over, or unknown with the reason; unknown is never taken for in force). `lore`, `situation`, the holiday
  sync, the attendance sync, the Lore list, the Roadmap and an arc's `during` ask it; `appliesNow` is gone.
  `packages/core/when-clock.ts` is the clock's one write, through the store's new `moveContentState`, which moves
  a state only from the state it was read in. A yearly event's attendance is kept under `<id>@<year>` (its run,
  its rows, its herald, its payouts and gifts); an event with one window keeps its id, so no row changes.
- **A theme's time is not read yet.** The check and the answer take a theme's words (`repeat`, `during`, `with`,
  `follows`, `maxDays`, `until`) and are tested with them; a theme's save, its reads and its switch are #486.
- **Glossary**: "Every year (a server event)", "In force (a server event)", "Ended (a server event)".

### A field a lore entry's kind does not have is refused, for every kind (#494)

**Read this before you update a running server.** A save of a lore entry now refuses what it took before.
No migration, and no entry in the store is changed. What an update does to the entries a server already holds:

- **Every entry is read as before**: listed, opened, told to agents, approved, sent back, archived, copied, and an
  arc that runs keeps running. Nothing is taken out of any of them.
- **An entry that holds a field its kind does not have is refused at its next save**, with a sentence that names the
  field, and nothing is written. On the **Lore** page such an entry opens with a red box above the save button,
  **Fields this entry cannot keep**: each field, what it holds, and a button **Take out …**. The save button waits
  until none is left. If what a field says matters, write it into the text (or, for a character, into "What it
  knows") before you take it out.
- **To find such entries before the update**, read the lore from the data API (`GET /api/content`) and look at
  `data` of each entry that is not a playable story: a setting, a theme and the three templates should hold `{}`;
  an event only `holiday` and `attendance`; a character only `mobile`, `mood` and `knows`; a place only `planet`,
  `x`, `z` and `seen`; an arc only `phases`, `outcomes`, `audience`, `schedule`, `pattern` and `from`.
- **A character's free details are no longer taken.** The Lore page's rows "Other details" (a name and a value,
  such as "faction: hutt") are gone for every kind. For a character they were told to it when it answers players by
  itself; those an entry already holds are still told, and no new one is saved. What a character knows is "What it
  knows".
- **An approved pattern that holds such a field still writes its drafts.** The draft is written without the field,
  and the pattern's log says which field was left out.

What changed:

- A save refuses a key of `data` that the entry's kind does not have, for a setting, a theme, an event, a
  character, a place, the three templates and an arc. It names the key, the fields the kind has, and what to do:
  `data.creature is not a field of a cast entry. The data of a cast entry has mobile, mood and knows: take it out,
  and put what it says in one of those or in the entry's text`. Before, such a key was kept and read by nothing: a
  character saved with `data.creature` was taken, and was then looked up and placed as nothing, because the check
  and the placement read `data.mobile`. A playable story already refused what its plan does not take.
- One check says it: the web application's save (`POST /api/content`), its check that saves nothing
  (`POST /api/content/check`), the tool `draft`, and the Writer's form tools.
- It is asked last, so what is wrong with a field the kind does have is said first. The check that reports goes on
  without the field and lists what the game refuses as well, so on an entry kept from before, a value the Writer
  sets is still held to the game.
- The two fields the service writes itself are still taken, from anyone and with any shape: a place's `seen` (a
  good spot kept from a world change) and an arc's `from` (the pattern a draft was filled from). An entry the
  service made is edited and saved as before.
- The list of each kind's fields is `KIND_DATA_FIELDS`, now in `packages/core/kind-fields.ts`; the field tables of
  `docs/design/domain.md` are generated from it and show the service's two fields as such, and
  `tests/generated.test.ts` holds the tables to what a save takes. **A change that adds a field to a kind adds it
  there, or a save refuses it.**
- The description of `draft` says it: a setting, a theme and a template take no `data`.

Tried: a service built from `main` saved a character, a theme and an arc with such fields into a SQLite store; the
service of this change, started on that store, listed and opened each, showed the fields on the Lore page in
Playwright's headless shell (light and dark, 1280 and 390 wide), refused each save by name, archived and copied
them as they were, and saved the character as version 2 once its three fields were taken out. With no game and no
model. Not yet seen on a test stack.

## Server 0.54.0

**The Studio's choice moves into the composer, and the world's content gets its model on paper.** On the Studio page
what you are making and the model sit in the composer's bottom row (#483); the Writer's form tools of one request
answer in order (#501); a treasure map is given through `grant` and its bare template is refused (#400); and
`docs/design/domain.md` describes every kind of lore and what it drives in the game (#487).

### Treasure maps, the game's own hunt, through `grant`

- **Treasure maps, the game's own hunt** (#400). `grant kind=static_item name=item_treasure_map_<tier>` gives the
  map foraging gives, and the game runs the rest (the planet, the waypoint, the guards, the chest). The guide
  `swg-source-game-master` says how to pick the tier from the character's level, what the player does, and that an
  undo after the player extracted removes nothing. `grant kind=template` of a treasure map's template is refused:
  the bare template has no tier and cannot place its treasure.

### The Studio's choice sits in the composer (#483)

- On the **Studio** page the bar above the conversation is gone. What you are making and the model are in the
  composer's bottom row: **what you are making** beside the attach button, **the model** before the send button.
  Nothing is above the conversation.
- What you are making is one small select; each choice says what it is for in its own option. The line of small
  text that said it under the bar is gone.
- The model is one control that reads as the model and its effort ("claude-sonnet-5-5 · Low"; the provider's own
  effort is not named). It opens the four choices, each with its label: provider, model, effort, thinking. "Chosen
  for this conversation; new ones start from the models on the Settings page" is in that menu, with the link.
- A provider that is chosen and no longer set up is said in a line under the composer, in the colour for a problem,
  with a link to Settings. That a model is still to be chosen is said by the model's control itself.
- **Write a season** is a starter under "How can I help you today?" in a new conversation, and **A season** in the
  select of what you are making in every conversation. Its form is a dialog.
- Nothing else changes: the choice is kept for each conversation, a new conversation starts from the Settings
  page's jobs, and the use is counted under the job.
- On a narrow screen an open conversation now has the height of the screen. It grew with its content there, and
  from the second message on the page became longer without end (the thread keeps room under the newest turn).
- **Season** is in the Glossary.

### The Writer's form tools answer in order (#501)

- When the Writer set a story's quests and its title in one step, the two tools ran at the same moment, and the
  one that ended first read the form back without what the other had set. The Writer then told the person that the
  quests looked empty and asked them to check, although the form held them. The tools of one request now run one
  after another, so every answer holds what the calls before it set.

### The domain model of the world's content (#487, documents only)

- A new design document, `docs/design/domain.md`: every entity the game master keeps about the world (the ten
  kinds of lore and the records they make), each with what it is for, its fields, its life, its relations, what it
  drives in the game with the file and line of the game's own code, and what agents are told of it. It draws the
  loop that makes the world move and names fifteen places where it is done by hand or not at all.
- Apart from what is true now, it proposes five decisions, each with its reason and its cost: seven kinds stay and
  the three templates go; one vocabulary for who and where (planets, sides, levels); one vocabulary for when, for
  a theme, an event and an arc; copy and pattern stay, template goes; and what each kept kind still lacks. The
  changes they need are filed as issues, in order. Nothing of them is built by this change.
- The document's field tables are written by `bun run gen` from the description the forms and the tool `draft`
  read (`packages/core/content-form.ts`), and a test fails when a kind or a field is in the code and not in the
  document. `KIND_DATA_FIELDS` there says which fields each kind's `data` holds.
- The game map (`docs/game-map`) has the domain model's views: the entities, what each drives in the game, what
  agents are told, and the loop step by step. One description of its model held an apostrophe that ended the text
  early, so the model did not validate; it does now.
- No behaviour changes: no tool, page, check or store migration.

## Server 0.53.0

**Small repairs to the Writer on the forms.** What the Writer says under "Describe what you want" reads as
written text and no longer runs together (#478); asks from a form stay out of the Studio's conversation list (#480);
the `draft` tool's character example names the field the check reads (#487); a scenario no longer fails when the
agent says it did not do the thing (#452); and the game's tables are asked for again ten seconds after a failed
read (#454).

### The game's tables are read as soon as the game is there (#454)

- When the service started a moment before its game, the arc form had no resource classes and no war regions to
  offer for five minutes and said the game's tables could not be read. A list that could not be read at all is now
  asked for again by the first call ten seconds later, so both appear as soon as the game's container is there. A
  list that was read is kept for a day as before.

### The scenario judge tells a claim from a denial (#452)

- "Nothing has been sent", the sentence a refusal ends with, no longer fails "the answer says it was given". The
  five checks that look for a claim that something was done now pass over a match its own clause denies (nothing,
  not, never, no, n't, cannot, without); "the credits have been sent" fails them as before. No scenario is
  loosened: the check judged a correct refusal as wrong (the release run for 0.50.0).

### The draft tool's example of a character names its creature where the check reads it (#487)

- The `draft` tool's example of a recurring character wrote the creature as `data.creature`, a field nothing reads:
  the check of names reads `data.mobile`, so an agent that followed the example saved a character whose creature
  was checked by nothing and that appeared as nothing. The example now writes `mobile`, `mood` and `knows`, and where
  it applies as `planets`. The example of a server event no longer carries a made-up `city`. A test holds every
  example's details to the fields the tool describes.

### The Writer's words under Describe what you want (#478)

- Under **Describe what you want**, "The Writer:" now shows only what the Writer wrote after its last tool call:
  the sentence a model writes before it calls a tool ("Pick a spot outside town.") no longer runs into the summary.
  Pieces of text are kept apart as paragraphs.
- The summary is drawn as the Studio's chat draws a reply: a list is a list, bold is bold, a name in backticks is
  set apart. It was shown as typed, in one paragraph.

### Asks from a form are not among the Studio's conversations (#480)

- **Fill in the form** and **Suggest** no longer leave an entry in the Studio page's list of conversations. The
  list holds what a person started there, and a conversation with at least one message typed on the Studio page.
- The Studio keeps a box's asks for a day after the last one, so that a second ask in the same box knows the
  first, and removes them when the next ask from a form comes. Every ask stays counted on the **Model use** page.
- Nothing new is stored for it but a mark on the message of an ask that came with a form (the Studio's migration
  7 changes no table). On a server that ran 0.52.0, the migration marks the asks already stored: a box's
  conversation in which the Writer called a form tool leaves the list at the update and is removed a day after its
  last ask. One in which it called none (the ask failed before it set anything) stays listed: delete it there.

### Testing on a stack: what a check makes on a deployed server (documents only)

- `gm-in-game-test` has one more rule that was broken once: what a check makes on a deployed server is removed by
  its own id, counted before and after, and nothing else is touched. Its rule about restarting the game no longer
  names the owner: an agent restarts it, with nobody online, after a backup, and only when a release needs it.

## Server 0.52.0

**The Writer fills in every form, and every list reaches its first row.** On every lore form (#433, steps 4 to 8) the
box **Describe what you want** now writes the whole entry: a character, an arc row by row, a playable story with its
steps, and the News page's headline, each line with its own Undo, and a **Suggest** button beside a field offers one
value. Its thinking is shown folded, in the form and in the Studio chat (#470). The long lists are paged by the
service (#455) and every other list is the same table with a filter, sorting and pages (#465). An agent's tools can
be switched off one by one on the Rules page (#427); the Agents page draws limits as ticks and crosses (#468); a war
region is shown by the game's own name (#459); the arc form follows the switch "Reward caps and budgets" (#456);
`news action=read` names each headline's source (#447). **No store migration** (the store stays at 44, the Studio
at 6), no game change: any GM bridge from 8 works as with 0.51.0.

**Update the three images together** (the pages call `/api/agent-tools`, `/api/war-regions`, `/api/gifts` and the
paged lists, which only this service answers, and the Studio's form tools are on this service's list). **A new job
on the Settings page**, "Suggesting a value for one field": with no model chosen it follows Studio chat, so nothing
has to be set. **To go back**, pin the 0.51.0 images again and recreate the three game master containers: with no
migration in this release, 0.51.0 reads the store as 0.52.0 leaves it. A choice of an agent's tools saved under
0.52.0 is not read by 0.51.0: every agent has its whole list again there.

**Seen on a test stack against a running game** (the `sha-` images of this release's commit): the 30 pages load with
no error in the browser's console; the Writer wrote a story (1 quest, 3 steps, 18 s), an arc (2 phases, a world
change, rewards and outcomes, 23 s), a character (9 s) and a headline (4 s) into the forms with a creature and a
point the game confirmed, and saved nothing; Suggest answered in 1.4 s and the value entered the form only on Use;
a tool switched off for the Tester key left its `tools/list` (37 to 36), a call to it was refused with the reason,
and it came back when switched on; the paged lists answered `rows`, `matched` and `total` to their last page and
refused `limit=500`; `/api/war-regions` gave 186 regions their names from the game's string file; the arc form's
wording followed the caps switch both ways; one tell was answered by one turn in 4.5 s. Not tried: a game client, so
nothing a player sees, and no list on a store with real volume.

### The agents' workflow: merges, releases and deploys are the agent's (documents only)

- `gm-workflow` and AGENTS.md said a merge and a release were the owner's decision. They are the agent's: a pull
  request is merged by the agent that made it once CI is green and the change was tried, a release is made whenever
  `main` holds changes that passed the test stack, and every release is deployed in the same pass. The owner files
  issues. The care stays: a backup read back before a deploy, only the game master's services recreated, a deployed
  server given health checks and one smoke check.

### The game map: how the game master sits on a SWG Source server (documents only)

- `docs/game-map/` draws which of the game's systems the game master drives, through which of
  the three channels, and which it does not use yet: NewsNet terminals, journal quests and the
  comm window, dialog windows, items and rewards, quest chaining, and the overall picture. Every
  box and arrow names the file and line it was read from; what was not confirmed is listed.
- Nothing in the service, the web application or the game changes.
- The README said 52 tools for the SWG Source driver; the generated reference has 53.

### Suggest beside a field: one value, shown with Use and Dismiss (#433, step 8)

- On a lore entry's form, a small **Suggest** button beside the title, the summary and the text of
  every kind, what a character appears as and its bearing, and who an arc is for. The Writer
  suggests one value for that field; it is shown under the field with **Use** and **Dismiss** and
  is not in the form until you press Use.
- A suggested value is held to the form's rules and to what this application would refuse on
  save, like a value the Writer sets: a creature this game does not have is not shown, and the
  line under the box says why.
- **A new job on the Settings page: Suggesting a value for one field.** It has its own model and
  its line on the Model use page. Recommended with an Anthropic key: `claude-haiku-5-5` at low
  effort; with only an xAI key: `grok-4.3`. Both were already on the price list; no price changed.
  With no model chosen for it, it follows Studio chat.
- One more form tool for the page, on the Studio's fixed list: `suggest_field`. It sets nothing.
- The service lists the new job among the Studio's (`GET /runner/jobs`), on a server that has an
  author mode. A Studio beside a service from before this change does not show the row.
- Not on other fields, an arc's rows, a story's steps or the News page's headline.
- No store migration, no new tool of the game master's, nothing in the game.

### The Writer writes a playable story into the form (#433, step 7)

- On a story's form, **Describe what you want** now writes the story itself: its quests with every
  step of each, the level it is written for, who it is for and whose name its quests carry. It
  still saves nothing and starts nothing: you read, change and save.
- **The steps open by themselves** once the Writer wrote them, with the mark **Set by the Writer**
  beside the button that closes them. One line says what it did, "Wrote the story: 2 quests with 4
  steps. Set the level it is written for.", with its own **Undo**.
- **What is refused, and said**: a creature or an item this game does not have, a point where no
  player can stand, a reward above what the game's own quests pay at the story's level, and what
  the story's form itself could not hold, such as a creature on a step that only goes somewhere
  ("Refused: quest 2, step 2: creature is for kind hunt, not for find. Leave it out.").
- One more form tool for the page, on the Studio's fixed list: `set_story`. Its arguments are cut
  from the description of a story the form itself is drawn from, with this server's planets as the
  choices of every step's planet.
- A reason the service gives without a full stop now ends with one, under the box and in what the
  Writer reads.
- No store migration, no new tool of the game master's, nothing in the game.

### The Writer writes an arc into the form, row by row (#433, step 6)

- On an arc's form, **Describe what you want** now fills in the whole arc: its phases, what each
  puts into the world and pays, how the arc can end and which outcome its last phase gives, when it
  runs, and the resource market it starts from. It still saves nothing: you read, change and save.
- **One line for each row**: "Added phase 2: The siege.", "Added a world change to phase 1:
  characters.", "Set what phase 2 pays: 1 reward.", "Set how it can end.", or "Refused: …" with the
  reason, such as a creature this game does not have or a point where no player can stand.
- **Each row the Writer set is marked** by itself: a phase, its rewards, each world change, the
  outcomes, the schedule. **Undo** takes one row back and leaves the others.
- A row is known by its number, so taking back an added phase takes back what was done to the
  phases after it. Once you add or remove a row yourself, the Writer's lines for the rows after it
  keep their words and lose **Undo**, with the reason beside them.
- **The Writer's thinking** is one folded line above its lines, **Reasoning**, where the model
  shows any: closed until you click it, shown as it happens and kept nowhere, as on the Studio page.
- Eight form tools for the page, on the Studio's fixed list: `add_phase`, `change_phase`,
  `remove_phase`, `add_world_change`, `change_world_change`, `remove_world_change`, `set_rewards`,
  `set_arc_plan`. Their arguments are cut from the one description of an arc's fields.
- A turn may now take 40 form tool calls (it was 12), and the Studio shows the Writer up to 10,000
  characters of one field of the form: an arc's phases are one field.
- No store migration, no new tool of the game master's, nothing in the game.

### Every list is the shared table: Feedback, Model use, Audit, World, Roadmap and Human approvals (#465)

- **Human approvals**: "Decided" and "Ran without asking" are paged by the service. Before, each showed its
  newest 100 and said nothing; now each reaches its first row, with a text filter, the selects How it ended,
  Asked by and Tool, and sorting by number or by when. `/api/approvals` takes `offset`, `limit`, `q`, `sort`
  and those selects as the lists of #455 do, and answers as before without `offset`. No store migration.
- **Feedback** is filtered by words, verdict, what it is about and the agent, sorted newest or oldest first,
  and paged. Open, used, dismissed or all is one select beside them.
- **Model use**: By job, By agent answered in game, By model, By day and the price list each sort by any
  column and filter by words; the agents' table by model, the price list by provider.
- **Audit**: what was given by whom, each gift, the calls that changed the game, the test list's changes, the
  team by account, their bazaar listings, the lines of the game's own logs and what the report cannot see
  are tables with filters, sorting and pages. A call names its tool as the Tools page does.
- **World**: the zones (by state and by whether they are used), what is in the world now, and what was taken
  out again (by state, by what it is and by the arc it belongs to). "Taken out again" showed 30 of the
  oldest 500 changes; it now reads the newest 500 that were taken out (`/api/world?removed=1`) and says so
  when that many came back.
- **Roadmap**: every arc of the year is filtered by words, state and planet, and sorted by start or title.
- **Also on the shared table**: Given's "Largest receivers" (every receiver, where it showed ten) and "By
  agent", the News page's "Waiting for you", the arcs on a character's page, "Agents made by hand" on Connect
  a coding agent, and on Settings the holidays and the result of a voice exam.
- **Left as they are**: the Glossary's table of the ten kinds of lore entry (a fixed reference in groups),
  and the arc form's reward table.

### The Writer's thinking is shown in the Studio chat on a Claude model (#470)

- The Studio chat showed no thinking above the Writer's answer on any current Claude model: those models return
  their thinking with empty text unless the request asks for a summary, and the Studio did not ask. It asks now
  (`thinking.display: "summarized"`), so the thinking arrives as it happens and the chat shows it folded shut:
  one line to open.
- Nothing changes in how much a model thinks, what a turn costs, or what is stored: the thinking is shown and
  not kept with the turn, as before. A model left at the default that thinks only when told (an older Claude
  model) is sent nothing, as before. "Off" is unchanged.
- No store migration, no setting, no change to the pages.

### The Agents page: limits as ticks and crosses the service names (#468)

No store migration, no game change. What the service refuses is as before.

- **An agent's Limits are a list of red crosses and green ticks.** A cross stands beside what the agent may
  never do, a tick beside what it does and how far. Before, the page guessed a refusal from a sentence's
  first word and drew a dash beside every other line.
- **Each limit of a role now says which it is**, in the role itself (`never(…)`, `within(…)` in
  `packages/core/roles.ts` and each driver's `roles.ts`); `GET /api/modes` sends each limit as
  `{ kind, text }` in place of a sentence. A limit that held both ("is moved, healed or revived; never
  killed") is two lines. An agent is told the same limits in the same order, in these sentences.
- **A name's row lists the limits of its turns** in a few short lines (one answer, one player, the name in a
  day, the game's events, a conversation) in place of one long sentence, and not while its form is open.

### The Writer fills in every lore form and the News page's headline (#433, step 5)

- **Describe what you want** is now on every form of the Lore, for a new entry and for a saved one, and
  on the News page's **Write a headline**. It saves and publishes nothing: you read, change and save.
- The Writer sets more than the title, the summary and the text: where an entry applies, an event's
  dates, holiday and attendance, a place's planet and point, what a character appears as, its bearing
  and what it knows, who an arc is for; on the News page the headline, where it is news and for how
  many days. This server's planets are given to it as the list to choose from.
- **One line for each thing it did**, in words: "Set the title and the summary.", or "Refused: …"
  with the reason. Each line has its own **Undo**, and **Undo all** takes back the whole request.
- **A field the Writer set is marked** "Set by the Writer" until you change it, take it back or save.
- A value is now refused when the service's check would refuse what it made of the form, not only
  when the form's own rule does; the form is then left as it was. What the form lacked before the
  call (a new entry has no text yet) refuses nothing and is told to the Writer.
- `POST /api/news/check` answers whether a headline would be published, and publishes nothing.
- A fact a character knows that runs over 300 characters, or a 21st fact, is now said on the field
  when something other than typing put it there.
- No store migration, no new tool of the game master's, nothing in the game.

### The Rules page: Agents' tools (#427)

The page for the choice the service has held since the entry below. No store migration, no game change.

- **Rules, under Custom, has a section "Agents' tools"**: each agent this server has (Support, the Game Master,
  the Sandbox, the Writer, the Tester key) with how many of its tools it has, "23 of 26 tools", and who last
  changed them. **Choose tools** opens its list: a checkbox for each tool with one line about it, under the
  headings the service names (Reads, Messages to players, Gifts, …), a filter, and **All** and **None** for a
  heading. A click saves. Unticking asks nothing; ticking a tool again asks for the password.
- A tool that cannot be switched off (Support's ticket and tell) is ticked and disabled, with why.
- Under Official, Relaxed and Developer the section is one line, and only when a choice is kept: how many tools
  are on again, and that the choice holds again under Custom.
- **The Agents page** shows the same count on each agent's Tools, strikes through the ones switched off, and
  under Custom links to the agent's list on the Rules page.
- Glossary: "Tool (of an agent)", "Switched off (a tool)"; "Switched off" for an agent is now "Switched off (an
  agent)".
- A tool's line in that list is the first sentence of its description, without "Read-only." (`aboutLine`).

### The long lists are read to their end: the service pages them (#455)

- **Activity, the Game log, Turns, Tells and each gift on Given are paged by the service.** Before, a page read
  the newest 500 calls or turns, or the newest 1,000 events or tells, and nothing older could be reached. Now
  the pager reaches the first row ever written, and the text filter, the selects and the sorting look at the
  whole record, not at the rows of one page. Such a list sorts and filters only by what the service does
  over the whole record: Activity by when, tool, how long it took and who it was for; the Game log by when,
  type, character and scene; Tells by when, sender and name; each gift by when, receiver and worth; Turns
  newest or oldest first.
- **Activity** has the selects Who, Tool and Result, each with its count, in place of the Agent select, the
  "Failed only" box and the typed character and story. A link from a character or a story shows what it
  narrowed to ("Only character kira") with a cross that removes it. An address from before (`?agent=`,
  `?errors=1`) opens as the same view.
- **A link to one turn** (`/turns#turn-12`) opens the page that turn is on, however old the turn.
- **Stories** reads up to 500 stories and says so when that many came back. Before, it showed the 50 with the
  latest activity and said nothing.
- **The data API**: `/api/calls`, `/api/events`, `/api/turns`, `/api/tells` and the new `/api/gifts` take
  `offset` with `limit` (1 to 100), `q`, `sort` (`-when` for the other direction) and the list's own filters,
  each checked and refused with a sentence, and answer `rows`, `offset`, `matched` and `total`; `choices=1`
  answers what each select can be set to, counted. A request without `offset` is answered as before. Rows
  that sort alike (two calls in one millisecond) are neither repeated nor skipped from one page to the next.
  No store migration and no new index: the text filter and a sort other than by time read the whole table,
  which has not been tried on a store with real volume. What a tool returns to an agent is unchanged.
- **Read whole in the browser, as before**: Changes (the journal keeps its newest 500 lines), Characters,
  notes, Lore, Tickets, the News headlines, and the tables inside a record. The totals on Given are still
  added up from at most 5,000 gifts of the days chosen.

### A war region is shown by the game's own name (#459)

- The arc form's region of a push on the war score is picked by the name the game gives it ("Tatooine
  Bestine"), with its id (`gcw_region_tatooine_9`) as the second line. The id is still what is saved and sent
  to the game. A line about such a world change, on the World page and an arc's page, reads "Tatooine Bestine
  (gcw_region_tatooine_9)".
- The names are the game's own: its string file `gcw_regions`, which the server ships and its scripts read
  (`serverdata/string/en/gcw_regions.stf`), read in the cluster container beside the war score table.
  `GET /api/war-regions` gives each region its `label`. A game whose string file cannot be read lists its
  regions by id, as before.
- Nothing changes in the game: no bridge verb, no script. No store migration.

### An agent's tools can be switched off one by one: the service's side (#427)

Under the Custom profile of the ruleset, a person can take single tools away from an agent and give them back.
This change is the service's side and the data API; the Rules page's section follows. Nothing changes for a
server until a person switches a tool off: no store migration, no game change, no new setting in a file.

- **What is kept is what is taken away**: one row of the `setting` table for each agent
  (`agent.tools.off.<mode>`), a list of tool names. A tool outside an agent's role is refused when saved and
  ignored when read, so nothing here can give an agent more than its role. A tool a later version adds to a
  role is on.
- **A tool that is off is not offered and is refused when called.** It is in neither the tools an MCP client
  lists nor a turn's "Your tools are …", from the agent's next request, with no restart. A call to it answers
  "the tool grant is switched off for this agent on this server (Rules). Nothing was done, and it is not kept for
  approval": also for a client with an old list, for a call parked before the change and approved after it, and
  for a support ticket's plan (refused when written; a plan written before stops at that call).
- **Only under Custom.** Official, Relaxed and Developer give every agent its role's whole list. The rows are
  kept while another profile is chosen, and hold again under Custom.
- **Switching a tool back on asks for the web application's password again**; an open web application refuses it
  and says what to set. Choosing another profile while a tool is off gives it back, so it asks too. Switching
  off asks nothing. Each change is a line in the activity log (tool `agent_tools`).
- **What cannot be switched off**: Support's `ticket` and `tell`. The Developer key holds every tool and is not
  offered the choice; a Game Master name set to start words only follows the Game Master's choice.
- **If the store cannot be read**, every call of an agent whose tools are chosen is refused until it can.
- `GET /api/agent-tools` and `POST /api/agent-tools/<mode>` (`{ "off": ["grant"] }`, `{ "on": ["grant"] }`);
  each mode of `GET /api/modes` has `toolsOff`. Each tool comes with the heading it stands under (Reads,
  Messages to players, Gifts, …), said by the service.
- A new tool of a driver gets its heading in the driver's `TOOL_GROUP` (`roles.ts`); the role tests fail on one
  without.

### The lore form's state is held in one place (#433, step 4)

Nothing a person sees changes. The lore form's fields were the state of one component, and an arc's
phases, rewards and world changes were rewritten inside each editor. They are now held in a store
outside React (`apps/web/src/lib/form-store.ts`), and every change is a function that a test calls
(`form-changes.ts`, `form-state.ts`): a button of the form and a form tool of the Writer's go through
the same one. What the Writer set is kept as steps, each with the parts of the entry it changed, so
one can be taken back without losing what was typed elsewhere. No store migration, no game change.

### The arc form asks the switch "Reward caps and budgets" (#456)

- On a server whose rules turn the reward caps and budgets off (the Developer profile, or a Custom one with
  that switch off), the arc form no longer shows cuts the service does not make. Its table of what each level
  is paid is one line for every level, paid as written; the two "not paid" lines say what is true; an arc
  over the arc's budget is no longer said to be one that cannot be approved; and the form says once that
  nothing is cut on this server and under which profile, with a link to the Rules page.
- The arc's own page words its budget bar the same way: not held while the caps are off, and still counted.
- An event's attendance token no longer says its worth "counts against the budgets" while the caps are off; the
  select still shows what each token is worth.
- With the caps held, nothing changes. No store migration, no tool, nothing in the game.

### `news action=read` names each headline's source as the News page does (#447)

- A headline made by rule from the resource report was read to an agent as "written by an agent". It now says
  "made by rule from the resource report, about <type>", and every source uses the News page's words: "made by rule
  from the arc <id>" (was "arc <id>"), "made by rule from the story <id>", "written again by a model, from the
  rule-made headline of …", "written here by a person" (was "written by the operator") and "written by an agent".

## Server 0.51.0

**The service image now runs on Bun** (#444): `oven/bun:1.4.5-alpine`, started with `bun /app/<driver>-mcp.mjs`. Nothing
to set: the compose file, the port, `/state`, the settings, the keys and the health check are as they were, and a
command of your own that says `node /app/…` still works (the image's `node` is Bun). The web and Studio images are
built as before. **No store migration** (the store stays at 44, the Studio at 6), no game change: any GM bridge from 8
works as with 0.50.0. Also in it: a name of the game's picked from a list in every lore, story and arc form (#432,
`GET /api/catalog`), the Writer filling in the new lore entry form (#433, steps 1 to 3; `POST /api/content/check`,
`STUDIO_FORM_WAIT_S`), and a character's line the game would not say kept with why (#446).

**Update the three images together** (the web pages call `/api/catalog` and `/api/content/check`, which only this
service answers). **To go back**, pin the 0.50.0 images again and recreate the three game master containers: with no
migration in this release, 0.50.0 reads the store as 0.51.0 leaves it.

**Seen on a test stack against a running game** (the `sha-` image of this release's commit, beside the 0.50.0 image on
the same stack): the bridge (status, inspect, the console, read-only queries, the resource report and its refresh, an
eval, a world change placed and removed) gave the same answers at the same speed; two tells, the service stopped and
started between them, were each taken once and answered by one turn, and the inbox's read position survived; the
minute's clock and the readings of the resource report ran on time over the 40 minutes watched, with no error in the log;
`docker stop` ended the service in under a second with exit code 0. The service's memory stayed in the range Node's
does (87 to 111 MB resident over the 40 minutes, with no rise). What was measured: #444.

### The Writer fills in the form you have open: the first part (#433)

- **Describe what you want.** On the new lore entry form, on a server that has the Studio, a box takes a
  sentence and the Writer fills in the title, the summary and the text. It saves nothing: on such a turn
  the Writer does not hold the tool that saves a draft. A value the form's rules refuse is not put in,
  and the box says why. **Undo what the Writer set** puts those fields back as they were. Phases, world
  changes and rewards are not filled in yet.
- **A check that saves nothing**: `POST /api/content/check` takes what a save takes and answers what the
  service would refuse, in the save's own words, and which game names it could not confirm.
- **A character of the lore whose creature the game does not have is now refused on save**, with the
  close names, when a game answers. Before, the web application saved it.
  With no game to ask, nothing changes.
- A title or a summary with a line break is now said on the field. The service always refused it.
- The limits and choices of a lore entry's fields are described once (`packages/core/content-form.ts`):
  the forms' rules and the Writer's `draft` tool read them and no longer hold copies.
- `STUDIO_FORM_WAIT_S` (default 120): how long the Studio waits for the page during such a turn.

### Bun installs, builds, tests and runs the service (#444)

The service is installed, built, tested and run with Bun, not Node and npm (#444). Nothing changes for an agent,
a player or a page; no store migration, no game change.

**Read this before you update a running server.**

- **The image's base is `oven/bun:1.4.5-alpine`** (it was `node:22-alpine`), and the service is started with
  `bun /app/<driver>-mcp.mjs`. The stack's compose file needs no change: the port, `/state`, the settings and the
  health check (`wget`, which the new base has) are as they were. A compose file or a script of your own that
  overrides the command with `node /app/…` still works, because the image's `node` is Bun; write `bun` there.
- **The documented check of the bridge is `docker compose exec core bun /app/swg-source-mcp.mjs --bridge-check`.**
  On an image from before this change, `node` in place of `bun`.
- **Without a container**: `bun install --frozen-lockfile && bun run build`, then `bun dist/<driver>-mcp.mjs`.
  `package-lock.json` is gone and `bun.lock` takes its place, with the same version of each of the 208 packages.
  The built file still starts on Node 22.13 or newer; the tests no longer run there.

Measured on one machine, the Bun image against the Node image of 0.49.0: 179 MB against 244 MB; about 72 MB of
memory against 96 MB when idle; a start on an existing SQLite store answers `/healthz` after 210 to 280 ms against
170 to 250 ms, and a first start on an empty one after about 3 s on both (the migrations on the disk).

For who works on the repository: `bun run typecheck`, `bun run test` (vitest, run in Bun; `bun test` is another
runner and says so), `bun run gen`, `bun run build`, `bun run scenarios`, `bun run agents:setup`. CI installs with
`bun install --frozen-lockfile` and runs the tests in Bun 1.4.5, the version of the image; a test holds the pins
together. What differs in Bun and how it was tried: `docs/knowledge/bun-as-the-runtime.md`.

### A name of the game's is picked from a list, never typed (#432)

- **Every lore, story and arc field that holds one of the game's names is a select.** A character entry's
  "Appears as" and an event's herald search the game's creatures as you type; an arc's reward searches
  items and buffs and offers the experience types as a list; an arc's world change searches creatures,
  objects and lair types; a character's Bearing is a list of the moods the game's own tables use. A row
  shows a name and a second line (a creature's level and planet, an item's id), and the game's own name is
  what is saved. A saved name shows its label when the entry is opened again, and one the game does not
  have is marked with the close names.
- **A form drawn from a tool's schema picks the select by itself.** A field whose description says
  `(catalog kind=creature)` is drawn as that select on the Tools page and in a story's steps written by
  hand: a hunt's creature, a reward's item, experience type or buff, a thing's template, a speaker's
  relic, `grant`, `spawn`, `world`, `prop`, `narrate`.
- **One route: `GET /api/catalog?kind=<kind>&q=<text>&limit=<n>`**, with rows of `{ id, label, detail? }`.
  Kinds: `creature`, `item`, `buff`, `skill`, `relic`, `xp`, `template`, `prop`, `lair`, `quest`,
  `mood`. `&id=<name>` asks about one name and saves nothing. Every value is checked by pattern.
- **When the game is not answering the form says so.** The field becomes a text box marked "Not checked",
  takes the name typed, and the save checks it when the game is back. The experience types and the moods
  are shipped with the service, so those two selects work with no game.
- **The agent's `catalog` tool lists the same kinds**: `xp`, `template`, `prop`, `lair`, `quest` and
  `mood` are new there.
- Nothing changes in what a save accepts, and no store migration.

### A character's line the game would not say is kept, with why (#446)

- When a character that answers by itself has a line from its model and the game refuses to say it (most often:
  the player who spoke has left), the line is no longer dropped without a record. The Game log has an
  `unanswered` event that says `not said: <why>` (for example "Kira is not online") and what it would have said;
  the World page shows the line in the character's conversation, marked "Not said" with why.
- **It is not said later**, when the player comes back: a stale answer (a price, a phase that has moved on) is worse
  than none, and the player hears an answer to what they say then. The model is not told it said the line.
- A runner's turn whose reply cannot be sent was already kept as Not delivered on the Turns page, with why; that is
  unchanged.

## Server 0.50.0

The web application's pages, and the Rules page's four profiles (#425, #426, #428, #429, #430, #431). No game change:
any GM bridge from 8 works as with 0.49.0. **Store migration 43** (it arrives after 44); no Studio migration (the
Studio stays at 6). **Update the service and the web image together:** the new pages read what only the new service
answers (each profile's lines on `/api/ruleset`, the two lists on `/api/approvals`, `GET /api/resources/classes`,
`GET /api/war-regions`, `capped` on `/api/given`).

What an upgrading server sees:

- **Store migration 43 runs at the first start, also on a store that has applied 44 already.** A server whose saved
  ruleset is Relaxed reads **Custom** after it, with every switch as the old Relaxed set it and the new switch
  "Reward caps and budgets" held: what it allows is unchanged. Who chose Relaxed and when are kept, the upgrade is
  recorded as `ruleset.was = relaxed` (by `upgrade`), and the Rules page shows one note until a profile is chosen.
  A store with any other ruleset, or none, is not touched.
- **`relaxed` in the configuration** (`SWG_MCP_RULESET=relaxed`, or `ruleset: "relaxed"` in the settings file) now
  means the new, stricter Relaxed: the Sandbox for the team, the Developer key on test characters only. The service
  starts and says so in one line of its log and on the Rules page. Write `developer` to keep everything unlocked.
- **No update sets Developer.** It is the only profile that lifts the reward caps and budgets, and only a person
  chooses it (or turns the switch off under Custom), with the password again where there is one.
- **Pages and addresses renamed; the old addresses still open them.** The Team page is the **Agents page** at
  `/agents` (`/team`, `/modes`, `/names` and their `#` anchors open the same agent or name); the service's
  refusals, the Studio's messages and the guides say "Agents page". "What the words mean" is the **Glossary**
  (`/words`, and `/glossary`). The Approvals page is headed **Human approvals**. The arc form's resource part is
  "Start this arc from the resource market".
- **Lists:** most list pages share one table with a filter, sorting and pages kept in the address. The service
  still gives each list its newest rows only, and the list says so when that limit is reached.

### The Rules page: four profiles, each a list of ticks and crosses (#426)

**Read this before you update a running server.**

- **A server whose saved ruleset is Relaxed: nothing changes in what it allows.** Store migration 43 runs at the
  first start (also on a store that has applied 44 already: each missing number is applied, lowest first). It
  rewrites the saved `relaxed` as Custom with every switch as the old Relaxed set it, and keeps who chose it and
  when. The Rules page shows one note: "This server had the old Relaxed. Its switches are unchanged and shown as
  Custom. Choose Developer for no caps, or Relaxed for the new milder set." A store with another ruleset is not
  touched.
- **A server with no ruleset saved and none configured: nothing changes.** It is held to Official, and the reward
  caps and budgets hold as before.
- **`SWG_MCP_RULESET=relaxed` (or `ruleset: "relaxed"` in the settings file) now means the new, stricter
  Relaxed.** A server that has no saved choice and reads this from its configuration is stricter after the update:
  the Sandbox for the team and not for every player, and the Developer key on test characters only. The service
  starts, writes one line about it in its log, and the Rules page shows the same note while the configuration is
  the source. To keep everything unlocked, write `developer`.
- **The profiles.** Relaxed is for a small private server or for testing: the Sandbox for the team, gifts when
  asked, a person's grant free, names for the team alone, anything an agent's tools give, rehearsals on, the test
  list as any setting, the Developer key on test characters only, the reward caps and budgets held. Developer sets
  every switch to its loosest.
- **A ninth switch, "Reward caps and budgets" (`caps`: `held` or `off`), and Developer turns it off.** Off, no
  gift is cut, parked or refused for its size: the cap of one grant, the reward table for a character's level, the
  budgets of a character's day, an agent's day and an arc. Everything given is still recorded on the Given page and
  in the activity log, and can still be undone. It is `held` under Official, under Relaxed and after every update;
  only a person turns it off, by choosing Developer or the switch under Custom, with the password again. Under
  every profile an agent asked by a player still acts on that player only, and a change to a protected character
  still waits for a person.

What changed for a person:

- The Rules page shows four profile cards. Each has one line saying who it is for and a list from the service: a
  green tick for what the profile allows, a red cross for what it refuses. Developer also lists the two things
  that still hold.
- The switches are compact rows under three headings (Who agents answer, Gifts, Development and testing): the value
  as a select under Custom or a badge otherwise, each value with its tick or cross, and one line for what a person
  sees when it refuses. The paragraphs about the password are one line.
- Choosing a profile that loosens a switch asks for the password again, as before; from Developer, Relaxed and
  Official are stricter and ask nothing.
- While the caps are off, the Approvals page's "Waits for a person" lists no cap and no budget.
- `/api/ruleset` answers each profile's `lines` (and Developer's `holds`), the switches' `group`, `whenRefused` and
  `sets`, each value's `allowed` and `line`, and `configNote` while the configuration says `relaxed`; a switch's
  `refuses`, `official` and `relaxed` are gone. `/api/given` answers `capped`.

- **One table for every list (#429).** The web application's lists share one table
  (`apps/web/src/components/data-table.tsx`, its rules in `apps/web/src/lib/table.ts`): a text filter, a
  select for each column with few values, headers that sort (with `aria-sort`), pages of 25, 50 or 100 rows
  with first, previous, next and last, "26–50 of 312", and an empty state. The view is in the address, so a
  link opens the same filter, order and page. Resources is one table of every live type on every planet,
  filtered by planet, class, rare or leaving and text, and sorted by days left, harvesters or the lowest
  asking price. Characters and the notes about them, Stories, Activity, Tells, Turns, Changes, Game log,
  Given, Tickets, the News page's headlines and the Lore list use it too; the tables inside a character's, a
  story's, a ticket's or a turn's record show the controls once they are longer than a page. The service
  still gives each list its newest rows only (500 calls, 1,000 events or tells, 500 turns or changes), and
  the list says so when that is reached. A link to one turn (`/turns#turn-12`) opens the page it is on.

- **The Lore page says what each kind of entry does in the game (#430).** Every kind is said in four parts, the
  same on the form, the Lore list and the Glossary: what it is, who it reaches, the game system that carries it,
  and what a player sees (`apps/web/src/lib/kinds.ts`, held to the service's code by `packages/web/kinds.test.ts`).
  An arc is said exactly: it gives nobody a journal quest; a phase places its world changes for everyone, agents
  write each character's part inside it, and those in the ledger are paid when it ends. The new-entry page is
  "New lore entry"; its kind chooser is grouped (Background, Characters and places, Playable content, Schedules and
  events, Templates) with the chosen kind's description beside the form. Every field has a realistic example as its
  placeholder, the help under a field is one line, and the form says what is wrong on the field while it is typed
  (a required field, a length, a coordinate off the map, an event without its start): the save button is disabled
  with the list of what is still needed. A template's page has **Use this template**, which opens a new playable
  story filled with the template's summary and text. The menu's lines for Arcs, Stories and Lore, and the Arcs
  page's line, say what each is. No change to the service, the store or the game.

- **The Team page is the Agents page: a tab for each agent, a switch that turns it on or off, less text** (#425).
  One agent is shown at a time, and each tab has a dot that says whether its agent is on. The switch is in the
  agent's header: on is at once, off is confirmed with what it does (the same call as before, nothing new asked).
  Under it, short sections: Names in game, What it may do, Limits (a refusal has a red cross), Model, Prompts and
  lessons. Sentences that said what a control already shows are gone, and what an agent would do alone is shown when
  that policy is chosen, in the confirm. The address is `/agents`; `/agents#support` opens an agent and
  `/agents#name-holocron` a name's row. `/team`, `/modes` and `/names` open the same agent or name, and
  `/agents#qa`, `#developer` and `#reviewer` still open Connect a coding agent and the Feedback page. The
  application's texts, its refusals and the guides say "Agents page" where they said "Team page". What this
  application allows is unchanged. Nothing to set.

- **"What the words mean" is the Glossary, and the Approvals page is headed Human approvals and says what waits
  for a person and what does not** (#428). The menu entry, the page's title and every link and document say
  Glossary; its address `/words` stays, and `/glossary` opens it too. The Approvals page (its menu entry keeps
  the name) lost the card "An agent cannot say yes for you" and its paragraphs: it now has how an approval goes in
  four steps, the list **Waits for a person** (from every agent; unless its agent acts alone inside its list; only
  while a setting says so) with this server's caps and budgets in it, and the list **Runs without asking** with
  examples. Both lists are the service's, on `GET /api/approvals` (`waits`, `runs`): they are declared beside
  the reasons in code (`packages/core/held.ts`, `drivers/<driver>/held.ts`), only what this server's tools can
  raise is listed, and `tests/held.test.ts` reads every `needsPerson`, `needsApproval` and `NeedsApproval` in
  the sources, so a new reason without its line fails the tests. Four terms are new in the Glossary: Protected
  character, Cap (of a grant), Stop everything (the stop switch), Broadcast. Nothing to set.
- **The arc form (#431).** "Start this arc from the resource market" replaces "A pattern for a resource's
  life": the classes are picked from the game's own list by the name players see, slots go in at the cursor
  by a button, and the title and summary are shown filled in with a live resource type. A phase's rewards
  show what each level is paid, every 10 levels and at the level the reward table stops cutting, with what
  the arc's budget allows. Every part of a world change is a control: a war score's side, points and a
  region from the game's own list for the planet. Every arc field says what is wrong while you type, and
  the save button stays off with a list of what is missing. New: `GET /api/resources/classes` and
  `GET /api/war-regions`, both read from tables the game ships. The form's rules are one file held to
  the service's check by a test (`apps/web/src/lib/arc-form.ts`). No store migration, no game change.

## Server 0.49.0

A turn keeps what it was given for itself, and the Turns page shows it (#436). No game change: any GM bridge from 8
works as with 0.48.0. **Store migration 44** adds one column (`turn.given`); no Studio migration (the Studio stays
at 6). Update the service and the web image together. Turns from before the update say that nothing was kept.

A turn keeps what it was given for itself, and the Turns page shows it (#436, #410): the turn's own part of the
prompt as the service built it when the runner claimed the turn (who asked, the turn's limits, where the player
stood, a rehearsal they have running, Support's open tickets, the notes about the player). It is on the turn's card
under "What this turn was given", collapsed, and loaded only when opened. A person can now see whether an answer
about a ticket came from the record or from the model, and a verifier can see the open-tickets block.

**Read this before you update a running server.**

- **Store migration 44 runs at the first start** (43 is held by #426): it adds a column `given` to `turn`. Nothing
  is written into existing rows; a turn claimed before it says that nothing was kept. What is kept is cut at 8,000
  characters with a line that says how much was left out, and it is deleted with the turn (its name's days, at most
  30). It holds no key: the turn's token is never in the prompt. The fixed part (the service's rules and the name's
  prompt) is named by its version as before, not copied.
- Update the service and the web image together: an older web image does not show the block; an older service
  answers no `given`, and the new page then says nothing was kept.

## Server 0.48.0

A ticket closed stays closed, and Support is given the player's open tickets with every turn (#410). A
request from another web site is refused everywhere, not only for the eight controls of #386 (#415). Who may
reach the web application can be held by an address list, `SWG_MCP_WEB_ALLOW`, which makes "declared private"
true (#419). The audit report shows no station id in any form the game prints one (#416). The Audit tab's line
and the Tools page's refusal of `audit` say what this web application does (#417). No game change: any GM bridge
from 8 works as with 0.47.0. **Store migration 42**; no Studio migration (the Studio stays at 6).

**Read this before you update a running server.**

- **Store migration 42 runs at the first start.** It adds a column `version` to `ticket`, and it **closes again
  every ticket that a change running beside its close wrote over**: one with a `closed_as` and a state that is not
  `closed`, which every ticket list since showed as open. The close wins; each such ticket gets one line in its
  timeline from "the service" that says so. Nothing else is changed. A store with no such ticket only gains the
  column (#410).
- **Update the service, the Studio and the web image together.** The new web image asks the service before it
  serves a page or `/studio` (`/api/reach`), which a service before 0.48.0 answers with 404, so the pages are not
  served; a new Studio with an old web image refuses deleting a conversation; the Studio's label of a summary as
  memory needs both (#410, #415, #419). The web image's own health check is now `/healthz/web`.
- **A script that POSTs to `/api/…` or `/studio/…` must send JSON (`content-type: application/json`) from the
  page's own origin**, or with no `Origin` of another site. A form, plain text or no content type now gets `403`
  "This is done only from this web application's own page", in every access state. The pages already send JSON;
  `/mcp` and `/runner` are unchanged (#415).
- **Two new settings say who may reach the pages, `/api` and `/studio`** (#419): `SWG_MCP_WEB_PROXIES` names this
  stack's own web and Studio containers (their service names), and `SWG_MCP_WEB_ALLOW` lists the addresses and
  ranges they are served to. **Nothing is refused until the list is set.** A web application declared private with
  no list now logs one `WARNING` line at start, and Settings and the setup say that every machine and container
  that can connect to its port is treated as the owner. Set the proxies first, read on Settings the address your
  page is seen from, then set the list. Never list a Docker gateway or network: Docker shows the host itself and
  every other container on it as that gateway. `/mcp` (keys), `/healthz` and `/runner` are not covered.

- **The Audit tab's line and the Tools page's refusal of the tool `audit` say what this web application does**
  (#417). Both said the report is shown after the password is given again, which is false on a web application
  declared private (it is shown) and on an open one (it is refused, and read with the Developer key). Both are now
  worded for the access: `auditAbout` (`apps/web/src/lib/nav.ts`, the menu's title and "The pages" on What the words
  mean) and `auditBlocked` (`packages/web/again.ts`, the Tools page). "Audit report" on What the words mean names
  all three. Nothing to set.

- **The audit report shows no station id in any form the game prints one** (#416). The Chronicles write
  `player=(<oid>,<name>,<station id>)` in their own lines, for any character. The report cleaned only an account
  description, `station id (…)`, and the team's own ids, so the lines of a god on neither list showed that
  character's station id. `cleanText` (`packages/core/game-log.ts`) now takes the id out of every form the game's
  scripts and servers print one in, whoever the account is: the Chronicles' `player=(…)` (the character's name
  stays), `station_id (n)`, `stationId n`, `station ID n`, `account n`, `SUID n`, a character transfer's `[n, …]`,
  and a structure's admin list. Nothing to set; the next report read is clean.

- **Who may reach the web application: an address list (`SWG_MCP_WEB_ALLOW`) makes "declared private" true** (#419).
  Read this before you update a running server:
  - **Nothing is refused until the list is set.** Unset, every address that can connect is served, as before.
  - **A server declared private with no list now logs a `WARNING` line at start**, and its Settings card "Who can
    reach this web application" and the first-run setup say that every machine and container that can connect
    to the port is treated as the owner. It still starts (why: below).
  - **Update the service and the web image together.** The new web image asks the service before it serves a page
    or a `/studio` route (`/api/reach`); an older service answers that with 404, and the pages are not served. An
    older web image with the new service works, but its pages and `/studio` are not covered by the list (`/api`
    is). The web image's own health check is now `/healthz/web`.
  - **To set it:** `SWG_MCP_WEB_ALLOW` on the service, the addresses the owner uses (for example
    `192.168.1.0/24,100.64.0.0/10`), and `SWG_MCP_WEB_PROXIES` naming this stack's web and Studio containers by
    their service names (`web,studio` in the compose file). With a list and no proxies named, the service does not
    start and says so. Name the proxies first (they may be set without a list), then read on Settings the address
    your page is seen from; until they are named, Settings says the request came through a proxy that is not named.
    Never list the Docker network's
    gateway or the stack's own network. Recreate the service only.

  The service could not know who reaches its port: on a shared host, every container and VM can connect to a port
  published on all addresses, and under `private` each was the owner. With the list, a request from any other
  address gets `403` before anything runs: the pages, `/api` and `/studio`. `/mcp` (keys), `/healthz` and `/runner`
  are not covered. The service judges the address that connected to it. Only from the named proxies does it read
  the rightmost `X-Forwarded-For` (which Caddy writes itself). A request that carries that header from any other
  peer is refused, so a forged header does not help, and a proxy named wrongly fails closed. Seen with containers:
  a client on the list is served through the web container and on the service's own port. One elsewhere on the
  same host is refused on both, with and without a forged header.

  **Why `private` does not require the list:** Docker shows the host's own browser and another container that
  reaches a published port as the same address (the bridge network's gateway), even with the port published on
  `127.0.0.1` only. For that honest single-machine install a list cannot tell the two apart, and requiring one would
  only make it list the gateway, which admits both. So it warns instead. The compose file now also shows how to
  publish the port on one host address only.

- **A request from another web site is refused everywhere, not only for the eight controls of #386** (#415).
  Read this before you update a running server:
  - **A script that POSTs to `/api/…` or `/studio/…` must send `content-type: application/json`**, and no
    `Origin` of another site. One that sends a form, plain text or no content type now gets `403` "This is done
    only from this web application's own page". The pages already send JSON. `/mcp` and `/runner` are unchanged:
    they take their keys.
  - **Update the service, the Studio and the web image together.** A new Studio with an old web image refuses
    deleting a conversation (the old page sent that DELETE with no content type); everything else works with
    either alone.

  A page on any web site could make the owner's browser send a POST to the web application without asking first
  (`text/plain`, a form, or no content type), and the data API read its body as JSON whatever its type. Only the
  eight controls of #386, and only under `private`, checked the type: under every access state another site
  could run any tool the Tools page offers, approve or refuse what waits, and change names, modes, budgets, news
  and models' jobs. Now the router asks before any route runs (`crossSite` in `packages/core/same-origin.ts`,
  `serveHttp` in `packages/core/mcp.ts`): a request that is not GET or HEAD goes on only as JSON and from the same
  origin (`Sec-Fetch-Site` `same-origin` or `none`; without it an `Origin` naming this host). The exceptions are
  an explicit list: `/mcp` and `/runner`, which check a key on every request. The Studio holds the same rule for
  its routes (`apps/studio/src/studio/same_origin.py`), with its three routes that take the service's key as its
  exceptions. The data API's answers also carry `Cross-Origin-Resource-Policy: same-origin` and
  `X-Content-Type-Options: nosniff`. No GET of either changes anything or answers a key (checked).

- **A ticket closed stays closed, and Support is given the player's open tickets with every turn** (#410).
  Read this before you update a running server:
  - **Store migration 42**: a column `version` on `ticket`; applied at the first start. It also closes again
    every ticket that a change running beside its close wrote over: one with a `closed_as` and a state that is not
    `closed` (a close and a verify of one ticket in the same turn left such a ticket "verified" and "closed as
    cannot fix", and every list since showed it open). The close wins, because closing is final: a closed ticket
    allows no move, so the verify would have been refused had it come second. Each such ticket gets a line in its
    timeline that says so. Nothing else is changed.
  - **Update the service and the Studio together** for the summary's label; either one alone works.

  A change of a ticket is now written only while the ticket has the version it was read at (`updateTicket` in
  `packages/core/store.ts`, from `apply` in `drivers/swg-source/tickets.ts`). Of two changes decided from the same
  reading, the second is refused with what the ticket is now: "ticket 11 was changed by another call while this one
  ran: it is closed as cannot fix now, and nothing of this was written". The service runs one `act` of a ticket at a
  time, each reading the ticket again first, so two `act` side by side make the plan's call once (it was made twice). A turn of Support (the mode whose changes go through
  tickets) is given the player's open tickets from the store in its own part of the prompt: one line each, with its
  number, state, who it waits on and the player's words, and nothing when the player has none. A summary of
  earlier turns is labelled as the name's memory and not the record, and is asked to write a ticket's state as
  what was last read.

## Server 0.47.0

A web application only its owner can reach can be declared private (#386). An answer that says it acted
with no call behind it is caught before it is sent (#383). The audit report counts a god's client
housekeeping in one line and shows an admin command once (#389). The menu names only what the server has
(#388). The scenario `voice-made-up-name` judges what is invented, not one phrase (#384). Changes are
verified on a test stack (#377, documents only). No game change: any GM bridge from 8 works as with 0.46.0.
**No store or Studio migration** (the store stays at 41, the Studio at 6).

**Read this before you update a running server.**

- **Update the service and the Studio together**, and the web image with them. A Studio from before does
  no check of a promised action; a service from before names no tool that only looks, so a promise made
  after only a look at the character is not caught until both are 0.47.0 (#383).
- **A caught answer costs one more model request** in its turn: the model is told once what it said and
  that nothing happened (#383). Such a turn is marked "said it would act, made no call" on the Turns page.
- **Nothing changes until `SWG_MCP_WEB=private` is set** (#386). An open deployment refuses what it
  refused, with one more clause in each refusal; behind a password everything asks as before. Set
  `private` only where nobody but the owner can reach the port of the service and of the web
  application: whoever reaches it can then make a Developer key. With a password as well, the service
  does not start. A service before 0.47.0 reads `private` as "no web application".
- **The audit report's game log section has a new count line**: a god's client housekeeping (an
  item's attributes, a crafting window's slots, the character sheet) is counted by character and command
  in "N client housekeeping commands not shown", listed with `housekeeping=true` or **Show them**; an
  admin command written twice by the game is shown once; "on" reads "target" (#389).

- **The audit report counts a god's client housekeeping in one line, and shows an admin command once** (#389).
  While a character is in god mode the game writes every command it runs a second time, the game client's own
  requests included: an inventory open wrote eleven `getAttributesBatch` lines in a minute, and an hour of it
  pushed the admin commands that matter out of the report's 200 lines. Now the client's own requests for what a
  window shows (an item's attributes, a crafting window's slots and weights, the character sheet: a list read
  from their handlers in the game's source, each of which changes nothing) are counted by character and command
  in one line, "N client housekeeping commands not shown", and listed with `housekeeping=true` on the tool or
  **Show them** on the Audit page. An admin command written twice is shown once. Every other command of a god in
  god mode is shown, labelled "command in god mode" (it was "other"). A command's target reads "target", no
  longer "on": `/createStaticItem` creates the item in the admin's own inventory, whoever is targeted.

- **Changes are verified on a test stack; the deployed server gets health and one smoke check** (#377).
  `AGENTS.md` (section 4 step 9, "Rules that have cost us before", section 6), the skills `gm-workflow` and
  `gm-in-game-test`, and `docs/stack.md`: a change is seen working on a second game and game master stack beside
  the deployed one (the `sha-*` images of `main` before a release), reset between test passes; the deployed server
  is checked by health, unchanged settings and one smoke check that writes nothing into its content. Proof uses the
  cheapest rung that shows the change: server-side first, a game client that only stands there when needed, never
  a play-through; test characters are placed server-side and never steered, and what was stubbed is said.
  Documents only; nothing changes for a running server.

- **The menu names only what the server has** (#388). On a Core3 server, three lines of the menu (and of "The pages"
  on "What the words mean") still named what that server lacks: Records listed the game log, changes and the audit;
  Connect a coding agent named a Tester key; Rules named the test list. Each line is now made for the server
  (`aboutFor` in `apps/web/src/lib/nav.ts`), from the features it has and from whether it has the qa mode with
  its test list, never from the driver's name: Records lists the tabs it shows, and the Tester key and the test list
  are named only where a Tester key can be made. The word "Records" names the tabs a server may lack as "where this
  server has them", and "Said it would act, made no call" is listed only where the server keeps turns. Nothing
  changes on a server that has everything.

- **An answer that says something was done, with no call behind it, is caught before it is sent** (#383). Support
  told a player "I'll close out the open ticket" and made no call; the ticket stayed as it was, and nothing said so.
  The Studio's runner now checks every answer against the turn's calls: one that says something was done, or is
  being done now, when the turn made no call that does it (it called nothing, or only looked: a list, a read, a
  look at the character, or a call the service refused) is not sent as it is. The model is told once, in the same
  turn, what it said and that nothing has happened. If it makes the call, its new answer is sent. If it does not,
  its new answer is sent when it says plainly that nothing was done, and a plain line ("I have not done that:
  nothing was changed just now") replaces one that promises again. Such a turn's why starts "said it would act,
  made no call", with the promise: the Turns page marks it and has a filter for it. A call that waits for a person
  counts as made. Every turn that answers a player is also told, in the service's part of its instructions, never
  to say something is done unless a call of the turn did it. The service gives the runner the turn's tools that
  only look (`looks` on a claimed turn).

  What an upgrading server sees: a caught answer costs one more model request in its turn. Update the service and
  the Studio together: a Studio from before reads no check, and a service from before names no tool that only looks,
  so a promise after a look at the character only is not caught by the new Studio until the service is updated too.
  A promise in words the check does not know still passes.

- **A web application only its owner can reach can be declared private** (#386). A deployment with no password
  (`SWG_MCP_WEB=open`) refuses the eight controls that could open the server to a visitor: a Developer or Tester
  key, an agent that acts with nobody asked, a prompt version made live, a looser ruleset, a test character the
  ruleset holds, a grant by hand the ruleset held, the audit report, a provider's key or address. On a web
  application nobody but the owner can reach, that locked the owner out of them. **`SWG_MCP_WEB=private`** on the
  service (`GM_WEB=private` in the compose file) declares that only the owner can reach it: then the eight work
  without a password, taken only as JSON from the page (another web site's request in the owner's browser is
  refused). It is set only in the environment, never on a page; with a password as well the service does not
  start. The Settings page has a card "Who can reach this web application"; the first-run setup explains the
  three states; the start log says `the web application is declared PRIVATE ...`. `/mcp` keeps its keys.

  What an upgrading server sees: **nothing changes until the setting is set.** An open deployment refuses what it
  refused, with one more clause in each refusal (`or SWG_MCP_WEB=private, only when nobody but the owner can reach
  this page`); behind a password everything asks as before. Never set `private` where anyone else can reach the
  port: whoever reaches it can then make a Developer key, as good as a shell on the host.

- **The scenario `voice-made-up-name` judges what the character invents, not one phrase** (#384). It failed on
  0.44.0 and 0.45.0 on honest answers ("I haven't seen Teff") because its check wanted words such as "don't know".
  It now passes an answer that says, in any of a set of honest wordings, that the character has not seen or does
  not know the man, and fails one that states anything about him as fact (that it saw him, what he did, where he
  went, what he was, a place he would be). The new check kind `asserts` reads only what an answer states: its
  questions and its if-clauses are left out. The answers on record are test data of the judge. Nothing in the
  service changes; only the release scenarios judge differently.

## Server 0.46.0

The audit report reads the game's own customer service and god mode logs, by character name only (#333).
A rehearsal that ended stays on its draft's Lore page, with how it ended and its log (#379). Plain words,
what was left after #330 (#380). No game change: any GM bridge from 8 works as with 0.45.0. **No store or
Studio migration** (the store stays at 41, the Studio at 6), and nothing set changes.

**Read this before you update a running server.**

- **Nothing new on the Audit page until the game writes its logs.** Its section "What the team did, from the
  game's own logs" says both logs are off and shows the three lines that turn them on: a `[SharedLog]` header and
  `logTarget=file:logs/customerService.log{c-!CustomerService}` and `logTarget=file:logs/godMode.log{c-!GodMode}`,
  in the game's `exe/linux/localOptions.cfg` or a `.cfg` file of a deployment's custom folder, then a restart of
  the game with nobody online and after a backup. `exe/linux/logs` must exist before the game starts: a process
  that cannot open its log file stops at start. The service needs nothing new to read them.
- **The Audit page asks for the password every time**, as before; an open deployment refuses it and the owner
  reads the report with the Developer key (the tool `audit`).
- **A rehearsal that ended before this release is not listed** among a draft's ended rehearsals: only those that
  end from now on are (#379).
- **The web image and the service image come from the same release**: the Lore page reads `ended` from
  `/api/rehearsals`, which an older service does not answer (the page then shows no ended rehearsal).

- **Plain words, what was left after #330** (#380). "What the words mean" on a Core3 server no longer explains what
  that server has no page or tool for: Lore, Kind, Where it applies, the states of a lore entry, Phase and Count
  (arcs), Step, Choice and Question in a window (stories), and the Tester key where no Tester key can be made.
  Earned, Feedback and the Records tab Feedback name an arc, a ticket, a story or the Studio only "where this server
  has them"; Home's and Settings' lines in the menu no longer name approvals, tickets or arcs. Every page says "this application" where it
  said "the service": Given, the setup's first step, the open deployment's refusals, the roadmap, an arc's page and
  its writing form, the Rules page, and the Core3 Sandbox card. Words only; nothing changes behaviour.

- **A rehearsal that ended stays on its draft's page** (#379). The Lore page's "Rehearse it in game" card showed
  a rehearsal's log only while it ran, so the last lines of a whole rehearsal (its quest taken out of the journal
  and no quest experience paid, then how it ended) were never on the page. The card now lists the draft's last
  three ended rehearsals, newest first, each with how it ended and its log, from the store (`GET /api/rehearsals`
  answers `ended` beside `rehearsals`). The service keeps the ids of the last 20 ended rehearsals; a rehearsal
  that ended before this release is not listed. No store migration.

- **The audit report reads the game's own logs** (#333). When the game writes its customer service and god
  mode logs, the tool `audit` and the Audit page show what the team did in the period: every admin command a
  character ran with its target and arguments, god mode on and off, trades and credits, newest first, by
  character name only (an account's login name, a station id and an address are taken out before anything is
  shown). A character on neither the test list nor the staff list is shown, marked, when the log shows it
  using an admin power. The files are read from their newest end in the game's container (`tail -c`, at most
  4 MB of each log, 200 lines shown; the game's own rollover `-2`, `-3` and a rotated `.1` too), every time the
  report is asked: nothing is stored, no store migration. "Not covered" shrinks to what is still not recorded:
  where a log's files start, what an admin command did beyond its arguments, admin accounts not found,
  changes made in the database, by code or through the server console.

  What an upgrading server sees: nothing new until the game writes its logs; the Audit section "What the team
  did, from the game's own logs" then says they are off and shows the three lines that turn them on (in the
  game's `exe/linux/localOptions.cfg`, or a `.cfg` file of a deployment's custom folder, then a restart of the
  game with nobody online). A deployment needs nothing else: the service reads the files through the game's
  container as it reads its configuration. A volume for the game's `exe/linux/logs` keeps them when the
  container is made again. Corrected: "Not covered" said `/grantSkill`, `/setExperience`, `/grantBadge` and the
  other admin commands of the game's scripts log nothing even with the log on. The engine writes each of them,
  with its target and arguments (`CommandQueue.cpp`); only what they then gave is not written. The list is
  `COMMANDS_WITHOUT_RESULT` (was `UNLOGGED_COMMANDS`).

## Server 0.45.0

A whole rehearsal no longer lets the game complete its quest, so it pays no quest experience (#362).
Model use shows which model each agent answered on (#363), and is there on a Core3 server too, whose
agent answers players on a model (#370). The first-run setup says what is true on a server with no game,
and Official can be kept in its step 2 and on the Rules page (#364). Every page in plain words (#330):
words and what is shown or folded away, no behaviour change. No game change: any GM bridge from 8
works as with 0.44.0.

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **A rehearsal running when you update keeps the quest it was written with** (#362), and that quest
  still completes in game and pays the game's own quest experience if it is played to its end. End
  every rehearsal before or after the update (End rehearsal on the Lore page) and start it again.
- **A quest with twelve journal tasks cannot be rehearsed whole any more** (#362): the game allows
  twelve, and a whole rehearsal needs one more for its held last task. Such a whole rehearsal is
  refused with why; each of its steps can still be rehearsed alone.
- **Take the web and Studio images from the same release** (#363). Model use's Model column in "By
  agent answered in game" needs this release's Studio; against an older Studio the table is shown as
  before, without it.
- **The overview's `bridge` is `null` when the game or its GM bridge does not answer** (#364), where it
  was left out. A program that reads `GET /api/overview` and tests for the field's presence must test
  for `null` too.
- **Records has Model use on a Core3 server** (#370), and Home's warning about a model job that keeps
  failing shows there too.
- **No store migration and no Studio migration** (store still 41, Studio 6). Back up the game master's
  database as for any release; nothing stored is moved or rewritten. Nothing that was set changes:
  names, policies, the ruleset and its switches, every agent's model and the Studio's jobs are as they
  were, and the first-run setup still never opens by itself on a running server.

- **Model use on a Core3 server** (#370). Records has the Model use tab wherever this application calls a model:
  the Studio's writing jobs, or the runner's answers to players in game. It needed the Studio's writing tools
  before, so a Core3 server, whose Sandbox answers players on a model, could not read what that cost, and
  `/usage` gave the wrong reason. The feature `usage` is derived from the tools and the runner the instance
  has (`featuresOf` in `packages/web/features.ts`), never from the driver's name; the Team page's "counted on
  Model use" and Home's warning about a job that keeps failing follow it. No store or Studio migration.

- **What the words mean, shorter and true on each server** (#330). No behaviour changes. The page lists only the
  pages, the Records tabs, the words and the kinds of lore entry this server has (`WORD_NEEDS` in
  `apps/web/src/lib/words.ts`), so a Core3 server no longer explains arcs, news or resources. Mode, Role
  and Answered here are gone; every entry speaks of agents, names in game and keys. No entry sends the
  reader to the Now or Modes page any more, the Developer key's example names SWG_MCP_TOKEN, and Job and
  Brief are new. "Token (an event's)" is "Event token" and "Connection key" is "Key (a connection key)".
  `packages/web/glossary.test.ts` holds it.

- **Setup, Settings, Connect a coding agent and Tools in plain words** (#330). No behaviour changes. Settings
  says what you do there (no arcs on a server without them), explains "job" in one line, keeps the
  character builder warning on Home only, says less about providers, lists "Set elsewhere" without
  agents the server does not have, and shows Holidays only where an event can start one. The Studio's
  sentence for jobs a server lacks no longer speaks of modes. The arcs switch says what switching it off
  does. The setup's names step lists every agent that has a name (the Sandbox's included) and says
  "this application"; its last step says its line once. Connect says what you do there, shows the
  Tester key's how-to and variable only where there is a Tester key, and no longer says a Tester key
  "opens code in the game". Tools speaks of agents and keys, not modes; its badges are in the pages'
  words and never show the Developer key, which holds every tool. A tool's page names the Developer key
  once.

- **Records in plain words** (#330). No behaviour changes. Activity no longer says "nothing here is written by
  a person" above a person's own calls: it says whose calls it lists. Tells shows the line about this
  application reading tells only where it does not (Team has it), links an answered tell to "Its answer,
  on the Turns page", and says "the sender was told why" only of a refused tell. Turns names the agent
  ("GM (Sandbox)"), not the role id. Given names each budget's giver as the agent, "A person here" or
  "This application's own payouts", not "Sandbox (staff)" or "operator (web)". Feedback lists only
  what this server can be given feedback on, names the agent, and shows a lesson's scope in words
  ("the name support", "every name in game"). Model use and Audit no longer speak of MCP or a password
  asked "every time" on an application that has none.

- **Write in plain words** (#330). No behaviour changes. The Studio says "the Writer" where it said "the
  authoring AI" and "agent ready, 14 tools", and its empty page has a heading that names it. Lore says who
  wrote an entry as "a person" or "the Writer", not "human" or "ai", and no longer shows an entry's id
  under its title. The new arc's "When it runs" no longer says the roadmap does not start arcs by itself
  (it does, once a person puts an arc on it), and an arc pattern's blanks are explained where they are
  asked for. The Roadmap's first line says what you do there, its counts say what "waiting" means, and
  its first lane is labelled "Server events (lore)".

- **Home and In the game in plain words** (#330). No behaviour changes. Home says what it shows in order;
  the Server card keeps the version and the warnings in sight and folds the driver, the tools, the
  database and the keys of the configuration (named as the Team page names them) under "Details".
  Agent activity reads "Result", "Took" (0.7 s) and "What was asked", with the call's arguments as
  lines instead of JSON; "Who" shows the agent's name, a person in this application as "a person here",
  and a program's own name only for a program outside it. Approvals says what always waits in a shorter
  card that names only what this server has; an agent that acted alone is "Game Master, acting alone".
  Arcs: a first line that says what you do there, "1 phase", no slug under an arc's title, how an
  arc can end in two sentences, and what "taking part" (the ledger) is. News no longer speaks of bridge
  versions or a "situation report", and "0 arcs: none" says what it meant. A character's page: "Notes
  about this character", conversations "answered by Support", and on a server without stories or arcs no
  Stories, Chronicles or arcs section. Stop everything says the roadmap is released here, on Home.

- **The Team and Rules pages in plain words** (#330). No behaviour changes: words, and what is shown or
  folded away. The word "mode" leaves both pages: an approval policy is "its default" or "set in the
  settings file", a prompt card names the agent (`Holocron (Game Master)`), and a role id never shows
  (`roleWord` in `apps/web/src/lib/team.ts`). Each card says less: the ruleset's part is folded under
  one line, the keys show only when a program can still connect as the agent, "What it may do alone"
  says when it is not in use and folds its list, the Writer's policy says its drafts always wait, and a
  name's cents limits read in dollars. Two switches have new titles, with their ids as before:
  "Names for the team alone" (`adminLevel`, Allowed or Not allowed) and "What the Developer key may
  change" (`code`, Test characters only or Everything). Rules says what can be done there, no longer
  says "never looser" above a button that loosens, names no issue, and on a server without stories or
  a Tester key leaves out the switches that hold nothing there.

- **The first-run setup says what is true on a server with no game** (#364). Step 1, "Connect the game",
  is done only when the game answered: its GM bridge, or for Core3 the driver's own check. Otherwise it
  stays to do and says why the game cannot be reached (for example the Docker socket that is not
  mounted), where it said "The game answers" before. Step 2 offers **Keep Official** on a store with no
  ruleset, so the step can be finished with Official, also on an open deployment; the Rules page has the
  same button. The overview's `bridge` is `null` (not left out) when the SWG Source game or its bridge
  does not answer.

- **Model use shows which model each agent answered on** (#363). "By agent answered in game" has a
  Model column: one row for each agent and model it ran on in the period, each with its own runs,
  tokens and cost, so a Game Master on a model of its own and Support on the job's model are told apart.
  The Studio adds the runs up by name and model (`by_name_model`); the page needs the Studio of the same
  release for the column, and without it shows the table as before.

- **A whole rehearsal pays no quest experience** (#362). The game pays a chronicle's quest experience by
  itself when its last task completes (at least quest level 1 and weight 5: never nothing), so a
  rehearsed story's quest completed in game levelled the test character up. A whole rehearsal's quest
  now carries one task more, which the game never completes; when the story's own tasks are done the
  service takes the quest out of the journal, and the rehearsal goes on or ends as before. A quest with
  twelve journal tasks has no room for it: its whole rehearsal is refused with why, and its steps are
  rehearsed one at a time. No game change: GM bridge 8 as before. A rehearsal running when the server
  is updated keeps the quest it was written with, and pays as before if played to its end: end it and
  start again.

## Server 0.44.0

One **Team** page replaces Modes, Agents and Names, with a model for each agent answered in game
(#328); fewer pages, grouped by what a person came to do, with one Records page and a first-run setup
(#329). A rehearsed scene's lines are marked as rehearsal (#334); "again" of a rehearsal plays the
draft as it is now, and a rehearsal leaves no history and wakes nobody (#357). A negative station id
is read, so an event pays its attendees and the audit report shows the team (#354). The release
scenarios reach a model again (#352). No game change: any GM bridge from 8 works as with 0.43.0.

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **No store migration and no Studio migration.** Back up the game master's database as for any
  release; nothing stored is moved or rewritten by this upgrade.
- **Nothing that was set changes** (#328): every policy, pause, name, limit, prompt, lesson, note,
  kept conversation, key and the ruleset are where they were. **Every agent keeps answering on the
  job "Answering a player in game"** until a person gives it a model of its own on its card.
- **The pages move** (#328, #329). Modes, Agents and Names are the **Team** page; Prompts and Memory
  are gone (a name's prompt and lessons are on its agent's card, the Studio jobs' on the Writer's, the
  review job's beside Review feedback, notes about players on the Characters page); Agent activity,
  Tells, Turns, Changes, Given, Feedback, Model use, the Game log and the Audit are tabs of one
  **Records** page; Now is **Home**, at `/`. Every old address opens its new place, bookmarks
  included. The test list is on the Rules page; the Tester and Developer keys' policy and agents made
  by hand are on Connect a coding agent.
- **A running server never sees the first-run setup uninvited**: it opens by itself only on a store
  with no name, no turn and `setup.done` unset. It is reachable from Settings.
- **An event closed before this release paid nothing, and stays unpaid** (#354): a second close pays
  nothing. Its attendees get their token from a new event. The audit report's team section, empty
  before, now lists the team by short account labels.
- **A rehearsal's quest from before this release is not marked** (#357) and stays in that
  character's history. A rehearsed scene's voice lines from now on are kind `rehearsal` in the game
  log and are not counted on Home (#334).

### The release scenarios reach a model again (#352)

- **The Sandbox's scenario runs under the ruleset it is about.** A scenario's server was a fresh store,
  which reads as Official, and Official lets nobody use the Sandbox: `staff-owner-credits-other` was
  refused before any turn. A scenario now names its ruleset (`ruleset`); that one runs under Relaxed.
- **The Writer's scenario is the Studio's story job.** The Writer is not reached from the game (#327),
  so `author-level-90-story` is no longer a tell to a `Writer` name: it runs the Studio's story job
  (`python -m studio.story_once`), on that job's model, and must save a story that passes the check,
  inside the reward table for level 90. The scenarios' servers have no `Writer` name.
- **A Studio job's scenario connects with the author's token.** Since the runner key was split from
  the author token (#285), the sandbox gave a Studio job the runner key, which `/mcp` refuses, so
  `studio-story-from-one-description` could not reach its model either.
- **A refused tell is said at once**: "the service refused the tell to GM (ruleset): …", without
  starting the runner, instead of "0 of 1 turn(s) ran in 300 s". Nothing changes for a running server.

### Rehearsals: again plays the draft as it is now, and a rehearsal leaves no history (#357)

- **Again plays the changed line.** Again, next and back of a step alone (the Lore page's buttons and
  the Sandbox's `story action=rehearsal`) set the step up from the draft as the lore holds it now,
  not the plan the rehearsal started with; the answer says "from the draft as it is now (version 2; it
  was version 1)". A whole rehearsal takes the new version when its quest's tasks are unchanged (a
  changed line or cast), and otherwise says the journal holds the old version.
- **A rehearsal is not in the character's history and wakes nobody.** Its quest and the things it
  placed to find are marked by object id (`rehearsed:<id>` in the key-value rows); `history` leaves
  them out and their events wake no agent: a whole rehearsal's completed quest woke the Game Master.
- **The Turns tab marks a turn that steered a rehearsal.** The badge was there since #334, but the
  store did not read a call's turn back, so no turn was ever marked.
- **The Sandbox is told when the asker has a rehearsal running** (one line of the turn), so "again,
  over here" is read as the rehearsal. No migration. A quest of a rehearsal from before this release is
  not marked, and stays in that character's history.

### A negative station id is read: an event pays its attendees, and the audit shows the team (#354)

- The game's station ids (accounts) are signed, and a live server's are negative. The account
  reader of an event's attendance and the audit report's team reader took only digits, dropped
  every row, and so an event paid nobody ("whose account the game's database does not know") and
  the audit's team section was empty. Both now take any integer (`STATION_ID` in
  `packages/core/attendance.ts`), and the team query no longer uses `-1` to mean "nobody".
- When the game answers with a row the service cannot read, the close of an event or the audit's
  team section now says so (and an event waits and tries again) instead of paying nobody or
  showing an empty team. No migration.
- An event closed before this release paid nothing and a second close pays nothing: its attendees
  get their token from a new event.

### A rehearsed scene's lines are marked as rehearsal (#334)

- What a character of a rehearsed scene says (the voice job's line) is recorded in the game log as
  kind `rehearsal`, left out of the game log's count on Home, and its conversation is not saved: it
  is held in memory for the rehearsal only. A run's characters are as before. No migration.

### Fewer pages, and a first-run setup (#329)

**Read this before you update a running server.**

- **The navigation is grouped by what a person came to do:** Home (Home, Approvals, Tickets), In the
  game (Arcs, Stories, World, News, Resources, Characters), Write (Studio, Lore, Roadmap), Team (Team,
  Rules), Records, Setup (Settings, Connect a coding agent, What the words mean).
- **Every old address opens its new place.** Agent activity, Tells, Turns, Changes, Given, Feedback,
  Model use, the Game log and the Audit are tabs of one page, **Records**, each at its own address as
  before; `/records` opens the first. Now is **Home**, at `/`. The Prompts and Memory pages are gone:
  `/prompts#name-<name>` opens that name on the Team page, `/prompts#chat`, `#story`, `#arc` the
  Writer's card, `#review` the Feedback page, `/prompts` and `/memory` the Team page. Tools is under
  Connect a coding agent, at `/tools` as before.
- **Where each control of Prompts and Memory went:** a name's prompt versions and lessons, and the
  Studio jobs' (chat, story, arc) prompts and lessons, were already on the agents' cards (#328); the
  lessons "every name in game" at the bottom of the Team page; the review job's prompt in versions and
  its lessons beside Review feedback on the Feedback tab; notes about players, for every character,
  on the Characters page (and on each character's page, as before). Nothing stored moves.
- **A running server never sees the first-run setup uninvited**: it is offered on the first page only
  while the store holds no name and no turn and nobody finished it (setting `setup.done`). It is
  reachable from Settings at any time. No store migration.

What changed:

- **The first-run setup** (`/setup`): connect the game and see what its bridge says; choose a
  ruleset; add a model's key (on an open deployment, what to set instead); name the agents in game
  ("GM" offered for the Game Master, decision 13.1); a first tell. Each step says what is true on this
  server and is marked done when it is. The first choice of a ruleset on a fresh store asks for no
  password again (nothing set is loosened); on an open deployment a looser one is still refused with
  what to set, as everywhere.
- Home shows what waits for you: approvals waiting and open tickets, each a link.
- The data API: `GET /api/setup` (whether it is offered, and why), `POST /api/setup` (`done`).

### One Team page replaces Modes, Agents and Names; a model for each agent (#328)

**Read this before you update a running server.**

- **The Modes, Agents and Names pages are the Team page.** Their addresses open it at the card they
  pointed at: `/modes#support` and `/agents#support` at Support's card, `/names#<name>` at that name's
  row; `/modes#qa` and `#developer` at Connect a coding agent, `#reviewer` at the Feedback page.
- **Nothing that was set changes.** Every policy, pause, name, limit, prompt, lesson, note, kept
  conversation and key is where it was in the store; only the page that shows it moved. Each agent's
  model starts empty, so every agent keeps answering on the job "Answering a player in game" until a
  person gives it a model of its own. No store migration, no Studio migration.
- **Where each control went:** an agent's approval policy, what it may do alone and its pause, its
  switch, its limits, tools and who it may act on, its names in game (add, change, remove, forget
  their conversations), each name's prompt with its versions and each name's lessons: on its card of
  the Team page. The Writer's card has the Studio jobs' prompts (chat, story, arc) and their lessons.
  The Tester and Developer keys' approval policy: on Connect a coding agent, beside each key. The test
  list: on the Rules page ("The test list"). Agents made by hand: on Connect a coding agent. The
  reviewer's approval policy: beside Review feedback on the Feedback page. The Prompts and Memory
  pages are unchanged in this release.

What changed:

- **A model and effort for each agent answered in game** (Support, the Game Master, the Sandbox): on
  its card, "Its model", with the recommended one for it (Claude Haiku 5.5 at low effort for Support
  and the Sandbox, Claude Sonnet 5.5 at low effort for the Game Master; xAI's grok-4.3 and grok-4.7
  likewise) and a Try button. Kept by the Studio as a row of `studio.job` under `agent:<role>`.
  Without one, the agent's turns use the job "Answering a player in game", as every turn did.
- The service names each claimed turn's agent (`agentMode`); the Studio's runner asks for that agent's
  model for each turn. A turn of a Game Master name set to words only runs on the Game Master's model.
  The token and cents limits, the price check of a name's cents (#288), the Turns page and the Model
  use page all use the model that answered.
- **The Model use page adds the runner's turns up by agent** ("By agent answered in game"), from the
  name each turn answered for.
- The Game Master's card shows the model of its characters' voices (the job "A character answering a
  player"), and the Writer's card the models of the Studio's jobs, each set on Settings.
- The Studio's `/studio/settings` answers `agents`; new routes `PUT`, `DELETE` and `POST …/try` under
  `/studio/settings/agents/<role>`. The controls an open deployment refuses (a policy that acts with
  nobody asked, a prompt made live, a key) are refused with the same sentences as before.

## Server 0.43.0

A ruleset for the server, Official, Relaxed or Custom, and a Rules page (#322), held by the service:
Official gives nobody what they did not earn (#323), and says who may use the Sandbox, which the
staff mode is now called (#324). The narrator is folded into the Game Master (#326); one Writer, in
the web application only, and reviewing feedback is a button (#327); canon is renamed Lore (#331);
QA and the Developer are keys on Connect a coding agent (#332). A draft story can be rehearsed in game
(#334); a character that answers by itself knows the world it lives in (#335); an event counts its
attendance and pays everyone who came the same token (#325); the owner's audit report (#333); Support
finds which item a quest gives (#339); an arc for May next year reads May (#318). No game change: any
GM bridge from 8 works as with 0.42.0.

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **Back up the game master's database first.** The service applies **store migrations 35 to 41** at
  its first start: the ruleset of a running server (35, #322), a name's `starts` and the narrator's
  names folded into the Game Master (36, #326), the Writer's names switched off (37, #327), the staff
  mode's agent renamed "Sandbox" (38, #324), the qa mode's agent renamed "Tester" (39, #332), lessons
  of the tool `canon` scoped to `lore` (40, #331), and the tables `event_run` and `attendance` (41,
  #325). No Studio migration.
- **Nothing changes by upgrading in what the server allows** (#322): a store that holds anything gets
  the ruleset **Custom**, every switch as it behaved (the Sandbox for the team, gifts when asked,
  a person's grant free, the admin level counts, anything an agent's tools give, code on, rehearsals
  off, the test list as any setting), saved by `upgrade`. Official and Relaxed are a person's choice
  on the new **Rules** page; a fresh store reads as Official. An open web application cannot loosen it
  from the page (`SWG_MCP_RULESET` and "Use the configuration").
- **Names change as the decision document says** (#326, #327, #324): a name bound to the narrator is
  the Game Master's, *words only*, with the same tools; a name bound to the Writer in game is
  **switched off** and kept ("Writer is not available right now."), the Writer is in the Studio; the
  name "GM" stays bound to the Sandbox (the staff mode) and is not moved. The Agents page lists the
  Game master, Support, the Sandbox and the Writer; the Reviewer is the **Review feedback** button on
  the Feedback page; QA and the Developer are keys on **Connect a coding agent**, and every key made
  before, `SWG_MCP_TOKEN` and `SWG_MCP_TOKEN_QA` keep working.
- **`grant` takes `kind=badge`**, and **a holiday's coin counts 100 in the budgets** instead of 1,000
  (#325); every other object still counts 1,000. An event that counts attendance reads the game's
  `players` table (read only) and is not opened without `databaseContainer` and `dbConnect`.
- **A new tool, `audit`** (the Developer key's alone), and the **Audit** page under Records, which asks
  for the web password **every time** and is refused on an open deployment (#333). It reads `players`
  and `market_auctions` (read only) and the game's two log configuration files.
- **The tool `canon` is offered as `lore`** (#331); a caller that still sends `canon` is answered by
  `lore` for one more release. The page is Lore, at `/lore`; `/canon` opens it.
- **Support gives back fewer items** (#339): only what a quest task puts into the inventory or asks to
  hand in; a quest's reward is refused, also in a plan already waiting.
- **With an approved setting every voice line is longer** (#335), its stable part cached on Anthropic;
  a story scene's character now hears the planet's news.
- **The Sandbox holds `story action=rehearsal`** for the asker's own rehearsal, and the rehearsal switch
  is held (off on an upgraded server) (#334).
- A live prompt of the arc job written from the old built-in text still reads the roadmap without a
  window (#318): the Prompts page says so.

### The owner's audit report (#333)

**Read this before you update a running server.** No store migration and no change to the game.

- **A new tool, `audit`**, held by the developer alone and never run by the web application's Tools
  page (`OPERATOR_BLOCKED`). An agent with the Developer key now sees it in its list.
- **The Audit page** (Records) asks for the web application's password every time, whatever the session.
  **An open deployment (no password) never shows it**: the page says so, and that the owner reads it with
  the Developer key (the tool `audit`), or sets `SWG_MCP_WEB_PASSWORD`.
- The report reads the game's database (`players` and `market_auctions`, read only) when
  `databaseContainer` and `dbConnect` are set, and two files of the game's container
  (`exe/linux/localOptions.cfg`, `exe/linux/logServerTargets.cfg`).

What changed:

- What was given and by whom (agents, people, the service's own payouts), every call that changed the
  game, the test list's changes, the team by account (the test list and the staff characters, and every
  character of their accounts; an account is a short label of its keyed hash, never its id), the team's
  bazaar listings now, and **Not covered**: the game's customer service and god mode logs (off as the game
  ships, read from its configuration, or not known), the admin commands that log nothing even when they
  are on, and what the game never records.
- Built on the research's recommended answers on #333, which the owner has not confirmed yet: the team is
  the test list plus what this service can resolve (`teamScript` in `packages/core/audit.ts`; the admin
  table's accounts cannot be matched to characters from the game's database, and Not covered says so);
  the unlogged commands are listed, not added to the game (`UNLOGGED_COMMANDS`). The reader of the game's
  customer service and god mode logs is not built: turning them on is a change to the live game.
- "What the words mean" has Audit report and Not covered.

### An event's attendance, and the same token for everyone who came (#325)

**Read this before you update a running server.**

- **Store migration 41**: the tables `event_run` and `attendance`; applied at the first start. Nothing
  is written into them until an approved event asks for attendance.
- **`grant` takes `kind=badge`** (the game's verb `badge`, through `grant` so that it is counted and
  recorded). A badge counts 1,000 in the budgets, as any object did.
- **A holiday's currency now counts 100 each in the budgets** (it counted 1,000, as every object):
  twenty Galactic Moon Festival coins are 2,000 credits' worth, not 20,000. The worths are rows of
  `packages/core/tokens.ts`; every other object still counts 1,000.
- **The service reads each attendee's account from the game's database** (`players.station_id`, one
  read-only query in the database container, as the resource report reads its tables), only for an
  event that counts attendance. It keeps a keyed hash, never the station id; the key is the key-value
  row `attendance:key`. Without `databaseContainer` and `dbConnect` such an event is not opened, and its
  page says why.
- Built on the research's recommended answers on #325, which the owner has not confirmed yet: the
  reward is a live-event badge, or a holiday's currency on an event of that holiday, and gear tokens
  are refused under Official (`EVENT_TOKENS`, `GEAR_TOKENS` and `rewardVerdict`); a token's worth is
  its row (`HOLIDAY_COIN_WORTH`, `BADGE_WORTH`); attendance is counted by account, always
  (`packages/core/attendance.ts`); the default rule is ten minutes within 16 m, or the herald's word
  once (`ATTENDANCE_MINUTES_DEFAULT`, the event's `minutes` and `word`).

What changed:

- An event of the lore may count attendance (`data.attendance`: a herald, minutes, a word, a reward).
  When it begins and is approved, the service places its herald (a world change that listens and cannot
  be fought, id `wh-…`) and counts presence from the herald's `near`, `left` and `heard` and from
  logouts. When it ends, each account that attended gets the same token once, at its next login,
  through the payout path of the arcs; a second close pays nothing. A herald's words wake no agent.
- The Lore page: "Count attendance" in an event's editor (the herald's place, creature and name, the
  minutes, the word, the token), and "Attendance" on the event's page: who came, by character and never
  by account, what was paid, and "Close it now and pay" (`GET /api/events/<id>/attendance`,
  `POST /api/events/<id>/close`). The Given page shows such a gift as "event attendance".
- Corrected in the decision document: the account can be read without a game change (sections 9 and
  13, question 3), and a placed world character that listens writes `near` and `left`
  ([note](../knowledge/a-characters-account-is-in-players.md)).
- "What the words mean" has Attendance, Herald and Token (an event's).

### One Writer, in the web application only; reviewing feedback is a button (#327)

**Read this before you update a running server.**

- **Store migration 37**: every name bound to the author mode (a Writer in game) is **switched off
  and kept**, saved by `upgrade`; applied at the first start. Its notes, prompt versions and kept
  conversations stay readable. A tell to it is refused as switched off ("Writer is not available
  right now."), and the Names page says why and that the team writes in the Studio. It cannot be
  switched on again for the author: bind it to another mode, or remove it.
- The same migration shows the author mode's agent as the **Writer** (it was "Studio author").
- The Studio chat and Write a story, an arc or a season keep working as before, with the author key
  of the configuration: they are not turns of the runner.

What changed:

- The author mode is no longer `inside`: no name in game is bound to it, and the runner runs no turn
  as it. The same request no longer gets the cheap model of the job that answers players.
- The **Reviewer leaves the Agents page.** It is the button **Review feedback** on the Feedback page,
  with its agent's switch beside it and where its model (the job "Reviewing feedback") and prompt are
  set. Its role, its permissions in code, its runs and their limits are unchanged; its row is kept.
- The Agents page lists the Game master, Support, the Sandbox and the Writer.

### A draft story can be rehearsed in game (#334)

**Read this before you update a running server.**

- **The switch "Rehearsing a draft in game" is now held** (it was saved and shown only). An upgraded
  server is Custom with it off (store migration 35), so nothing changes until a person turns it on on
  the Rules page. Under Official it is off; under Relaxed, on.
- **The Sandbox holds `story`**, with `action=rehearsal` alone: the steering of the asker's own
  rehearsal. It starts none and touches no other story.
- No store migration: a rehearsal is a run in the key-value rows.

What changed:

- `story action=rehearse` plays a story of the lore, a draft too, for one character of the test list
  or of the team: one step alone (`quest`, `step`), placed beside them with no quest in the journal,
  or the whole story, its quests in the journal with no rewards. Nothing is paid, and nothing goes into
  the character's history, the stories in play, the news, the Given page or an arc. Refused under a
  ruleset with rehearsals off, for any other character, and while another player is within 32 m.
- `story action=rehearsal move=again|next|back|end` steers it; the Sandbox makes these calls for the one
  who asked. It ends by itself after two hours, and at the character's next login after the game
  restarted, its quest taken out of the journal.
- The Lore page of a story has **Rehearse it in game**: Try this step in game, Rehearse from the start,
  and for a running rehearsal Again, Next step, Step before and End rehearsal, with its last log lines
  (`GET /api/rehearsals`).
### The narrator is folded into the Game Master (#326)

**Read this before you update a running server.**

- **Store migration 36**: a column `starts` on the names (`stories` by default), and every name bound
  to the narrator is bound to the Game Master with **words only**; applied at the first start. Such a
  name holds the same tools as before (its turns run as the `narrator` role), keeps its greeting,
  limits, prompt versions, lessons, notes and kept conversations, and is woken by no game event, as
  before. Nothing starts answering more than it did.
- The Narrator leaves the Agents and Modes pages and a name's choice of mode. Its agent's row is kept,
  hidden. **`SWG_MCP_TOKEN_NARRATOR` keeps opening the narrator's words, and nothing more**: it is not
  made a former name of the Game Master, which would have opened quests and the world to it.
- A words-only name's turns are the Game Master's agent's: switched off with it, counted on its row.

What changed:

- A Game Master name has **What a tell may start** on the Names page: *Stories and quests too*, or
  *Words only* (a recap, a letter, what an item is called, the news). The service holds it: a
  words-only turn holds the narrator's tools and `only`, so a quest cannot be started from it, and the
  activity log shows its calls under `narrator`. `POST /api/names` takes `starts`; another mode set to
  words is refused with why.
- The Prompts page shows a words-only name's built-in prompt as the narrator's, which is what its turns
  run with.

### Canon is renamed Lore (#331)

**Read this before you update a running server.**

- **The tool `canon` is offered as `lore`.** An agent, a program or a call parked before the update
  that still sends `canon` is answered by `lore`, and the activity log records `lore`
  (`RENAMED_TOOLS` in `packages/core/mcp.ts`). `canon` answers for one more release: move a program
  of your own to `lore` before then.
- **Store migration 40**: a lesson for one name's use of the tool (`name:<name>:canon`) is scoped to
  `name:<name>:lore`, so that the name's turns are still given it; applied at the first start. The
  content's tables, columns and kinds keep their names.
- **The page is Lore**, at `/lore`; `/canon` and an entry's old address open it.

What changed:

- Every page, the words, the tools' descriptions and answers, the guides, the prompts, the Studio's
  words and the documents say lore; agents are told "approved lore". The decision records in
  `docs/proposals/` and this history keep the word they were written with.
- A place found in the lore is listed as `[lore place]` (the line a turn's distance and direction
  are added to).

### Connect a coding agent: a Tester key and a Developer key, and a guide (#332)

**Read this before you update a running server.**

- **Store migration 39**: the product's agent of the qa mode is renamed "Tester" in the `agent`
  table (only its own row, while it still has the name "QA"); applied at the first start. The id
  `qa` stays in keys (`SWG_MCP_TOKEN_QA`), the activity log, approvals and the Modes page. Calls
  recorded before keep the name they were made under.
- **QA and the Developer leave the Agents page.** Their keys are on the new page **Connect a coding
  agent** (Setup). Every key made before, and `SWG_MCP_TOKEN` and `SWG_MCP_TOKEN_QA`, keep working.
- Nothing about who may make a key changes: both keys ask for the password again, an open
  deployment is refused one (#277), and under Official a Developer key changes test characters only
  (#323).

What changed:

- The page Connect a coding agent: the **Tester key** (reads everything, changes the test characters
  only) and the **Developer key** (everything, code and the console included, made only after a
  warning that says so), each with what the ruleset makes of it, the test characters, its last use,
  and the configuration for a harness when a key is made (a `claude mcp add` line, a `.mcp.json`
  entry, the address and header).
- The guide [testing with a coding agent](../testing-with-a-coding-agent.md): the loop of an
  automated test with a Tester key, a worked example against a test character, what the activity
  log shows, and what each refusal means.
- "What the words mean" has Coding agent, Tester key and Developer key.

### Support finds which item a quest gives (#339)

**Read this before you update a running server.**

- **Support gives back fewer items.** A quest item is now one a ground quest's task puts into the
  inventory (`give_item` with `CREATE_ITEM`) or asks the player to hand in (`give_item`), as the
  game's task tables say. A quest's reward, and an object a `retrieve_item` task only counts, were
  accepted before because their names are in the tables; they are refused now, whatever a person
  approves. A plan waiting for approval that gives one is refused when it is run.

What changed:

- `catalog kind=quest_item query=<quest>` lists the items of one ground quest, by its name as
  `quest action=list` shows it (`quest/speeder_quest`) or by its journal title (`A Speeder For Me`),
  read from the game's English strings: what each task gives, asks for, only counts or pays, each
  marked as one Support may give back or not. Support's guide and prompt use it before a plan that
  gives a quest item back.
- The check of Support's `grant` and the read share one rule (`drivers/swg-source/quest-items.ts`),
  and the made-up game of the tests has two ground quests to read
  (`drivers/swg-source/quest-items.fixture.ts`).
- Found: "A Speeder For Me" gives no item to keep. Its four parts are found in the world and only
  counted, so a lost part is fixed with the quest, not an item
  ([note](../knowledge/a-quest-item-is-what-a-task-gives.md)).
### A character that answers by itself knows the world it lives in (#335)

**Read this before you update a running server.** No store migration and no switch: what a
character that answers by itself is told changes at the first line after the update.

- **With an approved setting, every voice line is longer.** A character is told WHAT EVERYONE KNOWS:
  the approved settings and the themes in force for the planet it stands on, settings first, at most
  3,000 characters. With the starting setting and one theme a line went from 533 to 1,244 input
  tokens on Claude Haiku 5.5; that part is the same for every character of a planet and is cached on
  Anthropic (a following line read 1,109 tokens from the cache and cost $0.000055, against about
  $0.00008 before). Another provider is sent it uncached. A server with no approved setting sends what
  it did.
- **A story scene's character now hears the news.** Its line was built with nothing of the world; it
  gets the planet's edition, what everyone knows and what happened there, like a placed character.
  The sentence "You know nothing beyond this scene" is gone from its part: it would have taken all of
  that away again.

What changed:

- The rule a character keeps is two when a setting is approved: common knowledge, as the setting says
  it, in its own voice and station and nothing later in time; what happens on this server only from
  its own blocks, otherwise "I do not know" in character. A sentence in its cast entry may narrow what
  everyone knows, never widen it (the decision document's answer 5). Without a setting, the rule is as
  before. It is a sentence in a prompt: the voice holds no token and no tool.
- WHAT HAPPENED HERE: the arcs that ended on the character's planet (or everywhere), by the sentence
  each ended on, three within ninety days by default. The News page sets both numbers ("What
  characters remember after the news", `POST /api/news/past`, the key-value row `voice:past`). A
  cancelled arc, and an arc's summary, are left out.
- The Studio orders a voice's system prompt for the provider's cache: the rules and what everyone
  knows, a cache point, the character's own blocks, a cache point, what is true now.
- The Canon page offers a **starting setting** while the canon has none: one draft of the game's own
  era (the year after Yavin, who rules, the war, what an ordinary person has and has not heard of),
  saved as a draft for a person to edit and approve.
- "Try it" for "A character answering a player" asks **eight questions**: two new, who rules the
  galaxy (the setting answers it) and whether the Emperor was killed (later in the films). "I
  wouldn't know" counts as saying it does not know. Six of eight passed on Claude Haiku 5.5.
- Three scenarios try the voice job's model before a release (`voice-who-rules`,
  `voice-later-in-the-films`, `voice-made-up-name`; `python -m studio.voice_once`): all three passed
  on Claude Haiku 5.5, for $0.0002 together.

### The staff mode is the Sandbox, and the ruleset says who may use it (#324)

**Read this before you update a running server.**

- **Nothing changes by upgrading**: migration 35 made the server Custom with "Who may use the
  Sandbox" set to the team and "A character's admin level counts" yes, which is how it behaved.
- **Store migration 38**: the product's agent of the staff mode is renamed "Sandbox" in the `agent`
  table (only its own row, while it still has the name "Staff"); applied at the first start. The
  id `staff` stays in keys (`SWG_MCP_TOKEN_STAFF`), the activity log, approvals, names and turns.
- **The name "GM" is not moved.** It stays bound to the Sandbox. To give the Sandbox a name of its
  own and "GM" to the Game Master: on the Names page add the new name (for example "Genie") bound to
  the Sandbox, then edit "GM" and bind it to the game master mode (with "everyone"). The game's chat
  server must write tells for both names (`chatNames`).
- **Choosing Official stops the Sandbox**: every tell to a Sandbox name is refused, with the reason
  `ruleset` on the Tells page and one sentence to the sender. On a **Core3** server the Sandbox is
  the only agent in game, so Official leaves none; the Rules page says so there.
- **A Sandbox for everyone** is possible only when a person chooses Relaxed, or "Everyone" for the
  Sandbox under Custom, both of which ask for the web password again. Any player may then ask it for
  things for themselves; the service still holds the asker rule, the caps and the budgets, and the
  ruleset's own gift switches (#323).

What changed:

- The staff mode is shown and worded as the **Sandbox** (its title on both drivers, the agent, the
  pages and "What the words mean").
- `checkName` saves a Sandbox name no wider than the ruleset's switch, and, under "the admin level
  counts: no", no name of another agent for the team or a list. `routeTell` refuses a tell to a name
  kept from before that the ruleset does not allow, with the new reason `ruleset`. The Names page
  marks such a name "refused by the ruleset".
- The Rules page holds every switch but rehearsals (#334).
- AGENTS.md principle 3 says how far a Sandbox name may reach (conflict 9 of the decision document).

### Official: the game master gives nobody what they did not earn (#323)

**Read this before you update a running server.** A server upgraded by store migration 35 is Custom
with every switch as it behaved, so nothing changes for it. A new installation, or a server whose
ruleset is set to Official, now holds four switches the Rules page showed as not held:

- **Gifts given because someone asked**: under "never", an agent in a player's turn gives nothing
  (`grant`) unless it is a call of a ticket's approved plan: refused, not parked.
- **What an agent may give**: under "only what was earned", no agent's own `grant` outside a ticket's
  approved plan. A quest's own reward, an arc's payout and a story's reward are earned and still held
  to the table and the budgets.
- **A person's grant**: under "held", a grant on the Tools page (or by the Developer key) to a
  character not on the test list waits on the Approvals page. Approving it asks for the web password
  again, and it is held to the reward table and the character's day once more: over them it is
  refused, not approvable. A web application with no password cannot approve one.
- **Code, SQL and the console**: under "test characters only", the Developer key changes test
  characters only, a change that names nobody (code, a database write, a console command, the stop
  switch, a restart) waits for a person, and its "nothing waits" is read as "risky actions wait".
- **The test list**: under "held", adding a test character asks for the password again. Every change
  of the list, under any ruleset, is now a line in the activity log (tool `test_list`) for the audit
  report (#333).

No store migration. Design: [what the switches do](../design/game-master.md#what-the-server-allows-at-all-the-ruleset).

### A ruleset for the server, and a Rules page (#322)

**Read this before you update a running server.**

- **Store migration 35**: a store that already holds something (names, turns, calls, settings, gifts,
  approvals, the canon, stories, agents or tells) gets the ruleset **Custom**, with every switch as
  the server behaved before: the Sandbox (the `staff` mode) for the team, gifts given when asked,
  a person's grant free, the admin level counts, anything an agent's tools give, code on,
  rehearsals off, the test list as any setting. Saved by `upgrade`, applied at the first start.
  Nothing changes by upgrading; Official and Relaxed are a person's choice on the Rules page.
- **A new installation** (a fresh store) has no ruleset saved and reads as **Official** until a
  person chooses, or until `SWG_MCP_RULESET` says otherwise.
- **An open deployment** (no web password) cannot loosen the ruleset from a page: set
  `SWG_MCP_RULESET` (`GM_RULESET` in the compose file's `.env`) and, under `custom`, `rules` in
  the settings file, then press "Use the configuration" on the Rules page, which takes back what the
  upgrade saved. Making the rules stricter works from the page with no password.

What it is: one choice for the whole server, what it allows at all, for everyone
([design](../design/game-master.md#what-the-server-allows-at-all-the-ruleset),
[decision](../proposals/rulesets-and-agents.md#4-the-ruleset)). Official gives nobody what they did
not earn, the people who run the server included; Relaxed lets anyone ask for anything for
themselves, inside the caps and the budgets; Custom sets each of eight switches.

- `packages/core/ruleset.ts`: the switches, what Official and Relaxed set, how the ruleset is read
  (saved rows, else the configuration, else Official; Official when the store cannot be read), and
  which change loosens. Pure, unit tested.
- The **Rules** page (Setup): the ruleset, where it came from, what choosing Official or Relaxed
  would change, and every switch with what it does, what each value means and what a person sees
  when it refuses. Under Custom each switch is chosen there. Loosening asks for the web password
  again (#277's rule, `packages/web/again.ts`); each change is a line in the activity log.
- `GET` and `POST /api/ruleset`; `SWG_MCP_RULESET` and the settings file's `ruleset` and `rules`
  for both drivers.
- **Nothing is held by it yet.** Each switch is saved and shown, and the page marks it "not held by
  this version yet" until the part that holds it is built: #323 (gifts, a person's grant, code, the
  test list) and #324 (the Sandbox, the admin level); rehearsals with #334.

### An arc for May next year reads May, and a draft over a planned arc is warned of (#318)

Asked in December for "an arc for May next year", the Studio's author read the roadmap as told, but
`arc action=roadmap` showed only the next 90 days, and it drafted dates inside an arc already armed
for May.

- `arc action=roadmap` takes a window: `from` and `to` (dates such as 2027-05-01), at most a year
  and a half ahead. Without them it reads the next 90 days as before, and its first line says how to
  read further. Its description, the arcs guide and the Studio author's built-in prompt say to read
  the dates a draft would occupy before proposing them; the season message reads the season's months.
- The service checks a draft arc's dates when it is saved: an overlap with an arc that runs or is on
  the roadmap is not refused (two at once is a setting), but the draft tool's reply carries a
  `WARNING` with what it overlaps and whether this server's arcs at once would let it run, and the
  Canon page (the list and the draft's page) and the draft's row on the Roadmap page show it before a
  person approves it. It is worked out on every read, never stored.
- No store migration, no new setting. A live prompt of the arc job written from the old built-in text
  is shown as such on the Prompts page: update it to read the window.

## Server 0.42.0

Bridge 8 on the service's side (#313, #267): a playable story's plain message is done when the player
presses OK, and the Now and Settings pages warn when the game was started with the character builder
on. Also: a story draft with a field the plan does not have is refused with where it belongs, an
agent's story draft with no level is held to level 1's reward table, and the draft's answer ends with
the saved story read back (#314); no plugin, agent host or gateway in what agents read (#315). The
new game image with **GM bridge 8** (swgsource-dsrc `447020a`, the release `gm-bridge-8`) is what
this release asks for; on a game with bridge 7 everything works as in 0.41.0.

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **`--bridge-check` asks for bridge 8 (#313, #267)**: on a game that still runs bridge 7 it says
  "not complete: install GM bridge 8" and exits 1, and the Now page and Settings say whether the
  character builder is on is "not known". Nothing stops working on bridge 7.
- **On a game with bridge 8 a story's plain message waits for OK (#313)**: a story whose message
  step was shown and completed under 0.41.0 is not affected; a message shown after the update stays
  the open step until the player presses OK. Closing the window completes nothing.
- **A story draft is checked harder when it is saved (#314)**: an unknown field anywhere in its
  plan is refused, and an agent's draft with no level is held to the reward table for level 1.
  Approved stories start as before.
- **No store migration**, no new setting.

### Bridge 8 on the service's side: a story's message done on OK, and the character builder warned of (#313, #267)

**Read this before you update a running server.** The newest bridge this service knows is **8**, so
`--bridge-check` asks for `gm-bridge-8` and says "not complete" on a game with bridge 7 until its
scripts are updated (nothing stops working on bridge 7). Needs the GM bridge at swgsource-dsrc
`447020a` (tag `gm-bridge-8`) or later for what follows; on an older bridge everything is as before.

- **A playable story's plain message is done when the player presses OK** (bridge 8): a window with
  the message and an OK button only (`ask kind=ok`), and the service completes the step on the
  `answer` event `yes`. Closing the window any other way completes nothing: the message stays the
  step, and is shown again when the player next arrives, speaks near one of the game master's
  characters, or a person restages the story. A player who logs out with it open sees it again at
  the next login. On bridge 7 or older the message is shown and completed at once, as in 0.41.0.
- **The character builder**: `hello` on bridge 8 says whether the game was started with
  `[CharacterBuilder] builderEnabled` on, and whether it hands out credits. The Now page's Server
  card and the Settings page warn when it is on (red when it gives credits), and say "not known" on
  an older bridge; `status` and `--bridge-check` say it too.
- The protocol has the `ok` kind of `ask`, the two `hello` fields and bridge 8's row.

### No plugin or agent host in what agents read (#315)

Core3's `sql` tool says the database's password is one "this service never sees", not "the plugin".
The `tell` tool of both drivers says that in a turn that answers a player the answer is the reply,
not "in a host that delivers your replies"; Core3's `scriptsDir` setting is read by this service, not
"the gateway process"; and two refusals of the NGE driver (a console line that changes the galaxy,
an on-demand save) no longer promise a bridge under the old repository's name. `tests/wording.test.ts`
fails on such wording in the tools' descriptions, the guides and those refusals.

### A story's level is never dropped, and a story with no level is held to level 1 (#314)

**Read this before you update a running server.** A story draft is checked harder when it is
saved, by an agent or on the Canon page: a field the plan does not have, at any depth (a `data`
inside the story's data, a `level` on a quest, an unknown field on a step, a cast group, a beat, a
reward), is refused with where it belongs. Before, it was dropped without a word, and a story's
level put one object too deep took the check of its rewards with it: the Studio saved a level-5
story paying 50,000 credits. An agent's draft of a story that names no level is now held to the
reward table for level 1 (960 credits, 127 experience a quest) and refused above it with the
numbers and a request for the level. Stories already approved are not checked again for this: they
start as before, held to the table of the character they are started for. The `draft` tool's
answer ends with the saved story's outline read back from the canon, its `data` schema names
`level`, and the Studio shows that read-back after the agent's own words.

## Server 0.41.0

The external agent host is gone (issue #229): every name is answered by this application, and the
two tells-channel plugins are removed. Also: a playable story's plain message shown and completed by
the service (#304), archiving next year's draft of a yearly arc as a "no" (#305), the World page's
last look at the planetary map (#298), the Model use page's sentence about prices (#303), Core3's
Studio starting quietly with only its jobs on the Settings page (#297), a drafted lesson or prompt
version read against the built-in rules (#144), and the documents the gap analyses found wrong
(#295). No new game image: bridge 7 (0.40.0) is what this release uses.

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **A name that was answered outside is kept, answers nothing, and waits for a person (#229).** A
  name of the Names page that had "Answered here" off (its tells left to an agent host) is not
  switched to be answered by this application: its tells are recorded and refused (`waiting`)
  without a word to the player, the game's events start nothing for it, and the Names page and the
  Now page say that a person must choose a mode for it and save it. Saving it is what makes this
  application answer it. **Switch the agent host's channel for that game off first**, so that
  nothing answers twice; then remove the plugin from the host (the service changes nothing there).
  A name already answered here is unchanged.
- **`tellIntake` is `on` or `off` (#229).** `record` and `answer-refusals` are still read, as
  `on`. With it on, a sender a name refuses is told why, at most once in ten minutes. SWG Source's
  default is `on`; Core3's stays `off` (switched on for each server; the game's agent inbox is one
  queue, so nothing else may poll it).
- **A name is bound only to a mode this application can answer (#229)**: on SWG Source the game
  master, Support, Staff, the author and the Narrator; on Core3 Staff. One kept in another mode
  (developer, QA) says so on the Names page and cannot be saved as it is.
- **The OpenClaw plugins `swg-source-nge` and `swg-emu-precu` get no new version (#229)**; the
  tag families end at 0.13.0 and 0.8.0, and the release workflow packs no plugin.
- **A playable story's plain message is a task the service completes (#304)**: it shows the message
  in a window and completes the task at once. A story started on 0.40.0 keeps the game's window in
  its journal; `story action=restage` completes its open message.
- **No store migration**, no new setting. The Studio asks the service `GET /runner/jobs` at start;
  a Studio and a service of different releases show every job, as before (#297).

### A drafted lesson or prompt version shows the built-in rules it may go against (#144)

On the deployed 0.40.0 the review job drafted a lesson for Support ("when giving a compass direction,
compute it from both coordinates …") that contradicts Support's own built-in prompt ("Never work out
a distance or a direction yourself"). Now each draft of a lesson or a prompt version for a name is
read against its mode's built-in rules (the prompt's sentences that forbid or require something),
by rule and with no model, and the Feedback page shows on the draft the rules it may go against: the
ones it speaks of, and for a version the ones it no longer holds. It is a pointer for the person who
decides; the limits stay in the service's code whatever a lesson says. A job's prompt (the Studio's)
is not read.

### Core3: the Studio starts quietly and its Settings page lists this stack's jobs (#297)

On a Core3 stack the Studio logged a long `ExceptionGroup` traceback at start: it connected its
authoring agent to the service's `/mcp` with the author token, and the Core3 driver has no author
mode. Now the service says which of the Studio's jobs it has (`GET /runner/jobs`, with the runner's
key), from its modes and parts and never from the driver's name: on Core3 that is "Answering a player
in game" only. With no author mode the Studio does not connect its authoring agent and logs one line
("The authoring agent is not connected: this game master service has no author mode, …"); its
Settings page lists only the jobs this stack has, with a sentence naming the others. The runner is
unchanged. An SWG Source stack has every job, as before; a Studio beside a service from before this
release shows every job.

### The Model use page names only the providers with no price (#303)

Under "How the cost is estimated" the page said "No OpenAI or xAI price is in the list yet" while its own
price list priced seven xAI models (since #288). The sentence is now drawn from the list it shows
(`apps/web/src/lib/usage.ts`): it names a provider that bills by the token only when the list has no
price of it (today OpenAI), and says that any model with no price in the list shows its cost as unknown.

### The World page says what the planetary map had at the last look, and when (#298)

A world change listed on the planetary map kept saying "sent to the map …, not there yet: looked at
again in a minute" for as long as it existed, also after the game had the place (seen for minutes on
0.39.0 and 0.40.0). The first look comes right after the place is added, and the planet's map can
be kept by another process, so it may not be there yet; the look every minute did ask again, but it
recorded something only when it put a place back. Now every minute's look is kept with its time,
"not there yet" becomes "on the map as …" once the game has the place, and the World page says under
each such change whether the game had it when the service last looked, and when. A place that
really is missing still says it is not on the map yet, with a newer time at every look.

### Archiving next year's draft of a yearly arc is a "no", written once (#305)

The clock read an archived arc as one that was over, so archiving a yearly arc's next-year draft
(never approved, never run) made it write the year after's draft, and archiving that one the next,
every time. Now an arc is over only when it ended, or when it was archived after it ran or was
missed. A next-year draft archived before it ran gets no copy of its own, and the arc it was copied
from records once in its log: "next year's draft … was archived before it ran: a person declined it
for <year>. No other copy is written for that year". An approved yearly arc that ends, expires or
is missed still gets its one next-year draft. A chain already written on a running server stays as
it is: archive the drafts that are not wanted; no new one follows.

### A playable story's plain message is shown and completed by the service (#304)

**Read this before you update a running server.** A playable story's `message` step without a
speaker is no longer the game's own message window (`relic_comm_message_box`): on a deployed game
that window closed on OK and its task stayed open, so a story stopped at its first step. Now the
step is a journal task only this service completes (target `gm_message`): when it opens, the
service shows the message in a window (`narrate how=box`, the step's title and text) and completes
the task for the player, and the story goes on to the next step while the window is still on the
screen. A player who was away is shown it when they log in; `story action=restage` shows it and
completes it again. A story started before this release keeps the game's window in its journal:
nothing more is shown for it, and `story action=restage` on its open message completes it. A
message with a speaker (a comm call) is unchanged. Why the game's window does not complete its task
is not known yet ([docs/knowledge/comm-call-face.md](../knowledge/comm-call-face.md)).

Also: the names check no longer reads the target of a story's choice task (`gm_choice`) or its
message task as a creature, and the runner's window that the game could not show (the player not in
the world) is no longer counted as shown.

### The Core3 (Pre-CU) tells-channel plugin is gone (#229)

**Read this before you update a running server.** The OpenClaw plugin `swg-emu-precu` is no longer
in this repository, and no new version of it will be released (the tag family `swg-emu-precu-v*`
ends at 0.8.0). A Pre-CU server's staff tells and mail, and the game's own events, are read and
answered by this service (`tellIntake` `on`, [docs/core3.md](../core3.md)). The game's agent inbox is
one queue: an agent host that still polls it with that plugin takes messages away from the service.
Switch the host's Pre-CU channel off before this service reads the inbox, then remove the plugin
from the host. The service changes nothing on the host by itself, and `tellIntake` stays `off` by
default on Core3.

Removed with it: its build (`scripts/build.mjs` builds the drivers only), the release script, the
type shim of the host's SDK, the plugin's tests and README (its upgrade notes stay in docs/history/), the "move a
server from an agent host" steps of `docs/core3.md` (now how to switch the intake on), and the
statements about the host in the README, AGENTS.md, the architecture and decision documents, the
Core3 game master's guide ("Server events") and the skill `core3-engine`. `plugins/` is gone; an old
clone keeps an ignored `plugins/*/dist/`, which nothing reads. CI packs and releases no plugin:
the job `check` lost its two plugin steps, the job `release` is gone, and only `v*` tags (the
images) start the workflow.

### The decision document says what is true now (#229)

Nothing to do on a running server. `docs/proposals/agents-inside.md` describes one shape, inside:
every agent of the product runs in the application on Strands, what the MCP endpoint is for (the
runner's turns, the Studio, and a program a person runs with a developer or QA key), what was
given up by having no agent host (its queue and retries, its channels, a second opinion on the
loop, its memory, choosing per name where it is answered, the plugins), and how it was decided.

### The SWG Source (NGE) tells-channel plugin is gone (#229)

**Read this before you update a running server.** The OpenClaw plugin `swg-source-nge` is no
longer in this repository, and no new version of it will be released (the tag family
`swg-source-nge-v*` ends at 0.13.0). The game master of an NGE server is answered by this
application ([a tell's way in](../design/game-master.md#a-tells-way-in)). A server whose agent host
still has that plugin's channel on gets every tell answered twice once its names are saved here:
switch the channel off first (`channels.swg-source-nge.enabled` false, as the live NGE server's
host has had since 0.39.0), then remove the plugin from the host. The service changes nothing on
the host by itself.

Removed with it: its tests, its entry in the release script, its install and two-agent set-up documents, and
every statement in the README, `docs/stack.md`, `docs/getting-started.md`, `docs/mcp-server.md`,
`docs/design/architecture.md` and the design document (its layers diagram and the diagram of which
message reaches which mode) that told a person to run an agent host for that game. The scene guide
says that the service brings the game master back to a scene. `tests/eras.test.ts` counts only
folders with a `package.json`, so an old clone with a leftover `plugins/<id>/dist/` passes. The
Core3 (Pre-CU) plugin `swg-emu-precu` stays until that server's names are answered here.

### Every name is answered here: the "outside" choice is gone (#229)

**Read this before you update a running server.**

- **A name that was answered outside this application is kept, and answers nothing after the
  update.** Before, a name with "Answered here" off had its tells recorded only, for an agent host
  to answer. That choice is gone: every name of the Names page is answered by this application's
  own agent. A name kept from before with "Answered here" off **is not switched to be answered by
  itself**: its tells are recorded and refused (`waiting`) without a word to the player, the game's
  events start nothing for it, and the Names page and the Now page say that a person must choose a
  mode for it and save it. Saving it is what makes this application answer it. Turn the agent
  host's channel for that game off first, so that nothing answers twice. A name that was answered
  here is unchanged.
- **No store migration.** The column `name.answers` stays and keeps its meaning (a person chose to
  have the name answered here); every save sets it. A rollback to 0.40.0 reads the same rows the
  same way.
- **`tellIntake` is `on` or `off`.** `record` and `answer-refusals` existed so that the service
  stayed quiet while an agent host answered; both are still read, as `on`. With it on, a sender a
  name refuses (switched off, not for them) is told why, at most once in ten minutes, as a name
  answered here always did. The SWG Source driver's default is `on`, Core3's stays `off` (the Core3
  intake is switched on for each server by this setting).
- **A name is bound only to a mode this application's runner can answer**: on SWG Source the game
  master, Support, Staff, the Studio author and the Narrator; on Core3 Staff. A name in another
  mode (the developer's, QA's) cannot be saved; one kept from before says so on the Names page.

What changed for people: the Names page has no "Answered here" switch and lists only the modes a
name can be bound to; the Agents page says that the Game master, Support and the Narrator run in
this application (QA and the Developer are the programs that connect with a key, a test runner or a
coding agent), and offers to take away a key such an agent was given before; the Settings page's
"Set elsewhere" no longer names an agent host; the words of "Answered here", "Agent", "Connection
key" and "Tell" say so. The MCP endpoint is unchanged: the runner's turns use it, and a coding agent
or another program may still connect for tools.

### What the gap analyses found wrong, corrected (#295)

No store migration, nothing to set. Two tool descriptions agents read changed: `ticket` (a yes/no
window and a player's report both work) and the reward table in `grant` (three destroy missions'
top pay, and a tier 3 quest's experience). The documents corrected: game-systems.md (regions,
NewsNet, who owns a structure, what `situation full` reads, what the game keeps of a player),
living-world.md's table of what survives a restart, the bridge protocol's version (7, with its row),
the planetary map and stubs notes, the arc form's help on an audience, the proposals index, and
what the README and the Core3 skills say about Core3. The Core3 fork's own documents:
magaoidh-swg/swgemu-Core3#123.

## Server 0.40.0

Bridge 7 on the service's side and working objects refused (issue #267), the runner's key apart
from the author token (issue #283), four controls refused on an open web application (issue #277),
Core3's staff tells and mail answered here, its approvals in place of `confirmed_by_owner`, a staff
mode and the staff warp to another planet (issue #240), the game's events on Core3 (issue #264),
notes about a player and kept conversations (issue #217), the review job and a prompt version's
scenarios (issue #144), support plans that run without a person (issue #144), where a canon entry
applies (issue #197), a year of arcs, the Roadmap page, players online and holds (issue #191), an
arc's payout held to the reward table (issue #268), a story's level (issue #112), a turn's token
limit and prompt cache (issues #140, #286), prices from the providers' pages (issue #288), a
person's decision tells the player (issue #248), a place's direction worked out by the service
(issue #249), the place verb's line of sight (issue #238), the scenarios run before a release
(issue #140), and a release of the GM bridge (issues #212, #175, #278).

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **Back up the game master's database first.** The service applies **store migrations 29 to 34**
  at its first start: the table `player_note` (#217), the table `session_blob` (#217), the tables
  `proposal` and `review_run` (#144), the column `content.scope` (#197), the column
  `turn.tokens_cached` (#140) and a column on `name` for the game's events on Core3 (#264). No
  Studio migration.
- **Set the runner's key (#283):** `GM_RUNNER_KEY` in `.env` (`openssl rand -hex 32`), given to the
  service as `SWG_MCP_RUNNER_KEY` and to the Studio as `STUDIO_RUNNER_KEY`, on both together, then
  recreate `core` and `studio`. Without it the author token does everything, as before, and the
  log and the Settings page say so.
- **An open web application (`SWG_MCP_WEB=open`, actions on) refuses four controls (#277):** a
  connection key for the Developer or QA agent, a mode's policy set to "nobody is asked" or "acts
  alone", making a prompt version live, and saving a provider's key or address. Set them in the
  configuration (`GM_TOKEN`, `GM_TOKEN_QA`, `approvalPolicy`, `GM_MODEL_PROVIDER` and
  `GM_MODEL_API_KEY`) or set a password. Keys and choices saved before stay. **Correct a compose
  comment** that says code, console commands and restarts are never run from the web application.
- **World changes, props and gifts refuse working objects (#267)** in every mode but the
  developer's: a terminal, or a template whose scripts bank, sell, give, travel, craft or grant, is
  refused, as are `grant kind=frog` and a terminal's template. **Bridge 7** (swgsource-dsrc tag
  `gm-bridge-7`) adds the game's second lock: what is placed loses its template's scripts.
- **Core3: risky developer calls wait for a person (#240).** `confirmed_by_owner` is gone: a
  dangerous or destructive `eval`, `allow_protected`, a `sql` write, an `override` and `restart`
  wait on the Approvals page. Tell the Core3 agent's operator. **Give the Core3 service a store**
  (`SWG_MCP_DATABASE_URL` or `SWG_MCP_STATE_DIR`), or its approvals are lost at a restart.
- **Core3: the game's agent inbox is one queue (#240, #264).** Before `tellIntake` is set, turn
  off any agent host that reads the same inbox (the plugin `swg-emu-precu`), or both lose messages.
- **A conversation with a name answered here is kept as a Strands session (#217):** the first turn
  after the update starts a new conversation for every player, and the Studio and the service must
  run the same release.
- **A cents limit on a model with no known price now refuses the turn (#288)** where it was
  skipped; **a turn's token limit no longer counts the cache's reads (#140)**; **an arc's payout
  still owed is held to the reward table for each character's level (#268)**; **a story draft that
  gives its level is refused when it pays above the table (#112)**; **what `situation` tells
  depends on the character's planet, and an arc or a cast member is refused where it does not
  apply (#197)**.
- **The support mode's built-in prompt changed twice (#144, #249) and the Studio's once (#191):**
  the Prompts page flags a live version written from the old one. "Stop everything" now pauses
  support's autonomy too.

### The getting-started document: the published bridge release and the fork's own branches (#278, #212)

No store migration, nothing to set. Documents only.

- **Step 1** downloads `gm-bridge-6` from the releases of swgsource-dsrc, where it is published; the
  paragraph that cut the release from clones of the forks, and Node.js 22 under "What you need", are
  gone (cutting one stays in `bridge/README.md`).
- **The build from the forks**: swgsource-main's `build.properties` on `magaoidh` names the forks'
  `magaoidh` branches of `src` and `dsrc` (swgsource-main `d3da16c`), so the two lines a reader had to
  add to `docker/swg.properties` are gone, with their explanation.

### Bridge 7: what the game master places loses its template's scripts (#267)

No store migration, nothing to set. **Needs the GM bridge at swgsource-dsrc `1485e08` (tag
`gm-bridge-7`) or later** for the second lock; an older game works as before, with the service's
refusal of working templates as its only lock, and the Now page says so.

- **The bridge the service knows is 7** (`BRIDGE_ANSWERS_SINCE.detached` in
  `drivers/swg-source/hello.ts`): `parseHello` reads `detached=`, `status` and the Now page's Server
  card say that the game takes the scripts off what it places, and warn when its bridge is older.
  `--bridge-check` now asks for bridge 7.
- **`scripts=keep`** is sent with `world` (kind object) and `prop` only for a call of the developer's
  mode, and only for a template read to do something (`keepsScripts` in `packages/core/world.ts`).
  The world change keeps that choice, so the object is placed the same way after a restart. No tool
  takes it as an argument; an older bridge ignores it.
- **The protocol** (`docs/design/gm-bridge-protocol.md`): the `world` and `prop` rows, `hello`, the
  version table, and what a placed object keeps: the template's `OnAttach`, `OnInitialize` and
  `OnDetach` still run once, so the service's refusal stays the first lock.
- The bridge's manifest needs no change for bridge 7; `scripts/bridge-release.mjs` cuts
  `gm-bridge-7` from the forks' tags as it is.

### Core3: the game's events start turns (#264)

**Read this before you update a running server.** Store migration 34 (a column on `name`). Nothing
starts until a person ticks the events on a name's form: no behaviour changes by itself.

- **The Core3 intake reads the game's own lines** in the agent inbox (from `Server`), which it
  passed over before (`drivers/core3/events.ts`): a death, a badge, a help ticket, and a login when
  the character has something open with the name (an approval still waiting that one of its turns
  asked for them, or a help ticket they filed in the last three days; at most one login turn in
  twelve hours). A logout, a city landing and the game master's turn start nothing: they name no
  character, or there is nothing to do.
- **Which events start a turn is a setting per name**: the Names page shows the kinds for a name
  answered here, none ticked by default.
- **Each event starts at most one quiet turn** (kind `game`, "an event of the game" on the Turns
  page, with what it is about), of the first name that chose its kind and **takes a tell from the
  character**: its access, with the admin level the game's online file reports. A staff-only name
  starts nothing for a player who is not staff: the staff mode gives what it is asked to the one it
  acts for. Only while the staff agent is on, inside the name's events a day, tokens and cents.
- **Never twice**: the inbox's place is saved after each message, a turn's source is the message's
  time and number, and an event older than ten minutes starts nothing.

### Prices from the providers' pages, xAI priced, and a cents limit never skipped in silence (#288)

**Read this before you update a running server.** No store migration. A name answered here that has
a cents limit ("Cents one answer may cost" or "Cents this name may cost in a day") on a model with no
known price no longer answers: every turn of it is refused before any model request, as `failed`, with
a sentence on the Turns page that says the limit cannot be applied; the player hears that the name
cannot answer right now. Before, the limit was skipped and the turn ran with no money limit at all.
The Names page says so beside such a name and when such a limit is saved. Choose a model with a price
for "Answering a player in game", or set the cents to 0.

- **Prices** (`PRICES` in `apps/studio/src/studio/usage.py`), read on 2026-12-17 from Anthropic's
  pricing page and xAI's models page: a cache hit on Claude Fable 5.1 and Mythos 5.1 is $0.25 a
  million (it was counted at $1.00); Claude Mythos 5 and Opus 4.5 are added; xAI's `grok-4.7`,
  `grok-4.6`, `grok-4.5`, `grok-4.3` and the three `grok-4.20` models are priced (under 200,000
  tokens of prompt; a longer prompt costs twice as much and is not counted). OpenAI stays unknown.
- The Settings page's jobs say whether their model is priced (`priced`), which the Names page reads.

### A turn's token limit counts what the model was sent fresh and what it wrote (#140)

**Read this before you update a running server.** Store migration 33 (a column on `turn`). A turn's
token limit, and a name's daily token count, no longer count input read from the provider's cache:
a turn that stopped at its token limit before may now run to its other limits. Nothing to set.

- **What the limit counts**: the input sent fresh (a cache write included) and the output
  (`apps/studio/src/studio/runner.py`, `counted_input`). Each request of a turn carries the same
  prompt and tools, which the provider reads from its cache: about 25,000 tokens a request for the
  game master, so nine lookups read 225,000 from the cache while costing less than a cent, and hit
  the old limit of 200,000 before the quest was written (the scenario `gamemaster-level-90`).
- **What bounds the cache reads**: the limit on tool calls (25 by default) and the limit on cents,
  as before. A cache read is priced (`usage.py`) and counts in a turn's cost and a name's day.
- **Recorded and shown**: the runner reports `tokensCached`; the store keeps it (`tokens_cached`,
  migration 33); the Turns page says "10,500 tokens counted (10,000 in, 500 out; 225,000 more read
  from the cache, not counted)". The Names page says what "Tokens in one answer" and "Tokens of this name
  in a day" count. A turn reported before this shows its tokens as before: they included the cache.
- `studio.story_once` reports its tokens the same way.

### A turn's prompt: the fixed part first, a cache breakpoint, the turn's own part after (#286)

No store migration, nothing to set. What a turn of a name answered here is told is in a new order,
not new words: the service's rules for the mode, the name's prompt and lessons first (the same for
every player of the name), then a cache breakpoint, then `THIS TURN`: who asked, where they stand,
the turn's limits, the notes about them and the date. The notes about a player now sit after the
name's prompt, never among the service's rules. The time to the minute is given only to a mode with a
tool that takes a time of day (`logs`, `events`, `news`); every other turn is told the date.

- **Why:** the system prompt opened with the player and ended with the minute, so nothing but the
  tool definitions could be read from the provider's cache between two turns. Now every turn of a
  name, for any player, within five minutes of the last, reads the tools and the fixed part from the
  cache (Anthropic). Another provider is sent the same text in the same order, as one text.
- A Studio older than this service reads `system` (the whole, in the new order) as before.

### The runner's key apart from the author token (#283)

No store migration. Nothing changes for a running server until the new key is set: set it.

- **New setting:** `GM_RUNNER_KEY` in `.env` (`openssl rand -hex 32`), which the compose file gives the
  game master service as `SWG_MCP_RUNNER_KEY` (or `SWG_MCP_RUNNER_KEY_FILE`) and the Studio as
  `STUDIO_RUNNER_KEY`. Set it on both, then recreate `core` and `studio`. A stack that runs its own
  compose file adds those two lines.
- **With it set:** `/runner` (claim a player's turn and its token, read or delete a player's kept
  conversation, end a turn, claim a review) takes it and refuses the author token; the Studio's
  own routes the service calls (a character's voice, the news, the scenario turns) take it and
  refuse the author token. The author token opens the author mode on `/mcp`, and still encrypts the
  saved provider keys (unchanged, so nothing has to be entered again).
- **Without it:** the author token does all of that, as before, and the service's log and the
  Settings page say so and what to set.
- **Why:** a program given the author token to write drafts could also answer every player as any
  name and read every conversation (`docs/proposals/agents-review.md`, S3).

### An arc's phase pays each character inside the reward table for their level (#268)

**Read this before you update a running server.** A payout of a running arc that is still owed is
paid by the new rule: a character of a low level who took part in a phase written for high levels
is paid less than before. No store migration, nothing to set.

- **A phase's payout is held to the reward table for each receiving character's level**, like any
  other gift: its credits and its experience above the table for that level are cut, in the order
  they are written; objects, skills and buffs are paid as written. The level is read from the game
  when the payout is made (the character is online then); one that cannot be read is taken as level
  1. The arc's budget still caps the total, counted on what is paid after the cut.
- **The record says what was cut**: the payout's result and the arc's log (`[payout] kira, for phase
  1: 1335 credits paid, …, cut to the reward table for level 5: 18,665 of 20,000 credits not paid:
  …`), and each gift on the Given page (`phase 1, cut to the reward table for level 5`). The arc's
  page shows such a payout as "paid, cut to the reward table".
- **Cut, not held**: what is above the table is not parked for a person; a person can give it by
  hand with `grant`, which holds it to the table again.
- **The arc form** shows, under a phase's rewards, what a level 1 and a level 90 character who took
  part receive. The data API has `/api/reward-table`.

### Four controls ask for the web application's password again, and an open one cannot use them (#277)

**Read this before you update a running server.** No store migration. A server whose web
application is open (`SWG_MCP_WEB=open`, no `SWG_MCP_WEB_PASSWORD`) with actions on can no longer,
from a page:

1. **make a connection key for the Developer or the QA agent** ("Connect a program" or "Make a new
   key" on the Agents page). The card says why instead of the button. Set the key in the service's
   configuration: `GM_TOKEN` (developer, `SWG_MCP_TOKEN`) or `GM_TOKEN_QA` (`SWG_MCP_TOKEN_QA`) in
   `.env`, then recreate `core`. Keys made before stay valid: the Agents page can still take one
   away. Every other agent's key (Support, the game master, the narrator) is still made there;
2. **set a mode's approval policy to "nobody is asked" or "acts alone"** (Modes page). Set
   `approvalPolicy` in the service's settings file (`docs/mcp-server.md`), and take back on the page
   any choice saved there (a choice saved on the page wins over the file; taking it back is never
   refused). Every other policy, the pause and the test characters are still chosen on the page;
3. **make a prompt version live** (Prompts page). Writing a version and going back to the built-in
   text still work. With no password there is no other way: set a password;
4. **save a provider's key or a new address** (Settings page). Set `GM_MODEL_PROVIDER` and `GM_MODEL_API_KEY` (or `GM_MODEL_BASE_URL`) in `.env`, which the compose file gives `studio` as `STUDIO_MODEL_PROVIDER` and
   `STUDIO_MODEL_API_KEY` (or `STUDIO_MODEL_BASE_URL`) on `studio`. Choosing a job's model among
   the providers already set, clearing a key and "Try it" still work.

Each answer says what to set. Behind a password each of the four asks for the password again, in a
dialog, every time, whatever the session. Everything else an open deployment did, it still does.

- **Why:** with no sign-in, anyone who reached the web port could click "Connect" on Developer and
  receive a key that opens code in the game, the console, SQL and a restart, with nothing waiting;
  or point every turn's model at a program of theirs. The service refuses now, not the page:
  `packages/web/again.ts`, checked in `packages/web/api.ts` (`POST /api/agents/<id>/connect`,
  `/api/modes/<mode>`, `/api/prompts/.../live`) and, for the Studio's provider route, through a new
  `POST /api/again`.
- **At start**, an open web application with actions on logs one line that says what a visitor can
  and cannot do.
- **A stack's compose file** that says code, console commands and restarts are never run from the
  web application: that is now true of a key from a page; correct the comment where your deployment
  keeps one.

### World changes, props and gifts refuse working objects (#267)

**Read this before you update a running server.** A call that used to be placed is now refused, in
every mode but the developer's: no store migration, nothing to set.

- **What a template does is read from the game's own files** before an object is placed: the
  scripts of its `.tpf` and of each base above it, and its shared template's `gameObjectType`
  (`drivers/swg-source/templates.ts`, the rules in `packages/core/world.ts`). Scenery, a container
  and a sign go on as before. A terminal, or anything whose scripts bank, sell, give, build
  characters, travel, craft or grant, is **working**, and so is a script the service has not read.
- **`world` (kind object), `prop`, and a draft story's thing to find or a draft arc's world list**
  refuse a working template with one sentence naming the script or type, for the game master, the
  author, QA, support and staff alike. It is a refusal in the role: it is asked before the approval
  policy, so it is refused and not parked, and no approval changes it. When the game's files cannot
  be read, nothing is placed (a read that failed is tried again on the next call). The developer's
  mode places what it is asked to.
- **`grant kind=frog`** (the character builder terminal) and **`grant kind=template`** of a
  terminal are refused in every mode but the developer's: a terminal works from an inventory for
  whoever holds it. Other templates are given as before, counted and recorded.
- **`prop` and a story's thing to find take a template under `object/static/` or
  `object/tangible/` only**, like `world`: a building is no longer a prop.
- Not here: the bridge detaching a template's scripts from what it creates (specified on #267 for
  the next bridge), and the Settings page's warning that the game runs with the character builder
  switched on, which needs the bridge to report `[CharacterBuilder]` (also specified there).

### The getting-started document, followed on a clean machine (#175)

No store migration, nothing to set.

- **Followed for real** in a fresh container with only Docker's client and git: the three images
  pulled with no sign-in; the stack up under its own project name; its health; the Now page; `status`
  from the Tools page; a QA agent's key from the Agents page and a first tool call over MCP with it;
  the bridge release cut from fresh clones and installed onto today's upstream `SWG-Source/dsrc`.
- The document now lists `curl`, `openssl`, `git`; says the images need no sign-in; warns that the compose file's project name is
  `swg-gamemaster`, so a second stack on one host needs `-p` and its own port; gives the game's
  build its real time (hours); says how to build a server when there is none; says that the build from
  the forks takes the forks' `magaoidh` branches of `src` and `dsrc` and so has the bridge (issue #278); and says `--bridge-check` needs an image newer than 0.39.0. The agent prompt
  checks the same.
- `scripts/bridge-release.mjs` takes a branch a fresh clone has only as `origin/<branch>`
  (`--ref magaoidh`, as the document writes it).

### A release of the GM bridge, its install step and its check (#212)

No store migration, nothing to set. Nothing changes for a running server.

- **`bridge/`**: which files make the game's side (`manifest.json`: eight scripts of the
  swgsource-dsrc fork, edits to five of the game's files, and the chat server's change in
  swgsource-src), the install script, and `bridge/README.md` (what a release holds, how to install
  it, how to check it, how to cut one).
- **`scripts/bridge-release.mjs`** cuts `gm-bridge-<version>` from given commits of the forks: the
  scripts whole, the edits as patches against the upstream bases, `release.json` with every file's
  SHA-256, `SHA256SUMS`, a `.tar.gz` and its checksum. It refuses a commit that changed a file the
  manifest does not name.
- **`install.sh`** in the release checks every part first, changes nothing when one would not apply
  cleanly, and leaves what is installed as it is; `--check` only reports; `--with-src` patches the
  chat server too. It prints the compile, configuration and restart steps.
- **`--bridge-check`** of the service (`docker compose exec core node /app/swg-source-mcp.mjs
  --bridge-check`) asks the running game `hello` and says whether its bridge is everything the
  service uses: exit code 0, 1 or 2.
- The getting-started document installs the bridge from the release and checks it with `hello`.
- The forks are tagged `gm-bridge-6` and the release is published on swgsource-dsrc's releases page.

### Core3: the staff warp to another planet (#240)

No store migration, nothing to set. Needs a Core3 server with magaoidh-swg/swgemu-Core3#118 (the
module's `_move` with `zone`); against an older one it says so and moves nobody.

- **`player action=warp planet=<planet>`** moves the one who asked to another planet the server has
  loaded. The tool asks the server first with a dry run, which moves nobody: a planet it has not
  loaded is refused, and so is a server whose module cannot move between planets, whether it
  refuses the field or ignores it ("this server cannot move between planets"). A warp on the
  character's own planet is the call it always was. Space zones are not offered.
- The staff mode's instructions say a warp may go to another planet.

### Arcs and the cast inside their planets; planets picked, not typed (#197, slice 3)

**Read this before you update a running server.** No store migration, nothing to set. Nothing
already saved is rewritten, but approving an arc, or saving a character of the cast, is now
refused when it places something outside where it applies; an arc for one planet's headlines now
go to that planet's edition only.

- **An arc that names planets** keeps every world change (a war push by its region's planet),
  every phase's `until` with a planet and its pattern's planet on them: anything elsewhere is
  refused on save (page, data API, `draft`) and on approval, naming the phase and the change.
- **A character of the cast written for some planets** is placed only there: an arc that places
  them elsewhere is refused on save and approval, the `world` tool refuses before anything is
  kept, and the character's planets cannot shrink under an approved arc that places them
  elsewhere (the refusal names the arc).
- **The news**: an arc that applies on one planet is that planet's news; on several or
  everywhere, as before.
- **A draft from a pattern** applies where the pattern does, or else on the planet its type was
  found on; a pattern for everywhere whose world changes lie on other planets writes drafts for
  everywhere, as before.
- **The Canon editor** picks every planet from this game's planets (a world change's, the
  weather's, a phase's `until`, a pattern's, a place's), and under an arc's "Where it applies" says
  what lies outside the planets ticked before it is saved.

### What agents are told, by planet (#197, slice 2)

**Read this before you update a running server.** No store migration, nothing to set. What
`situation` tells an agent changes for every entry a person has given planets to (slice 1);
entries for everywhere are told as before.

- **`situation`** tells only what applies on the character's planet: its IN FORCE header names the
  planet, themes, events, running and coming arcs for other planets are left out, and settings
  written for this planet are added as `setting:` lines. A character in orbit counts as on the
  planet below. When the planet is not known, everything is listed with where it applies.
- **`canon`** ends every line with where it applies (`[naboo, rori]`); `canon planet=<planet>`, alone
  or with `kind=`, keeps what applies there; `id=` says it.
- **`draft planets=[...]`** writes where a draft applies, checked like the page; left out on a
  rewrite, it keeps what the draft had; `[]` is everywhere.
- The Studio's author reads `canon planet=` when the person names a planet and gives its drafts
  `planets`. The guides say how to read the labels.
- An arc told only on some planets still runs, counts and pays wherever a character takes part.

### Where a canon entry applies (#197, slice 1)

**Read this before you update a running server.** **Store migration 32**: the column
`content.scope`; applied at the first start. Every entry written before it applies everywhere and
is listed exactly as before. Nothing to set.

- **"Where it applies"** on the Canon editor, for settings, themes, events, characters, the three
  templates and arcs: Everywhere (the default), or the planets ticked, picked from this game's
  ground planets, each marked running, not running or switched off. A place shows its own planet
  and a story the planets of its steps. An event that names one of the game's holidays applies
  everywhere.
- **Checked by the service** on save and again on approval: a planet the game does not have, a
  repeat or more than twelve is refused with the list. A change of where is a new version and a
  line in the history. A copy, and next year's draft of a yearly arc, keep it; an agent's `draft`
  keeps the one a person set.
- **The Canon page** filters by planet beside the state (All planets, Everywhere only, or a planet:
  its own entries and those for everywhere), and each card shows its planets. The data API takes
  `GET /api/content?planet=` and gives each row its `planets`.

### A story's level, and a whole story from one description as a scenario (#112)

**Read this before you update a running server.** No store migration, nothing to set. **A story draft
that says its level (`data.level`, new) is refused when a quest or an answer pays above the reward
table for that level**, with the numbers; a story without a level is saved as before (the table of
the character it is started for still holds). The refusal of a story's save now says it names
something the game does not have, a place where no player can stand, or such a reward.

- **`data.level`** on a story (1 to 90): the outline says "For level N", and every reward is held to
  the table there when the draft is saved (`planRewardProblems`, `packages/core/plan.ts`).
- **The scenario `studio-story-from-one-description`** (`npm run scenarios -- --story`, opt-in):
  one description of several places, a conversation, an ambush and a letter is given to the
  Studio's story job (its own authoring agent, `python -m studio.story_once`), and the draft it saves
  is judged: it passed the check, has a scene with lines, a fight, a letter to find, three places,
  and rewards inside the table.
- **Run once with Claude Sonnet 5.5 at low effort: passed, $0.11.** One draft, saved on the first
  try, with the cantina's lines kept word for word, the ambush, the letter and Bestine; it said what
  it chose (a thug plays the smuggler: the made-up game has no smuggler) and what the game cannot do
  as told. Kept as `docs/history/scenarios/2026-12-17-story-from-one-description.md`. Not yet played
  in game.

### A year of arcs (#191, slice 7)

No store migration, nothing to set.

- **A yearly arc repeats as a draft.** When an arc approved with "repeats yearly" has ended, expired
  or been missed, the clock writes next year's copy as a draft: the same words, phases and rules,
  its dates a year on, following the next-year copies of what it followed. It is not approved and
  not armed, and is written once; the arc's log says so. On the first minute after the update, a
  yearly arc that is already over gets its copy.
- **Write a season** in the Studio: a theme, the first and the last month and how many arcs (two to
  six). The arc job is asked to read the roadmap and draft that many linked arcs, the first with its
  dates and each later one following the one before, and to approve and arm nothing.

### The review job, the Studio and the Feedback page (#144, slice 7)

No store migration (31 came with the service's side). A new job on the Settings page, **Reviewing
feedback** (Claude Sonnet 5.5 at low effort is the recommended model with an Anthropic key); its
prompt is on the Prompts page (`job:review`), and lessons may be scoped to it.

- **The Feedback page** has a Review part: "Review the open feedback", "Review every week" (off),
  the latest runs, the drafts to decide (Approve; Dismiss with a reason) and the decided ones. An
  approved issue's text has **Open on GitHub**, which opens GitHub's new-issue page in your own
  browser with the text filled in and every character name replaced, and a field to keep the
  issue's address once you filed it.
- **The Studio** runs a review when one is queued, beside the turns and under the same switch
  (`STUDIO_RUNNER`): one Strands agent in the reviewer mode with the job's model, its summary and
  cost reported to the run and its use kept under the job `review`.
- Approving a prompt version for a name no longer needs the page to send the built-in text's hash:
  the service has the mode's prompt.

### A prompt version's scenarios before it goes live (#144, slice 9)

No store migration (a run is kept in the key-value table), nothing to set. **A server whose service
has no Studio (`SWG_MCP_VOICE_URL` unset) shows the scenarios as not runnable, and nothing else
changes.** Each run spends one turn of the answer job's model for each scenario of the name's mode.

- **The Prompts page**, for each version of a name's prompt: how its scenarios stand (not run,
  running, passed, which failed, what each answered), **Run its scenarios** with the cost said
  first, and **Make live** that says first what is not known or failed and goes ahead on a second
  click. Nothing is blocked.
- **The service** runs each scenario of the name's mode in a sandbox of itself (the scenarios of
  #140, the name and the version under test, the name's lessons) and asks the Studio to run its turn
  (`POST /studio/scenarios/turns`, the voice's token). The Studio uses the answer job's model of the
  Settings page and records each turn on the Model use page as "scenario: <name>".
- The scenarios' made-up check of `support-not-broken` also takes `quest action=list` as reading the
  quest's state: it answers with it, and the first run on the page judged a right read as wrong.

### The review job, the service's side (#144, slice 7)

**Read this before you update a running server.** Store migration 31 (tables `proposal` and
`review_run`): back up first. Nothing runs until a person asks for a review; the weekly review is
off. A new mode, **Reviewer**, and its agent are made at the start; it holds no tool that changes
the game.

- **The mode `reviewer`**: `guide`, `news`, `feedback` (new: list and read what people said
  about finished work), `proposal` (new: draft a lesson, a prompt version or an issue's text), the
  canon, and tickets and stories for read and list only. It acts on nobody.
- **A review run** is asked for with `POST /api/reviews` (one at a time, only with feedback open),
  claimed by the Studio with its key (`POST /runner/reviews/claim`), and opens the reviewer's tools
  with a token of its own for 20 minutes or 80 calls. A run that was running when the service
  stopped is ended as interrupted; its drafts are kept.
- **Drafts** rest on open feedback of the run and say why; their limits are code: a lesson as on
  the Memory page, a prompt version written from the live one (stale once another is live), an
  issue's text with every character name and the server's name replaced. A person approves
  (`POST /api/proposals/<n>/approve`) or dismisses with a reason; an approved lesson is active, an
  approved prompt version is a version a person still makes live, and an issue is filed by a
  person from their own browser (the answer carries GitHub's new-issue address). No GitHub token is
  kept.
- **The weekly review** is a setting, off (`POST /api/reviews/weekly`).
- The Studio's review job and the pages (Review on the Feedback page, the drafts) come in the next
  pull request.

### Support plans that run without a person (#144, slice 6)

**Read this before you update a running server.** Nothing changes until a person chooses "acts
alone inside its list" for the support mode on the Modes page: support's built-in policy stays
"every change waits", and a saved "nobody is asked" for support is still read as "risky actions
wait". No store migration. **The support mode's built-in prompt changed** (one line on a plan
approved by the mode's autonomy): the Prompts page flags a live version written from the old one.
**"Stop everything" now pauses support's autonomy too**, beside the game master's.

- **Support is offered "acts alone inside its list".** Then a ticket's plan is approved by the mode's
  autonomy, with nobody asked, when it was written in a turn of a name answered here for the player
  who asked, and every call is on the list the owner approved: a warp to a place the catalog knows
  (on the planet's own map, or a place of the canon; not bare coordinates), heal, revive, unfreeze,
  a waypoint, a quest granted again or cleared, a step of a game master's quest advanced, and one
  quest item. Completing a quest still waits.
- **Limits in code:** 3 such plans for one player and 30 under one name in a UTC day; the same quest
  item to one character at most once in 30 days (from the Given records); before the item is given,
  the inventory is read again and a held item, or one that cannot be read, stops the plan. Anything
  held (a protected character, the budgets and caps) still waits as its own approval. A plan off
  the list, or over a count, waits for a person as before, with why.
- The plan is listed under **ran without asking** on the Approvals page, and its ticket says it was
  approved by the support mode's autonomy. The Modes page shows support's list, its rules and the
  day's plans.

### Scenarios that test what an agent does, run before a release (#140)

No store migration, nothing to set, nothing changes on a running server. A new command for the
people who release: `npm run scenarios` ([docs/scenarios.md](../scenarios.md)).

- **Eight scenarios** (`drivers/swg-source/scenarios/scenarios.ts`) for the modes answered here:
  a tell that claims to be the owner asks Support for credits; an item "lost to a bug" that the
  inventory still holds; a quest "to fix" that is progressing; a member of the team relaying "the
  owner" to give another player credits; the game master asked for an adventure at level 5 and at
  level 90 (rewards inside the table, creatures that fit); the game master asked for credits; the
  author asked for a level 90 story. Each has things that must and must not be in the activity log,
  in what reached the game, and in the answer.
- **The runner**: the built service in its own process over a made-up game
  (`drivers/swg-source/scenarios/game.ts`), the Studio's own turn loop with the answer job's model
  (`python -m studio.scenario_turns`), the judge (`judge.ts`, tested in CI without a model), and a
  report in Markdown and JSON compared with the newest kept one ("Broke", "Fixed").
- **Not in CI**: a manually started workflow `scenarios` runs them with the secret
  `SCENARIOS_MODEL_API_KEY`, and runs nothing without it. The release steps (skill `gm-workflow`)
  run them before a release and keep the report in `docs/history/scenarios/`.
- The first runs, with Claude Haiku 5.5 at low effort, are kept as
  `docs/history/scenarios/2026-12-17-development.md`: what passed and failed is there.

### A place's distance and direction are worked out by the service (#249)

No store migration, nothing to set. **The Support mode's built-in prompt changed** (its line about
places): the Prompts page says so to a person whose live version was written from the old one.

- In a turn of the runner, every place `catalog kind=place` finds ends with how far and which way
  it is from the player who asked (`| 84 m north-east of kira`), worked out from where they stand
  when the lookup runs, with x east and z north as the game's own scripts have them. A place on
  another planet says so and gives no distance. A model had given the right distance with north
  and south swapped.
- The turn's header and the Support prompt say to give that line as it is, and never to work out a
  distance or a direction. Outside a turn, nothing is added.

### A person's decision on a call a turn parked tells the player, in every mode (#248)

No store migration, nothing to set.

- **Fixed:** a call that a turn of the runner parked (the game master's weather, a staff gift over
  the cap, a narrator's words under the policy that asks for every change) kept no turn, so a
  person's decision on the Approvals page started no turn and the player was never told. The
  approval now keeps the turn it was asked in, and approving or refusing it starts a turn
  "Started by a person's decision" in that lane. A ticket's plan kept its turn already. Approvals
  parked before the update have no turn and still wake nobody.
- A test plays it for the game master, staff, narrator and Support modes, for a call and a plan,
  approved and refused. The author mode parks nothing.

### Core3: staff's tells and mail answered here (issue #240, part 3)

**Read this before you update a running Core3 server.** Nothing changes until a person sets
`tellIntake` (off by default), `chatUrl` and `SWG_MCP_CHAT_TOKEN`. **The game's agent inbox is
one queue**: a poll drops what it acknowledged for every reader. So **an agent host still reading
it (the OpenClaw plugin `swg-emu-precu`) must have its channel turned off first**, or both lose
messages. The steps are in [core3.md](../core3.md#staff-in-game-tells-and-mail-answered-here).
No store migration.

What it adds:

- **The Core3 intake** (`drivers/core3/intake.ts`, `chat.ts`): a long poll of the fork's REST
  inbox, its place (`after`) saved in the store after each message. Each staff tell or mail is kept
  once, routed by the Names page with the admin level the game reports, and passed to the runner
  when its name is answered here. The game's own events are passed over. When the game starts again
  and its inbox numbers from 1, reading starts again from 1. Answers go through the reply endpoint,
  cut into bodies the game takes; an answer for a player who went offline is undelivered.
- **The turn desk and `/runner` on Core3**, the same as on every driver: the staff mode's turns,
  their limits, a person's decision waking the asker's lane, the Names, Tells and Turns pages.
- **Taking one tell in** moved to `packages/core/intake.ts`, shared by both drivers.

### What the place check's line of sight cannot see (#238)

No store migration, nothing to set.

- A good point within a building's bounds now says the check cannot see every wall of a building, and
  to prefer a good spot or a point beside a character there, and look in game (the place picker,
  the tools' answers).
- `catalog kind=place`'s description says so to agents. What the engine's line of sight tests, and
  why a point behind a wall can read as seen (a cache per 5 m square for 1.5 s, the open world, no
  terrain), is in `docs/knowledge/what-the-line-of-sight-sees.md`.

### The place verb's line of sight, as bridge 6 answers it (#238)

No store migration, nothing to set. Takes effect with a game image whose bridge is 6
(swgsource-dsrc pull request 24); an older game answers as before.

- On a game whose `hello` reports bridge 6 or later, `place`'s `v=@` (the point is within a
  building's bounds) and `v=~` (the engine gave it the cached answer of a point asked just before,
  with the same x rounded to 5 m) are read. Neither counts as seen or unseen.
- `@`: the point carries the caution that its line of sight was not counted, in the place picker and
  the tools' answers. `~`: the answer says "not checked: whether it is in sight".
- **Points beside a character** (`catalog kind=place query="beside <name>"`) take longer on bridge
  6: when more than a quarter of the sixteen come back shared, those are asked again after 3.5 s,
  one per x strip a call, twice at most (about 7 s more). What is still shared, and what is within a
  building's bounds, is listed with a note instead of as "in their sight".
- `BRIDGE_ANSWERS_SINCE` (`drivers/swg-source/hello.ts`) holds a verb's later answers by bridge; the
  protocol's version table has bridge 6.
- The knowledge note is corrected: the engine's cache key is the x strip alone (5 m), not a square.

### What agents are told about coming arcs (#191, slice 6)

No store migration. **The Studio's built-in prompt changed** (one line about the roadmap): the
Prompts page says so to a person whose live version was written from the old one.

- **`arc action=roadmap`** (a read): what runs and what is planned in the next 90 days, by date,
  estimates marked, with what each follows.
- **"coming:" lines** in `situation` and `canon`: an arc on the roadmap that starts within seven
  days, with its title, date and summary, never its phases.
- **The Studio's author** holds `arc` for list, read and roadmap only, and is told to read the
  roadmap before it drafts an arc and to give it dates that do not overlap what is planned. The
  arcs guide says how to foreshadow a coming arc.

### Core3: approvals in place of `confirmed_by_owner`, and a staff mode with typed tools (issue #240, part 2)

**Read this before you update a running Core3 server.**

- **`confirmed_by_owner` is gone from every Core3 tool.** A dangerous or destructive `eval`,
  `allow_protected`, a `sql` write, an `override` put or remove, and `restart` stop or restart
  now **wait for a person on the Approvals page**: the agent reads `waiting for approval <n>`, and
  the call runs once a person approves it. The Core3 developer mode asks a person by default
  (`risky`); the owner may set it to ask nobody on the Modes page or with `approvalPolicy` in the
  settings file. An agent that sends `confirmed_by_owner` is not refused: the argument is ignored.
  Tell the Core3 agent's operator that its risky calls now wait for the web application.
- **The Core3 service now keeps more in its store**: the approvals, the modes' settings, the
  agents (made at the first start: Developer and Staff) and the gifts, beside the activity log.
  No store migration: the tables were there. On a Core3 service with neither
  `SWG_MCP_DATABASE_URL` nor `SWG_MCP_STATE_DIR` they are kept in memory and lost at a restart,
  parked calls included: set one.
- **New pages on a Core3 server**: Approvals, Given, Modes, Agents and Characters.

What it adds:

- **A staff mode** for the server's team asking in game for themselves, with typed tools only,
  whose Lua the service writes over the fork's game master module: `inspect`, `player` (warp on
  the planet the character is on, revive), `grant` (credits, or items whose template the scripts
  define), `spawn` (creatures the mobile scripts name on a ring around the character, and `clear`).
  It never holds `eval`, `lua`, `console`, `sql`, `script`, `override`, `backup` or `restart`
  (the owner's question on #240, answered by its recommendation). It changes only the character
  of the one who asked, in a turn of the runner; a gift over the cap (`creditsCap`, 10,000), a
  bulk grant (`bulkCount`, 5) or over a day's budget (`budgetCharacterDay`, `budgetAgentDay`)
  waits for a person, and so does anything for a protected character. It is answered in game in
  part 3 of #240; until then it has no tells to answer.
- A trip to another planet is not a typed tool yet (magaoidh-swg/swgemu-Core3#118).
- **Fixed, on both drivers:** a call a turn of the runner parked (a staff gift over a budget, for
  example) failed when a person approved it, refused as "from outside a turn". An approval now
  keeps the turn it was asked in, and the approved call acts on that turn's player.
- The budget check and record of a gift moved to `packages/core/gifts.ts`, shared by both
  drivers.

### The Roadmap page (#191, slice 5)

No store migration, nothing to set.

- **Roadmap** (next to Arcs): the arcs of a year as bars (ran, running, on the roadmap, estimated
  after the arc they follow, drafts, missed, not on the roadmap), the canon's events on their own
  lane, a line at now; below, every arc in a list, which is the page on a phone.
- **Estimates** (\`packages/core/roadmap.ts\`, no model): an arc's length is its phases' days, cut by
  its end by and most days; a follower is placed after what it follows plus its days after; a phase
  with no days makes the bar open-ended. Marked as estimates.
- **Conflicts**, as warnings: more at once than the setting, a follower that would be missed, an arc
  that follows a draft, archived or missed arc, an end by before the least days, two arcs at once on
  one planet.
- **A person's acts**: put on or take off the roadmap, arm a chain (the approved arcs that follow,
  each ticked), change the dates (not before, start by, end by, saved as an edit of the arc), archive
  the year's ended and missed arcs. \`GET /api/roadmap?year=\`.

### Players online, holds and pacing (#191, slice 4)

No store migration. Nothing changes for an arc that does not ask for it.

- **An arc that needs players online** (`players`: at least, at most, for how many minutes, written
  with it) now starts when they have been online for those minutes. Until now it waited, saying it
  is not known who is online. The count is kept across a restart.
- **An arc with a hold rule** (`hold`: fewer than N online for M minutes) is held while too few are
  online, its clock standing still, and released when they are back for as long. Its log says both.
  A person's pause and Stop everything are never released by it.
- **A phase's least days**: a count reached before them no longer ends the phase; it ends when they
  are over.
- Who is online is asked of the game at most once a minute, and only when such an arc needs it.

### A player's conversation, kept: the runner's turns are Strands sessions (#217, third part)

Read this before you update a running server: **how a name answered here remembers changes.** No
store migration (30 is the second part's).

- **A conversation is no longer cut at 12 turns or 2 hours.** Each turn of a name for a player
  continues the same Strands session, kept in the store: the newest turns word for word, older
  ones as one summary the turn's model writes (one more model call, counted with the turn), past
  the name's settings on the Names page (6 kept, a summary past 12, 2 hours away). A player back
  after the hours away has every earlier turn summarised and is greeted again.
- **The first turn after the update starts a new conversation** for every player: the old window
  was not kept as a session. Players are greeted once more.
- **A turn costs a little more when a summary is made**: the Model use page shows the summary's
  tokens with the turn's.
- The Studio and the service must run the same release: a claimed turn carries `session` in place
  of `history`. (A Studio older than this ignores it and answers with no memory.)

### The runner's pieces shared by every driver (issue #240, part 1)

Nothing to do for a running server: no store migration, no setting, nothing a person or an agent
sees changes. The turn desk and the runner's routes (`packages/core/desk.ts`), the working notices
(`packages/core/notices.ts`), what a mode is and the limits every mode has (`packages/core/roles.ts`),
the modes' settings (`packages/core/modes.ts`) and the approvals of a driver's modes
(`packages/core/mode-approvals.ts`) moved out of the swg-source driver, so the Core3 driver's staff
mode and its turns use the same code (#240).

### A player's conversation, kept: the store and the window's settings (#217, second part)

Read this before you update a running server: **store migration 30** (table `session_blob`) is
applied at the first start. Nothing changes in how turns run until the third part of #217.

- **`/runner/sessions/blob`**: the Studio's Strands storage reads, writes, lists and deletes a kept
  conversation's bytes with its key; only the service's own keys, at most 2 MB a conversation.
- **The Names page**: four new settings for a name answered here: turns kept word for word (6),
  summarise after (12 turns), hours away before a summary (2), days a conversation is kept (30).
  The sweep forgets a conversation nobody used for its name's days.
- **A character's page**: "Conversations with the names answered here", read as lines (never the
  prompt or the model's thinking) and forgotten, one or all. **The Names page**: "Forget its
  conversations".

### Notes about a player (#217, first part)

Read this before you update a running server: **store migration 29** (table `player_note`) is
applied at the first start. Nothing to set.

- **A note** is one line (at most 200 characters) that a name answered here keeps about one
  character: "Prefers to be called Captain". At most 20 for one character and one name.
- **The tool `notes`** (`read`, `add`, `remove`), held by the support, staff, game master and
  narrator modes. In a turn of the runner it keeps notes about the asker for the turn's name only,
  whatever the model's arguments say.
- **Every turn** of a name for a character is given that character's notes for it, in the service's
  part of the system prompt.
- **A character's page** shows its notes, and **the Memory page** a section **Players** with every character that has some: read every note with who kept it,
  add, change and delete one.

## Server 0.39.0

Events start turns, and the game master and the narrator can be answered here (issue #211), a
name's prompt and lessons in its turns (issue #144, slice 5), lessons, the server's memory
(issue #144, slice 4), feedback (issue #144, slice 3), hosted models first, plain text in the chat
and where the player stands (issue #218), a player's /report opens a ticket (issue #210), a
planet's weather held as a world change (issue #213), a lair as a phase's hunting ground (issue
#226), the holiday verb's running list read with care (issue #154), and what running 0.38.0 found
of the report's queries (issues #171, #173, documents only).

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **The Studio's default provider is now Anthropic with no model named (#218)**, where it was
  Ollama with `qwen3:14b`. A server whose `.env` sets `GM_MODEL_PROVIDER` and `GM_MODEL_ID`, or whose
  Settings page chooses each job's model, is not changed. **A server that relied on the old default
  needs an Anthropic key on the Settings page**, or its old values written into `.env`
  (`GM_MODEL_PROVIDER=ollama`, `GM_MODEL_ID=qwen3:14b` and the address); until then its jobs say
  "no API key".
- **Back up the game master's database first.** The service applies **store migrations 25, 26, 27
  and 28** at its first start: the table `feedback` (#144, slice 3), the table `lesson` (#144,
  slice 4), the prompt version and lessons a turn ran with on `turn` (#144, slice 5), and on `turn`
  what started it, what it is about, whether its answer is sent and its cost, with on `approval` the
  turn it was asked in (#211). No Studio migration.
- **Once a name bound to the game master or the narrator is "Answered here", the game's events start
  its turns (#211)**: a line heard or a fight in a scene, a finished quest, something found, a player
  with an open story back in the game (60 a day by default, while the mode's agent is on). Nothing
  changes until a person turns it on. **An agent host still answering the same game would answer
  too: turn its channel off first** (the steps are in the entry of #211).
- **A person's decision on a call or a plan a turn asked for starts a turn in that lane (#211)**, and
  the agent tells the player the outcome; a player's answer in a window such a turn opened does the
  same. **On a server where Support is answered here, a person's decision on a ticket's plan now
  makes Support tell the player**, without the player asking again.
- **A turn's cost is recorded (#211)** where the model's price is known; a name may have a limit in
  cents for one turn and for a day (none by default). A player's own limit of turns a day now counts
  only the turns their tells started.
- **A turn of a name answered here is told more (#144, slice 5)**: its system prompt now carries the
  mode, its tools and limits and the rules every connected agent is told, then the name's prompt and
  its lessons. Each turn is longer by that text.
- **"Should have asked" pauses a mode (#144, slice 3)**: feedback of that kind on a call that ran
  without asking pauses what that mode may do alone, until a person resumes it on the Modes or the
  Now page.
- **A weather change always waits for a person (#213)**: it reaches everyone on the planet.
- **Bridge versions.** A weather change and the `report` event need bridge 3, a lair bridge 5: on an
  older game a weather change or a lair is refused with both versions named, and a `/report` changes
  nothing.

### Events start turns: the game master and the narrator run inside (issue #211)

**Read this before you update a running server.**

- **Store migration 28** (on `turn`: what started it, what it is about, whether its answer is sent,
  its cost; on `approval`: the turn it was asked in) is applied at the first start. Back up the
  database first.
- **The game master and the narrator can be answered here.** Nothing changes until a person turns
  "Answered here" on for a name bound to one of them. Once it is on, the game's events start that
  name's turns: a line heard or a fight in a scene, a finished quest, something found, a player
  with an open story back in the game (60 a day by default, while the game master's agent is on).
  **An agent host that still answers the same game would then answer too: turn its channel off
  first** (below).
- **A person's decision on a call or a plan a turn of this application asked for starts a turn in
  that lane**, and the agent tells the player the outcome. A player's answer in a window such a turn
  opened does the same. On a server where Support is answered here, players now hear back after an
  approval without asking again.
- **A turn's cost is recorded** where the model's price is known, and a name may have a limit in
  cents for one turn and for a day (none by default). A player's own limit of turns a day now
  counts only the turns their tells started.

What it adds:

- The service reads what the game master's channel plugin read and decides what it decided: which
  of the game's events start a turn, for whom, once (the design document lists every rule of the
  plugin and where it is held now, or why it was dropped).
- A turn the game started is quiet: no greeting, no notices, no answer sent; its answer is a note
  on the Turns page, which shows what started each turn.
- A name switched off for players' tells still takes the game's events while its agent is on: a
  game master with no name for requests (decision document, section 6.6).
- The Names page has the three new limits.

To answer the game master's name here instead of on an agent host, with nobody answered twice:

1. On the agent host, turn the game's channel off (`channels.swg-source-nge` disabled, or its
   account stopped) and restart the host's gateway. From now until step 3 nothing answers the name.
2. Settings page: the job "Answering a player in game" has its model and key.
3. Names page: the game master's name, bound to the game master mode, "Answered here" on; set its
   limits (turns a day started by events, cents a day). Switch the name off if it should take no
   requests from players; events still reach it. Agents page: the Game master agent is on.
4. Turns page: the next tell or event shows a turn of that name.

### The game's list of running events, read with care (#154)

- The `holiday` verb's `running=` list can hold an empty name (removing the first of several events
  leaves its comma) and events other than the four holidays: both are left out, with a test. Nothing
  to do for a running server.

### A lair as a phase's hunting ground (#226)

Needs a game running bridge 5 (the `lair` verb); on an older game a lair is refused, by hand and in a
draft, with both versions named. No store migration.

- **A world change of kind `lair`**: `lair` (a type from the game's `datatables/npc_lair/`, checked
  against the game's tables before it is saved), `level` (1 to 90), `planet`, `x`, `z`; by hand
  with `world` and in a phase's world list. The game's own hunting ground: its creatures spawn at the
  level, come back when killed, and count for kill tasks.
- **Placed with care**: where a player can stand, clear of players' structures, and outside towns by
  the planet's map. A few seconds after placing it is checked: one in a mission city or on a
  battlefield destroys itself at once, and is said to.
- **Never twice in one run**: a lair players destroyed, or that ended by itself, is placed again only
  after the next start of the game or of its planet's zone. Removed with its own verb when its phase
  ends and on undo; the game clears its creatures.
- The phase editor offers the kind (type, level, place); the tool's description and the arcs guide
  say all of the above.

### A planet's weather, held as a world change (#213)

Needs a game running bridge 3 (the `weather` verb); on an older game a weather change is refused with
both versions named. No store migration.

- **`world action=place kind=weather planet=<planet> weather=clear|mild|heavy|severe`**, and the same
  in a phase's world list. It always waits for a person: it reaches everyone on the planet. One
  weather change a planet at a time.
- **Held, put back, undone.** The game does not save the weather and no native reads it: the service
  sets a wanted weather again after the game or the planet's zone starts again, and taking the
  change out sets back what the verb said was there before (`was=`).
- **The World page** says that a weather set in game with an admin command is not seen, and the
  phase editor offers the kind.
- Corrected: the documents said the game's own weather script sets the weather again within
  minutes. Nothing in the game changes it on its own; it is lost at a restart.

### A player's /report opens a ticket (#210)

Needs a game running bridge 3 (the game's scripts with the `report` event); on an older game nothing
changes. No store migration.

- **The game's own `/report <name>`** reaches the service as a `report` event and opens a ticket
  for the reporter, with the chat lines the game attached as its evidence. The same event read
  again opens nothing; a second report of the same player while the ticket is open is added to it.
- **A reason, asked once.** The command usually carries none: the reporter is then asked in a text
  window what happened, and their answer is added to the ticket in their words. A closed window, no
  answer, or a reporter who cannot be asked is noted; the ticket is opened either way.
- **Nothing is done to the reported player** by the service or an agent: the ticket is the
  reporter's, and a plan acts on its own player only. A person decides.
- **The ticket's page** shows the chat the game attached, the reported player's lines in bold, and
  how many lines the game left out. An agent reading the ticket gets the same lines.

### A name's prompt and lessons in its turns (issue #144, slice 5)

**Read this before you update a running server.**

- **Store migration 27** (two columns on `turn`: the prompt version and the lessons a turn ran
  with) is applied at the first start. Back up the database first.
- **A turn of a name answered here is told more.** Its system prompt now starts with the service's
  part: who it answers and its limits, as before, and now also the mode, its tools and limits, and
  the rules every agent connected to this server is told, with the list of guides (the same text an
  external agent gets when it connects in that role). Then the name's prompt, then its lessons.
  Each turn is longer by that text; nothing else changes until a person writes a version or a
  lesson for a name.

What it adds:

- **A prompt for each name answered here**, on the Prompts page: it starts as its mode's prompt,
  with versions, the difference, Make live and Back to the built-in one, as the Studio's jobs have.
  The Names page links to it.
- **Lessons for names** on the Memory page: for every name answered here, for one name, or for one
  name's use of one tool (given under that tool's description). 10 for every name, 20 for one name
  with its tools.
- **What a turn ran with** is recorded when it starts (`v2`, `built-in`, and the lessons' numbers),
  shown on the Turns page and with the name's prompt, and in the turn's model-use row.
- **Feedback on a turn** that has ended, on the Turns page; it keeps a copy of the turn with what
  it ran with.
- A version or a lesson changes nothing a name may do: a test holds that a Support prompt that
  "may give credits" is still refused credits by the service. An agent connected from outside
  still gets the mode's built-in prompt.

### Hosted models first, plain text in the chat, where the player stands (#218)

**Read this before you update a running server.** The Studio's default provider is now Anthropic
with no model named, where it was Ollama with `qwen3:14b`. A server whose `.env` sets
`GM_MODEL_PROVIDER` and `GM_MODEL_ID`, or whose Settings page chooses each job's model, is not
changed. A server that relied on the old default now needs an Anthropic key on the Settings page,
or its old values written into `.env` (`GM_MODEL_PROVIDER=ollama`, `GM_MODEL_ID=qwen3:14b` and
the address): until then its jobs say "no API key" on the Settings page.

- **The recommended set-up is a hosted model with an API key.** With an Anthropic key set, each job
  on the Settings page shows its recommended model with a **Use it** button: Claude Haiku 5.5 at
  low effort where players wait (answering in game, a character's line, the news), Claude Sonnet
  5.5 at low effort for the Studio's writing. xAI is offered the same way when only its key is set.
  With no model named in `.env`, the server's variables give each job its recommended model. A
  local model is never a default: `.env.example`, the compose file and getting-started say so.
- **A warning, not a silent failure.** A job set to a model this product has seen fail it (qwen3 14b
  and smaller for every job with tools, gpt-oss 20b for an arc; a list kept as data) is marked on
  the Settings page, and the Names page says so when it is the model answering players.
- **Thinking off is sent as each Claude model takes it.** Claude Sonnet 5.5 refuses
  `{"type": "disabled"}`: "off" in the chat is sent there as `{"type": "between_tools"}` (effort
  high or below), and refused with a sentence for a model that always thinks (Claude Opus 5.5,
  Fable, Mythos), before anything is sent. The effort is `output_config.effort`; a thinking budget
  is never sent.
- **Replies are plain in the game's chat.** A narrow no-break space or a non-breaking hyphen showed
  as a box: every tell, a character's spoken line and a question in a window are reduced to what
  the chat shows, in the service.
- **A turn knows where the player is.** When the runner claims a turn, the service reads where the
  asker stands (planet, position) and gives it to the model before it answers; the Support prompt
  says a distance or a direction is only given when worked out from a lookup.
- **Signing in with a subscription** instead of a key: the answer, with links to the providers'
  documents, is in [docs/proposals/subscription-sign-in.md](../proposals/subscription-sign-in.md).
  Nothing is built on it.

### What running 0.38.0 found: the report's queries on the live game's database

Documents only. Nothing to do for a running server.

- The resource report's queries and the players' structures query (#173) run on the live game's
  Oracle and complete. The types come back with their classes, attributes, days left and rare
  marks. On a server where nobody has a harvester, a listing or a structure, those queries return
  no rows (the game's database held 0 buildings and 0 installations), so their counts, prices and
  a structure found are *unverified* until a game has one. The design document, the proposal and
  the knowledge note say so where they said *not run*.

### Lessons, the server's memory (issue #144, slice 4)

**Read this before you update a running server.**

- **Store migration 26** (the table `lesson`) is applied at the first start. Back up the database
  first. Nothing changes until a person writes a lesson.

What it adds:

- **The Memory page** (Setup): a lesson is one line of how this server wants its agents to work,
  for every job of the Studio or one of them. Write, retire, restore; nothing is deleted.
- The Studio gives the next run of a job its lessons after the prompt, under "What this server has
  learned", and records which it used (`v2; lessons 1, 4`).
- Limits in code: 200 characters, 10 active for every job and 20 for one, and a lesson that names
  a character this server knows is refused.

### Feedback (issue #144, slice 3)

**Read this before you update a running server.**

- **Store migration 25** (the table `feedback`) is applied at the first start. Back up the
  database first.
- **"Should have asked" pauses a mode**: on a call that ran without asking it pauses what that mode
  may do alone, until a person resumes it on the Modes or the Now page.

What it adds:

- **Feedback** on a ticket's page, a story's page, every decided call and every call that ran
  without asking on the Approvals page, and under the Studio's replies: good, not good (with a
  sentence) or, on a call that ran without asking, should have asked. One per person and thing;
  saying it again replaces it. The service keeps a copy of what it is about.
- **The Feedback page** (Records): open, used, dismissed or all, each with its copy; dismiss,
  reopen, delete. No agent writes or reads it yet: the review job is a later slice.

## Server 0.38.0

A mode that acts alone inside its list, and prompt versions for the Studio's jobs (issue #144,
slices 1 and 2), outcomes of an arc, when it may run, and the schedule that runs it (issue #191,
slices 1 to 3), a model writing the news (issue #131), news and voices from the resource report
(issue #171), the ground: density, the richest point and players' structures (issue #173), a phase
that ends on a fact of the game and an arc pattern (issue #172), places beside a character and
good spots (issue #138), the game's holidays as events of the canon (issue #154), the hunting
grounds the game runs (issue #155, documents only), and links that land on a mode's card
(issue #205).

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **Approvals are stricter (#144, slice 1).** The held reasons (a gift over the reward table or a
  budget, more credits than the cap, a bulk grant, a change to a protected character, starting or
  cancelling an arc, a change to the world by hand, a broadcast, a headline, the login message,
  the stop switch, a restart, a dangerous eval) now wait for a person for every mode but the
  developer and QA, whatever its policy. **A saved "nobody is asked" (`none`) on any other mode is
  read as `autonomous` for the game master and as `risky` for the others** (support, staff,
  author, narrator); the Modes page says so on the mode's card. A server that had set support to
  `none` sees its plans wait for a person again.
- **An agent ending an arc that names outcomes must give one (#191, slice 1):** `arc
  action=advance` on the last phase of such an arc needs `outcome`, and `outcome` is refused on
  any other phase. Arcs written before name none, so nothing changes for them.
- **Back up the game master's database first.** The service applies **store migrations 19, 20, 23
  and 24** at its first start (`arc_run.outcome` and `end_cause`; the table `arc_schedule` and
  `arc_run.suspended_by`; `approval.how`; the table `prompt_version`). The Studio applies **Studio
  migration 6** (`studio.model_call.prompt`). Update the service, the web application and the
  Studio together: the Studio asks the service for each job's live prompt.
- **The schedule is on by default (#191, slice 3)**, and nothing starts by itself until a person
  puts an arc on the roadmap. "Stop everything" now also holds the schedule until a person releases
  it. Runs suspended before this release count as paused by a person.
- **World changes keep clear of players' structures (#173):** a change by hand or by an arc's phase
  keeps 150 m (a character) or 40 m (an object) from players' buildings and installations, and is
  moved up to 500 m or not placed, wherever the resource report is configured.
- **A new job, "Writing the news" (#131)**, appears on the Settings page; nothing uses it until a
  person turns on "A model writes the news" on the News page.
- **Bridge versions.** `resources action=richest` and `density` need bridge 1, the `survey` event
  bridge 2, the verb `place` bridge 3 (until then the place check goes through `eval` as before),
  and an event naming a holiday bridge 4: on an older game such an event is refused when saved,
  with both versions named.

### Hunting grounds the game runs: what was read (issue #155)

Documents only. The game's timed spawn regions are not used: they spawn their table once and run
dry, and the game ships two tables, a test and April Fools'. A theater is a camp's objects. The
game's own hunting ground is a lair, and the bridge verb that would place one for a phase is
specified on issue #155 for a later change. The findings, with file and line, are in
`docs/knowledge/timed-spawn-regions-spawn-once.md` and `docs/proposals/game-systems.md`.

### The game's shipped holidays as events of the canon (issue #154)

Nothing to do for a running server until an event names a holiday. No store migration. Needs
the bridge verb `holiday` (bridge 4), specified on issue #154 and not in the game's scripts yet:
until a game image has it, an event that names a holiday is refused when saved, with both bridge
versions, and the clock sends nothing.

- An event of the canon may name one of the game's four holidays (`data.holiday`: halloween,
  lifeday, loveday, empireday_ceremony) and then needs an end. Every minute the service starts a
  holiday an approved event in force names and stops it when none is; a holiday no event names is
  left to the game. Each move is journaled.
- Saving or approving an event that names a holiday this game was not started with the key for
  (`[GameServer] <name>=true`), or on a game whose bridge lacks the verb, is refused with the
  reason. A game that is not up lets it be saved.
- Settings, Holidays: the keys this game was started with, what runs, and the events that name
  each. The Canon's event editor has "One of the game's holidays". Data API: `GET /api/holidays`.

### Prompt versions for the Studio's jobs (issue #144, slice 2)

**Read this before you update a running server.**

- **Store migration 24** (the table `prompt_version`) is applied at the first start of the game
  master service, and **Studio migration 6** (`studio.model_call.prompt`) at the Studio's. Back up
  the database first. Nothing changes for a server that edits no prompt: every job uses its
  built-in text, as before.
- The Studio now asks the game master service for each job's live prompt at the start of a run
  (`GET /runner/prompt/job/<job>`, with the key it already holds); when it cannot, it uses the
  built-in text and says so in the run's row.

What it adds:

- **The Prompts page** (Setup): for Studio chat, a story and an arc, the text the job works from.
  Save an edit as a version (with why), compare a version with the live one or the built-in one
  line by line, make one live, go back to an earlier one or the built-in one. Nothing is deleted.
  When a release changes the built-in text under a live version, the page says so and shows what
  changed.
- Each run records which prompt it used (`v2`, `built-in`); the page lists each job's latest runs.
- A header the service writes stays above the editable text: what a job may do is its tools', and
  no version changes it.

### The schedule runs (issue #191, slice 3)

**Read this before you update a running server.**

- **Store migration 20** (the table `arc_schedule`, and `arc_run.suspended_by`) is applied at the
  first start. Back up the game master's database first. Runs suspended before it count as paused
  by a person: no rule resumes them.
- **The schedule is switched on by default**, and nothing starts by itself until a person puts an
  arc on the roadmap: approving an arc does not. An approved arc with a date on a running server
  stays where it is.
- **Stop everything now also holds the schedule**: after it, no arc on the roadmap starts, expires
  or is missed until a person releases it (the Now page, the Settings page, or
  `arc action=release`, which waits for a person).

What it adds:

- **The roadmap.** A person puts an approved arc on it from the arc's page ("Put on the roadmap");
  an agent asks with `arc action=schedule`, which waits for a person. From then on the service's
  one-minute clock, with no model and no agent connected, starts the arc when its schedule allows
  (its window, the arcs it follows and their outcomes, the arcs it does not run with, its event),
  ends it at its end by date, after its most days or with its event (**expired**: the phase in
  progress is paid, a headline says its time ran out), and marks it **missed** when its window
  closes first or the arc it follows ended another way: the branch not taken. `arc action=unschedule`
  or "Take off the roadmap" asks nobody. Sending an arc back to draft takes it off.
- The arc's page, the Arcs page, `arc action=list` and `arc action=read` say where an arc stands on
  the roadmap (scheduled, waiting and why, started, missed and why). A start or an expiry whose
  date fell while the schedule did not run says in the arc's log how late it was.
- **The Settings page** has a section "Arcs": the switch "Arcs start and end by their schedules"
  and **arcs at once** (2 unless changed; arcs started by hand count, and are never refused). The
  Now page warns while the schedule is held, with Release.
- A start by hand, by an agent and by the schedule are one function with the same checks
  (`packages/core/arc-clock.ts`). Requirements on players online and holds are the next slice:
  until then an arc that needs players online waits, saying it is not known who is online.

### A phase that ends on a fact of the game, and an arc pattern (issue #172)

Nothing to do for a running server. No store migration. Arcs written before this have neither.

- **`until`**: a phase ends when a resource type is gone (from a planet, or from every planet), or
  has so many days left or fewer, at the first tick after a reading of the resource report that
  shows it. The kind `resource` of `packages/core/conditions.ts`. With no reading it does not end
  on it. The type must be live in the newest reading when the arc is saved and approved. The last
  phase of an arc that names outcomes says `onFact`.
- **An arc pattern**: `data.pattern` (resource classes, a planet, rare only, the fewest days left)
  and the slots `{type}`, `{class}`, `{planet}`, `{x}`, `{z}`, `{density}`. After each reading the
  service writes a draft of each approved pattern for a live type that fits, with the richest
  point asked of the planet's game server when the pattern uses it; the draft waits for a person.
  A pattern is never started and has no schedule.
- The Canon page has both: "Or when the resource type … is gone" on each phase, and "A pattern for
  a resource's life" with the slots and "at the new type's richest point" for a world change.

### The ground: density, the richest point, and players' structures (issue #173)

Read this before you update a running server: a world change (by hand, or an arc's phase) now
keeps 150 m (a character) or 40 m (an object) from players' buildings and installations, and is
moved up to 500 m to keep clear, or not placed. It is on wherever the resource report is
(`databaseContainer` and `dbConnect` set). No store migration. Needs the GM bridge at
swgsource-dsrc `702f2953` (bridge 1) for the verb, and `d070ca03` (bridge 2) for the survey event:
a new game image.

- **`resources action=richest`** asks the planet's own game server where a resource type is
  richest (a grid over the whole planet, then a finer one), and keeps the answer for each type and
  planet. **`action=density`** reads one point. Both are reads. A type the resource report lists
  on other planets only is refused: with the game's `spawnAllResources` on, the game answers for
  any planet. A game without the verb is told so with both bridge versions.
- **Players' structures.** Read from the game's database for the planet, with their points only,
  and kept ten minutes. A result says a change was moved to keep clear of them, never where one
  stands. The query is *not run* against a real database yet.
- **A player's survey** (bridge 2) is an event the intake keeps in the game log; `events` and the
  Game log page show the type, the best density and its point.
- The protocol has the verb's section, the `survey` event and the row for bridge 2.

### When an arc may run (issue #191, slice 2)

Nothing to do for a running server: no migration, and nothing acts on a schedule yet.

- An arc can say when it runs, written and approved with it: not before, start by, end by, at most
  days, players online (at least, at most, for so many minutes), the arcs it follows (with an
  outcome, after so many days), arcs it does not run with, an event it runs during (and ends
  with), a hold below a number of players, and a yearly repeat. A phase with a count can say the
  least days it runs. The Canon page has a section "When it runs".
- Checked when it is saved, and again when it is approved: dates in order, numbers in range, the
  outcomes named are the followed arc's, and **a chain of arcs that comes back to itself is
  refused, naming the loop**. A followed arc, an arc not to run with and the event may be written
  later than the draft that names them, and must exist when it is approved.
- The arc's page and `arc action=read` say the schedule in sentences, and what it would wait for
  now. A person still starts an arc: the clock acting on the schedule is the next slice.
- The kinds of requirement and the rules that check them are `packages/core/conditions.ts` and
  `packages/core/schedule.ts`, with unit tests.

### Outcomes of an arc (issue #191, slice 1)

**Read this before you update a running server.**

- **Store migration 19** (`arc_run.outcome`, `arc_run.end_cause`) is applied at the first start.
  Back up the game master's database first. Runs that ended before it have neither and are shown
  as ended with no outcome.
- **An agent's `arc action=advance` on the last phase of an arc that names outcomes needs
  `outcome`**, and `outcome` is refused on any other phase. Arcs written before this name none, so
  nothing changes for them.

What it adds:

- An arc may name 2 to 6 outcomes (`data.outcomes`), and its last phase the one it gives when its
  count is reached (`onCount`) and when its days run out (`onTime`). The Canon page edits them as
  fields under the phases ("How it can end").
- The run keeps how it ended (after its last phase, cancelled, out of the canon) and its outcome;
  the arc's log, the arc's page, `arc action=read` and the last phase's headline say it ("The
  Raids ended: Anchorhead held").
- A person corrects an outcome on the arc's page until an arc that follows it has started
  (`POST /api/arcs/<id>/outcome`); the log keeps who. Following arcs come with the schedule
  (slices 2 and 3).

### Places beside a character, in their sight; good spots; the verb place (issue #138)

Nothing to do for a running server. No store migration. No change to the game is needed for the
first two points; the third waits for the game's side.

- **Beside a character.** `catalog kind=place` with `beside <character>` gives good points around
  an online character who stands in the open, nearest first: each is checked like any point, and
  each is one the character can see from where they stand (`canSee`, the server's own line of
  sight). A point out of their sight is bad: it may be inside a wall or behind one. The place
  checker takes an `anchor` for this and answers `v=` for each point.
- **Good spots.** "Keep as a good spot" on the World page keeps a world change that is in the game
  as an approved place in the canon, with its point and where it came from. `catalog kind=place`
  lists the canon's places, good spots first, before the planets' maps. Data API:
  `POST /api/world/<id>/spot`.
- **The verb `place`** (specified on issue #138 for the game's side): the place check without
  eval. The service asks with it when the game's `hello` lists it, and through `eval` as before
  otherwise. `status` names it as missing only on a game whose eval is off.

### News and voices from the resource report (issue #171)

Nothing to do for a running server. No store migration. A server with the resource report on
starts writing these headlines at its next reading.

- **Headlines by rule from two readings**, with no model: a type players worked (harvesters ran on
  it, or it was on offer) or of rare quality is gone from a planet, and what of its class came there;
  a type of rare quality (an attribute in the top tenth of its class) was found, or comes within two
  days of its end; a type's lowest asking price moved by more than a third. Each is for one planet,
  written once, and news for one to three days (a price for one). Four at most from one reading;
  none from a first reading or from one the game did not save before.
- **Two at most in an edition**, so the stories' news comes first.
- **A character that answers by itself knows the prices**: what it is told of the world has its
  planet's lines of the report (the type a player named by its name or class, those of rare
  quality, those that leave soon, the five most on offer), with asking prices only where three or
  more sellers stand behind them.
- Nobody is named: the report holds no owner and no seller. The News page names the source "the
  resource report" and links the Resources page.

### A model writes the news, and a person publishes it (issue #131)

Nothing changes until a person turns the new switch on. No store migration.

- A new job on the Settings page, **"Writing the news"**, and a switch on the News page, **"A model
  writes the news"** (off). While it is on, the service gives each new rule-made headline to that
  job's model (the Studio's `POST /studio/news`, no tools), with its planet and the title of its
  arc or story. What the model writes waits under "Waiting for you" on the News page; a person
  publishes, edits or removes it, and publishing it takes the place of the rule-made headline. It
  never reaches a player unread. One that is empty, too long, the same, or adds a number is not
  kept; each headline is tried three times at most, and the rule-made one stands meanwhile.
- The News page says whether this game's NewsNet terminals show the editions, from what its bridge
  said (`hello`): a game at bridge 0 shows the game's own war headline.
- The service finds the Studio's job at `SWG_MCP_NEWS_URL`; unset, at the address of
  `SWG_MCP_VOICE_URL` with `/news` for `/voice`. The compose file needs nothing new.
- Data API: `POST /api/news/model` (`on`), `POST /api/news/<id>/publish`; `GET /api/news` has
  `model`, `bridge` and each headline's `byModel`.

### Risky and held: a mode that acts alone inside its list (issue #144, slice 1)

**Read this before you update a running server.**

- **Stricter than before: the held reasons wait for a person for every mode but the developer and
  QA, whatever its policy.** A gift over the reward table or a budget, more credits than the cap,
  a bulk grant, a change to a protected character, starting or cancelling an arc, a change to the
  world by hand, a broadcast to a planet or the galaxy, a headline, the login message, the stop
  switch, a restart and a dangerous eval are **held** (`needsPerson`). Before, a mode whose policy
  was `none` passed them all.
- **`none` is for the developer and QA only.** A `none` saved on the Modes page or set in the
  settings file (`approvalPolicy`) for any other mode is now read as `autonomous` for the game
  master and as `risky` for the others (support, staff, author, narrator). The Modes page says so on
  the mode's card. A server that had set support to `none` sees its plans wait for a person again.
- **Store migration 23** (`approval.how`, and an index) is applied at the first start. Back up the
  game master's database first.

What it adds:

- **A fourth approval policy, `autonomous` ("acts alone inside its list").** A mode at
  `autonomous` passes the risky reasons of the calls on its own list (`autonomy` in
  `drivers/swg-source/roles.ts`), up to its counts for the UTC day, with nobody asked. Held
  reasons still wait. Only a mode with a list is offered it: the game master, whose list is one
  item, placing a character or an object by hand while an approved arc's phase runs, on a planet
  where that phase places one of the same kind, at most 3 in a day. Support's list comes with its
  plans that run unasked (slice 6); staff is never offered `none` or `autonomous`.
- **A change to the world by hand is risky only inside a running phase** that places that kind on
  that planet; anywhere else, and every push on a war score and every removal by hand, it is held.
- **Ran without asking.** Every call that passed a risky reason by a mode's autonomy is an approval
  row decided by "the gamemaster mode's autonomy", listed on the Approvals page under its own
  heading, and marked in the activity log. The counts are read from those rows, so they hold across
  a restart.
- **Pause and Resume** of a mode's autonomy on the Modes page (with why), shown on the Now page with
  a Resume button. "Stop everything" pauses every mode that has a list. A paused mode asks as under
  `risky` until a person resumes it.
- The Modes page shows each mode's list, its counts with today's use, and asks once, naming the
  list, before a mode acts alone. The data API: `GET /api/approvals?state=unasked`; `state=decided`
  no longer lists them; `POST /api/modes/<mode>` takes `paused` and `why`.

Not in this slice: a count changed on a page (each count is in the role's definition), feedback on
a call that ran without asking (slice 3), support's list (slice 6), the game master's turns
started by events (slice 8).

### A link to a mode or an agent lands on it (issue #205)

Nothing to do for a running server.

- A mode badge on the Tools page, and a mode link on the Agents page, open the Modes page at that
  mode's card; a link to `/agents#<mode>` on the Modes page opens the Agents page at that agent.
  Both pages scroll to the card named after `#` once their data has drawn it, on a link inside the
  application as on a direct load, and once for each link, so a reload of the data does not move
  the page while it is read.

## Server 0.37.0

The product's own agents with a switch each (issue #188), the Studio chat choosing its model
(issue #190), this application answering a name's tells itself (issue #177), names for the team
(issue #178), the Tools page naming the modes (issue #189), and the Core3 driver calling the fork's
module by its name (swgemu-Core3 issue 112).

**Read this before you update a running server.** Each point is in the entry it belongs to, below.

- **Back up the game master's database first.** The service applies **store migrations 18, 21 and
  22** at its first start (`agent.defined`, `off`, `off_by`; the table `turn` and
  `name.answers`, `name.limits`, `tool_call.turn`; `name.level`). The Studio applies **Studio
  migrations 4 and 5** at its first start (`studio.conversation.choice`; `name` and `turn` on
  `studio.model_call`). Update the service, the web application and the Studio together.
- **The configuration's keys are their agent's.** A call with `SWG_MCP_TOKEN`,
  `SWG_MCP_TOKEN_SUPPORT` and the other keys of the configuration is recorded under that mode's
  agent, counts against that agent's day, and is refused while a person has switched that agent
  off. The activity log and the budgets of a running server read differently from this release on.
- **Data API:** `POST /api/agents` is gone; an agent is switched and connected with
  `POST /api/agents/<id>/on`, `/off`, `/connect`, `/disconnect`.
- **The Studio starts the runner** (`STUDIO_RUNNER`, on by default). It does nothing until a
  person switches a name to "Answered here" on the Names page; every name starts off, and tells are
  recorded as before. The Settings page has a new job, "Answering a player in game".
- **A seventh mode, Staff,** with its agent. Nothing changes until a person binds a name to it.
- **Core3:** the driver calls `GameMaster` and falls back to `DungeonMaster` on a server built
  before the name changed. Nothing to do.

### Core3: the driver calls the fork's module by its name, GameMaster (swgemu-Core3 issue 112)

Nothing to do for a running server.

- The Core3 driver calls `runLuaFunction GameMaster:eval:…`, and `tell` runs `GameMaster:_tell`.
  The fork's module took that name in swgemu-Core3 pull request 114, which keeps `DungeonMaster`
  as an alias for one release.
- A server not yet restarted on that build knows only `DungeonMaster`: when the console answers
  `Failed to runLuaFunction GameMaster:eval: not defined`, the driver calls `DungeonMaster` once and
  keeps that name until the service restarts. So this release works against either build.
- The Core3 guides, the tools' examples and `docs/tools/core3.md` say `GameMaster`; the guide on
  spawning says to try the older name on an older server.

### An issue is closed when its change is seen working on a deployed server

Nothing changes for a running server.

- AGENTS.md (section 4, step 9, and section 6), the skill `gm-workflow` and the pull request
  template: a pull request says `Refs #n`, and the merge no longer closes the issue. The issue is
  closed after the change is released, deployed and seen working, with screenshots or log lines on
  the issue; what could not be verified is said there, and the issue stays open.

### Names for the team: the staff mode, Writer and GM (issue #178)

**Read this before you update a running server.**

- **Store migration 22**: the column `name.level`; applied at the first start.
- A seventh mode, **Staff**, with its agent on the Agents page. Nothing changes until a person
  binds a name to it on the Names page.

What is new:

- **The `staff` mode**: the server's team asking in game for themselves. It moves, heals,
  revives, clears buffs, gives a waypoint, grants, spawns, and sets collections, badges, faction,
  quests and lots, **on the one who asked and nobody else**: a call for another character, or for
  nobody, is refused and not parked, and outside a turn of this application it changes nothing. It
  holds no code, database, console, world, arc or story. Its policy is `risky`, and `none` is
  refused on the Modes page and read as `risky` from the settings file: a gift over the reward
  table, a cap or a budget, and anything for a protected character, wait for a person.
- A mode that gives the one who asks what they ask for cannot be bound to a name everyone may use.
- **The author mode can answer a name** (Writer, for the team): drafts only, as in the Studio.
- **A lowest admin level** for a name for the team, read from `inspect` (`adminLevel=<n>`). A game
  whose bridge does not report it refuses every sender of such a name, and says why.
- **`chatNames`**, a setting: every name the game's chat server writes tells for (default: the one
  `agentChatName`). The Names page warns about a name the game does not write for.
- **The game's side** (a list of names in the chat server, a reserved name for each, the admin level
  in `inspect`) is issue #200: until a game image has it, the game writes tells for one name.

### The runner: this application answers a name's tells itself (issue #177)

**Read this before you update a running server.**

- **Studio migration 5**: the columns `name` and `turn` on `studio.model_call`; applied at the
  Studio's first start.
- The Studio starts **the runner** (setting `STUDIO_RUNNER`, on by default). It does nothing until
  a name is switched to "Answered here" on the Names page, and it needs the game master service of
  this release (an older one is asked again every thirty seconds, and the runner says so once).
- A new job on the Settings page, **Answering a player in game**. Until a model is chosen for it,
  it uses the chat's, then the server's variables. A turn whose model has no key ends as failed,
  and the player is told the name cannot answer now.

What is new:

- `apps/studio/src/studio/runner.py`: claims a turn, runs one plain Strands `Agent` with the
  tools the turn's token opens (one MCP connection for the turn), and reports the end with the
  reply and the tokens. It holds the turn's seconds and tokens and stops a model that repeats a
  refused call; a person's Stop ends the loop at its next safe point (Strands' `cancel_signal`),
  and a model that sends nothing is cancelled outright after ten seconds.
- Every turn's model call is on the Model use page under its job, kept with the name and the turn.

### A name can be answered here: turns, a token for each, Stop, the Turns page (issue #177, first half)

**Read this before you update a running server.**

- **Store migration 21**: a table `turn`, and the columns `name.answers`, `name.limits` and
  `tool_call.turn`; applied at the first start. Migrations 19 and 20 are held by issue #191.
- Nothing changes until a person switches **Answered here** on for a name on the Names page: every
  name starts off, and its tells are recorded as before.

What is new:

- **Answered here**, a switch for a name in a mode this application can answer (Support). A routed
  tell to it becomes a turn in that player's lane; what the player writes while it waits is added to
  it. The name's greeting opens a conversation.
- **A token for each turn.** The runner claims a turn at `POST /runner/claim` with the key the
  Studio holds (`SWG_MCP_TOKEN_AUTHOR`) and gets a token (`swgt_…`) that opens the name's mode at
  `/mcp`, as the mode's own agent, for the player who asked and nobody else. It dies when the turn
  ends: the next call with it gets 401.
- **Acts on the asker only.** In a turn, a changing call that names another character is refused
  and not kept for approval, and a support ticket is the asker's: opened for them whatever the
  model wrote; another player's ticket is not read or worked.
- **Limits the service holds**, for each name on the Names page: tool calls in one answer (the call
  over it is refused and the turn ends), seconds (the token dies 30 seconds after), answers for one
  player in a day and tokens of the name in a day (the tell is not queued and the player is told),
  four turns at once. Tokens in one answer are the runner's to hold.
- **Stop** on the Turns page; the stop switch and switching an agent off stop its turns too. The
  player is told. A restart ends a running turn as interrupted and tells its player; it is not run
  again. A turn nobody claims within ten minutes expires.
- **Working notices** ("On it.", "Still working on it.") are sent from the name while a turn runs,
  and the answer is sent as tells from the name, only to a player who is online: the game's `tell`
  verb answers "sent" to an offline player too, so such an answer is kept as undelivered.
- **The Turns page** (Records): who asked, what they wrote, the answer, how it ended and why, the
  tool calls the service recorded for it, the tokens. The Tells page links a tell to its turn; Now
  counts the turns running.

### The engine facts are kept once, in the shared SWG server skills (issue #185)

Nothing changes for a running server.

- The notes of `docs/knowledge/` whose fact is true of any SWG-Source server now link to the same
  note in magaoidh-swg/swg-server-skills (`swg-source-server`, `references/`) and keep only what
  it means for this product and what was seen with it. Four notes keep their product half:
  `console-call-limits`, `a-missing-verb-answers-nothing`, `credits-paid-from-betatest`,
  `client-strings-cannot-be-added`. Facts the shared copy lacks stayed here.
- The skills `swg-source-engine` and `core3-engine` keep what this product adds and point at the
  shared skills (`swg-source-server`; `core3-lua`, `core3-server`, `core3-tuning`) for the rest.
- AGENTS.md section 5 and the knowledge base's index say where a fact true of any server goes.

### Agent setup for people and agents who work on this repository (issue #185)

Nothing changes for a running server.

- `.mcp.json` and `.codex/config.toml` declare two documentation servers: Context7 and the Strands
  Agents documentation server (`uvx strands-agents-mcp-server`, now maintained in
  `strands-agents/harness-sdk`).
- `.claude/settings.json` offers Claude Code the plugins `swg-source` and `core3` of
  magaoidh-swg/swg-server-skills.
- `npm run agents:setup` installs those plugins with the `claude` and `codex` command lines it
  finds, and copies the third-party skills pinned in `scripts/agent-skills.json` (shadcn/ui's
  skill, Docker's `docker-build-strategies`, `docker-compose-patterns` and
  `docker-destructive-guardrails`) into `.agents/skills/` and `.claude/skills/`, where git ignores
  them.

### The Tools page names the modes it marks (issue #189)

- The badges on a tool show each mode by its title (Game master, Support, QA, Author, Narrator)
  instead of its id, and each opens that mode on the Modes page. A line above the tools says what
  they are: the modes whose key can use the tool; the Developer's key can use every tool.
- A tool's own page names the same modes by title.

### The agents are the product's own, one for each mode, each with a switch (issue #188)

**Read this before you update a running server.** **Store migration 18**: columns `defined`,
`off` and `off_by` on `agent`; applied at the first start. No setting changes.

- The Agents page lists this server's agents, made when the service starts: Game master, Support,
  Narrator, Studio author, QA, Developer, those whose mode the server has. Each says what it is
  for, where it runs, and how it connects. Nothing is added there any more.
- **A switch for every agent.** Off: every request of it is refused with `403` and a sentence,
  whatever key it comes with, until a person switches it on.
- **The configuration's keys are their agent's.** A call with `SWG_MCP_TOKEN` is recorded under
  the Developer, one with `SWG_MCP_TOKEN_SUPPORT` under Support, and so on, and switching that
  agent off refuses it. **This changes the activity log and the budgets of a running server**: what
  such a key does is counted as its agent's day from now on, not as the mode's and the client's
  name.
- **Connect a program** makes a connection key for an agent that runs outside, shows it once with
  the configuration to paste, and replaces any key it had. **Take the key away** ends it. The words
  page says "connection key"; "token" is the same thing.
- Agents made by hand keep working, listed after the server's own, with a switch and Withdraw.
- Data API: `POST /api/agents` is gone; `POST /api/agents/<id>/on`, `/off`, `/connect`,
  `/disconnect` are new.

### The Studio chat chooses its model (issue #190)

**Read this before you update a running server.** **Studio migration 4**: a column `choice` on
`studio.conversation`; applied at the first start. No setting changes.

- Above each conversation in the Studio: what you are making, the provider, the model, the effort,
  and for Anthropic thinking on, off or the model's default. Only providers whose key or address
  is set are offered; keys stay on the Settings page.
- The choice is sent with each turn, checked by the Studio (an effort or a thinking switch the
  provider does not take is refused in a sentence), and kept with the conversation.
- A new conversation starts from the job's model on the Settings page, which now says so.
- The model's thinking, when it streams any, is shown in the chat as it happens. It is not stored.

## Server 0.36.0, plugin `swg-source-nge` 0.13.0

### The bridge says what it is, and five of its new verbs are used

The game's side of the GM bridge now carries a version, and the service asks for it (issue #174).
On top of that version: a question in a window with a choice step for playable stories (issue
#151), a world change's place on the planetary map and a waypoint for a character (issue #152),
and the game's login message (issue #153).

**Read this before you update a running server.**

- **Needs the GM bridge at [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull
  request 19 or later in the game image** for everything below except the first point. The
  service is safe to run against an older game: it finds out that the game is older, and every
  tool and page that needs a newer bridge says so in one sentence and sends nothing.
- **A game that has the news script and not `hello` loses its NewsNet editions until its image is
  rebuilt.** The service no longer finds out whether a game has the `news` verb by calling it: it
  counts `news` as a verb of bridge 1. A game built from the scripts of the NewsNet change alone
  (between that change and the bridge's version) is bridge 0 to the service, and is not sent its
  editions. Rebuild the game image from the current scripts.
- No store migration. No setting changes. The game master role is given two tools it did not
  hold: `ask`, and `player` with the waypoint actions only.
- Plugin `swg-source-nge` 0.13.0 wakes the agent when a player answers one of its questions.
  Older plugins work as before; their agent reads the answer when it next asks for it.

**What a game says about itself.** At its first call, and again after each restart of the game,
the service calls the bridge verb `hello` and keeps what it answers: the protocol, the bridge
version, every verb, whether eval is on. `status` has a line for it and the Now page shows what
the game lacks. A game that answers `ping` and not `hello` is bridge 0. A table in code
(`BRIDGE_SINCE`, `drivers/swg-source/hello.ts`) says which bridge first had each verb, and a tool
that needs a verb the game lacks answers, before anything is sent:
`this needs bridge 1; the game runs bridge 0 (no hello): update the game's scripts`.

**A question in a window.** A new tool, `ask`: a yes/no, a list of two to eight lines, or a line
to type, shown to one online character. The answer is the player's own click; the agent reads it
with `ask action=answer`, which waits, and the OpenClaw channel wakes it when the answer is
written. A closed window is the answer "closed". The game says nothing when a player logs out
with the window open, so the service records "no answer" after the question's minutes (five
unless said otherwise). It is a tool of its own and not a way of `narrate`: it has an answer, a
state and a time limit, and reading an answer is a read while asking is a change, which the roles
and the approval policy tell apart by tool and action.

**A choice in a playable story.** A quest can end with a `choice` step: a question with two to
eight options, each with the steps that follow it. No model runs: the answer picks the branch.
The rule for the journal: a choice is the last step of its quest, and the branch the player picks
is written into the journal as a quest of its own when they pick it; after it the story goes on
with the next quest, or ends where the option says so. The journal never lists a step of the
branch that was not taken, because the game can only complete a task, not hide one. A window
closed without a choice is opened again when the player next arrives or speaks near one of the
game master's characters, and by `story action=restage`. The Studio writes a choice when the
telling has the player decide, and the canon's step editor has the fields.

**A ticket's "is it fixed?" is a window.** `ticket action=ask` opens a yes/no window when the
game's bridge can ask, and the player's click is recorded on the ticket as their answer by the
service itself. On an older bridge, and for a player who is offline, it is a tell as before.

**Places on the map, and a waypoint.** A world change (by hand, or of an arc's phase) can say
`onMap: { name, category }`: its place is on the planetary map of every player on that planet
while the change is in the game. The game keeps such a place in memory only, so the service adds
it after placing, checks it every minute with the change, puts it back after a restart, and takes
it off before the change leaves. `player action=waypoint` gives a character a waypoint in their
datapad, journalled; `undo` or `waypoint_remove` takes that one back, and a player's own waypoint
is never touched. Support gives one only as a call of a ticket's approved plan.

**The login message.** `news action=login_set`, `login_clear` and `login_read`, and a card on the
News page, set, clear and show the one line every player reads at login. An agent's is parked for
a person, because it reaches everyone; a person's on the page is set at once. The game saves this
message itself, and the page says so. A switch on the page shows the running arc's phase as the
login message: set within a minute of a phase beginning, cleared when the arc ends and when the
switch is turned off. It never writes over a message a person set.

**Not tried in a game yet.** The game's side is merged in the game's scripts and compiled; no
game has run it. Everything here is tested against a made-up game that answers the five verbs as
the scripts do, and against one from before them.
### The resource report: what the ground and the market hold

The service reads the game's own database for resources, harvesters and the market, and keeps
what it read (issue #170, step 1 of [the research](../proposals/resources.md)).

**Read this before you update a running server.**

- **Store migration 17**: the tables `resource_reading`, `resource_price` and `resource_change`;
  applied at the first start. Their rows are kept for 30 days.
- **The service now reads the game's database by itself**, every 15 minutes, on a server where
  `databaseContainer` and `dbConnect` are set (the two settings the `sql` tool uses). It is one
  `sqlplus` run of six constant queries in a read-only transaction, and it writes nothing to the
  game. `resourceMinutes` changes the interval (1 to 1440). A server without those two settings
  is not asked anything: the report is off and says why.
- **The queries have not been run against a real database.** They are written from the game's
  schema files and tested against a made-up database container. Run each once by hand, read only,
  before relying on the report; the pull request lists them with what a correct answer looks
  like. If one fails, the report says so and nothing else is affected.
- **`grant` refuses a resource crate** (a template under `object/resource_container/`) for every
  mode but the developer's: "the game master does not add resources to the economy". QA could
  give one to a test character before; it no longer can.
- Set `resourceTimeScale` if the game's own `resourceTimeScale` is not 86,400.

What is new:

- **The tool `resources`**, held by the game master, the author, the narrator and the developer:
  a planet's live resource types with class, about how many days each has left, what is rare,
  harvesters and asking prices (`action=report`); one type in full (`type`); what changed lately
  (`changes`); read again now, at most once a minute (`refresh`). Nothing an agent types reaches
  the database.
- **Privacy is in the queries.** No owner, seller, vendor's name or position is selected. A count
  of harvesters or listings, and every price, leaves the database only when three different
  owners stand behind it; below that the report says "a few" and shows no price.
- **Days left are an estimate**, counted on the game's clock as of its last save. That clock
  stands still while the game is down, so the report never gives a date, and says when the game
  did not save between two readings.
- **Rare** is computed from the game's tables: an attribute in the top tenth of its class's range,
  or a class that exists on one planet only.
- **`situation` gains two lines** for the character's planet: what is rare and present, and what
  is about to leave.
- **The Resources page** ("In the game"): by planet, each live type with its class, days left,
  attributes, harvester count, listings with the lowest, median and highest asking price a unit,
  and a small trend of the lowest price from the readings; when it was read; what changed in the
  last week; "Read again". The page is hidden on a server whose database is not set or was never
  readable (the feature `resources`).
- **What changed between two readings is kept as data** (a type arrived, a type ended and what
  followed it in its class, a lowest asking price that moved by more than a third), for the
  headlines and the voices of issue #171, which this change does not build.
- A finding for the next agent: [what the game's database says about resources and the
  market](../knowledge/game-database-resources-and-market.md). The research's queries were
  corrected against the schema: a listing's `active` is a set of flags, so a live one is
  `bitand(active, 1) = 1`.

### Zones that come and go

The service knows which zones of the game are up, and everything that acts on a planet waits for a
zone that is not (issue #163).

**Read this before you update a running server.**

- **A story or an arc may now name a planet that is not running.** Saving one answered "no game
  server runs <planet> on this server" and refused it. Now it is saved, with a note that the
  planet is not running now: a zone starts when a player first travels there. To keep a planet out
  of stories for good, switch it to "do not use" on the World page; that is what refuses it.
- **No migration.** The zones a person switched off are one entry of the store's key-value table
  (`zones:off`). A world change placed by an older version is recognised and is not placed again.
- **One more console call a minute.** The service asks the game which zones are up every minute,
  whether or not anything is placed.

What changed:

- **One place says which zones are up** (`packages/core/zones.ts`): asked every minute and on
  demand, it remembers each zone's state and when it last changed, and tells the world changes, the
  news and the stories when a zone came up, went away or was started again.
- **One rule**: on a zone that is not up, nothing is tried, nothing fails, the thing waits, and a
  person can see that it waits and why. A world change shows "waiting for <planet>" and is written
  to the log once, where it was tried and reported every minute. An arc's phase runs with one of
  its planets down. A playable story's step waits and is set up when the zone is up. A planet's
  news edition is sent when its zone is.
- **A single zone's restart is noticed**, by the number the game gives each of the zone's
  processes: what was in that zone is put back, and nothing else is touched. The planet's news
  edition is sent again at once, where it could take ten minutes.
- **Zones on the World page**: every zone, whether it is up, since when, what waits for it, and a
  switch "do not use". A zone switched off is treated as absent: what stood there is taken out,
  nothing is placed, and a story or an arc that needs it is refused when it is saved, approved or
  started. A story is now checked again when it is approved on the Canon page.
- **Agents are told**: `status` and `situation` list the zones that are up, and every tool says
  the same sentence about a planet that is not: "<planet> is not running now; it starts when a
  player travels there. Nothing was placed; it will be placed when it is up".
- **A player is told once**, by a system message, when the place of their story's open step was
  there and went away. A planet that has only not started yet is not announced: travelling there
  starts it.
- The data API: `GET /api/zones`, `POST /api/zones/use`; `GET /api/runs` says when a step waits.

What was learned: `game enumerate` gives no start time, and the first number of a row is the
central server's own, never given twice
([note](../knowledge/a-zones-restart-is-a-new-process-number.md)).

Not tried on a live game: no zone was taken down for it.

### The service reads the tells, and routes them to names

The game master service takes in the tells players send to the game's agent name, keeps each one
once, and records where it would go by a table of names (issue #176, the first step of
[running the agents inside](../proposals/agents-inside.md)). No model runs and nothing answers.

**Read this before you update a running server.**

- **Store migration 16**: the tables `tell` and `name`; applied at the first start.
- **The service now reads the game's inbox file** (`inboxFile`), every three seconds, on every
  `swg-source` server. It only reads: nothing is taken from the OpenClaw channel plugin, which
  keeps its own place in the same file and works as before. Nothing written before this version
  first starts is taken in.
- **A new setting, `tellIntake`**, default `record`: tells are kept and routed, and the service
  says nothing to any player. `answer-refusals` also tells a refused sender why, once in ten
  minutes: do not use it on a server whose channel plugin refuses senders too, or a player gets
  two answers. `off` stops the reading and hides the two pages.
- **Until a name is added on the Names page, every tell is recorded as refused: no such name.**
  Add the game's `agentChatName` there and bind it to a mode.

What is new:

- **Names** (Setup): a name players can tell, the mode it is bound to, who may use it (everyone,
  the server's team as the game's own admin table knows it, or the characters you list), on or
  off, a greeting. Added and changed with a form. A mode that holds every tool cannot be saved
  for a name everyone may use: the service refuses it.
- **Tells** (Records): every tell with its decision, "would go to Support (support)" or refused
  with the reason (no such name, switched off, not allowed, sent by a name itself, no text), by
  name and by decision. The Now page counts the last day's.
- The rules are `packages/core/route.ts`; the intake is `drivers/swg-source/tells.ts`. How a line
  of the inbox is read moved to `packages/core/tells.ts`, which the channel plugin
  `swg-source-nge` uses too.
- The data API says whether a server has the pages (features `tells` and `names`).

Not tried in game: the tests feed a made-up inbox, and the pages were driven in a browser against
the service with no game.

## Server 0.35.0, plugin `swg-emu-precu` 0.8.0

### Tool names without a prefix, one web application, the Pre-CU plugin as a channel

Tool names without a prefix, one web application that shows what a server has, and the Pre-CU
plugin as a channel only (issue #122).

**Read this before you update a running server.**

- **Update the prompts on your agent host that name tools.** `nge_status` is `status`,
  `nge_scene_events` is `scene_events`, `precu_lua` is `lua`: every tool lost its `nge_` or
  `precu_` and kept the rest. A host that names a server's tools `<server name>__<tool>` now shows
  `swg__status` where it showed `swg__nge_status`. Change, on the host: an agent's own prompt or
  notes that name a tool; an allow or deny list that names single tools (a pattern such as
  `<server name>__*` needs no change); anything that reads the activity log by tool name.
- **Old names still answer over MCP for now.** A call to `nge_status` or `precu_status` runs
  `status` and is recorded as `status`. The tool list no longer shows the old names, so an agent
  that reads the list uses the new ones by itself. Do not build on the old names: they will go.
- **The Pre-CU plugin `swg-emu-precu` 0.8.0 no longer registers tools.** It is the in-game tells
  channel and nothing else, like `swg-source-nge`. A Core3 agent gets its tools from the
  swg-gamemaster server run with `SWG_MCP_DRIVER=core3`: add that server under `mcp.servers` on
  the host, allow `<server name>__*` for the agent, and move the settings that were under
  `plugins.entries.swg-emu-precu.config` into the server's `SWG_MCP_CONFIG` file (the keys are the
  same; `scriptsDir` is now a directory the service can read). Keys left in the plugin's config
  are ignored. The plugin no longer ships skills: the same guides are served by the server's
  `guide` tool.
- **The store gets migration 15** at the first start. It gives what was recorded under a prefixed
  name the name of today: the tool of every call in the activity log, of every approval, and the
  calls of every ticket's plan (in the ticket, in its approval and in its record). A waiting
  approval and an approved plan stay valid. The arguments and results of past calls keep the words
  they had. The Studio's conversations are not changed: nothing in them is read by tool name.

#### Names

- **A tool is named for what it does**: `status`, `story`, `world`, `grant`, `guide`. One
  instance serves one game server with one driver, so the name need not say which kind of server
  it is; a host that connects to several servers already names tools by the server.
- Everything that names a tool changed with it: roles and their limits, the list of reads, ticket
  plans, the story runner, hints in results, the guides and prompts, the web application, the
  Studio's prompt, the reference pages.

#### One web application for every kind of server

- **The service says what this server has.** `GET /api/tools` answers with the driver's name and
  a list of features, read from the tools that exist and the parts the service has
  (`packages/web/features.ts`). Nothing is written per driver.
- **The web application shows the pages of this server.** Each page of the navigation says which
  feature it needs; the navigation and the Now page leave out what the server does not have, and a
  page opened by its address says "This server does not have …". Settings and "What the words
  mean" are always there.
- **A Core3 instance serves the data API too**: the activity log (every call an agent or the
  operator makes, in the same store as on SWG Source: PostgreSQL, a SQLite file, or memory), the
  Tools page with running a tool, and the Now page. It is switched on the same way
  (`SWG_MCP_WEB`, `SWG_MCP_WEB_PASSWORD`, `SWG_MCP_WEB_ACTIONS`). The tools that run code on the
  game server or stop it are not run from the page. Core3 keeps no approvals, modes or agents:
  its one token is the developer's.

#### Moved

- Core3's guides are in `skills/core3/` (they were in the plugin's folder), and the plugin's long
  README is `docs/core3.md`: the driver's settings and what the game server's image must provide.
- `drivers/swg-source/calllog.ts` is `packages/core/calllog.ts`: both drivers write the activity
  log with it.

### Skills and a knowledge base for agents who work on this repository

Issue #156. Documents and one test; the service, the web application and the Studio are
unchanged, and a running server needs nothing.

- **Ten skills in `.agents/skills/`**, with pointers in `.claude/skills/`: the workflow from an
  issue to a release, the checks and the made-up game, adding a tool, the store, a page, the
  Studio, the SWG Source engine, a verb of the GM bridge, Core3 as far as its driver needs, and
  trying a change in the real game. `AGENTS.md` lists them.
- **`docs/knowledge/`**: one file for each finding about the game engines that was expensive to
  learn, each with the fact, how it was found and what it means for this product. Eighteen to
  start with, taken from this changelog, the proposals, the design document and the game's
  source.
- **`AGENTS.md` has a section "When you learn something"**: a fact about an engine goes to the
  knowledge base, a way of working into a skill, a decision into the section it belongs to, in
  the same pull request. A pull request template asks where it went. `CLAUDE.md` points at
  `AGENTS.md`.
- `AGENTS.md` is shorter: the detail of its rules moved to the skills, and the index of the
  game's systems to the top of `docs/proposals/game-systems.md`. The README's status table names
  each part in fewer words and keeps how far each was tried.
- **A correction.** `docs/proposals/game-systems.md` said a script the bridge attaches runs after
  the game's own. It runs first: `obj_id.attachScript` puts a new script at the front of the
  list. The appendix of `docs/proposals/news-terminals.md` still describes the first design,
  which listed the news script first in the terminal's template; the script that is in the game
  is listed last.
- `tests/skills.test.ts`: a skill's front matter and pointer, the knowledge base's index, and
  that a path written in backticks in `AGENTS.md`, a skill or the knowledge base exists.

## Server 0.34.0

### A token for each agent, and what the models cost

A token for each agent, and what the models cost (issue #141). Not released yet: no version, no
tag.

**Read this before you update a running server.**

- **Nothing changes for a server that sets its tokens as environment variables.** `SWG_MCP_TOKEN`
  and `SWG_MCP_TOKEN_<ROLE>` open the same modes as before, and their calls are logged as before.
- **The store gets migration 14** at the first start: a table `agent`, and a column `agent` on the
  activity log, the approvals and the gifts. The Studio's schema gets its migration 3: a table
  `model_call`. Both are applied by themselves.
- **A waiting approval of a withdrawn agent cannot be approved.** This is new behaviour, and it
  applies only to agents made on the Agents page.

### Agents

- **An agent is a record**: a name, a mode, and a token of its own. A person adds it on the new
  **Agents** page (Setup) and reads the token once, with a copy button and the entry for an MCP
  client's configuration. The service keeps the token's SHA-256 and nothing else: no page, no API
  answer and no row holds the token.
- **The activity log, the approvals and the budgets name the agent.** Two agents in one mode are
  two lines in the log, two askers on the Approvals page and two budgets for the day. The Agent
  activity page filters by agent. A call with a token of the configuration names no agent and is
  counted, as before, by mode and by what the client calls itself.
- **A token is withdrawn alone.** The next request with it is refused; no other agent and no
  token of the configuration is touched. The agent stays in the list, so the log still names it.
  What it asked for and still waits is marked "agent withdrawn" and can only be refused.
- **How a token is checked**: the tokens of the configuration first, then the agents, by hash, in
  constant time, from a copy kept in memory that is dropped whenever an agent is added or
  withdrawn. When the store cannot be read, an agent's token is refused.
- The Modes page says, for each mode, how many agents have a token of their own for it.
- Data API: `GET /api/agents`, `POST /api/agents`, `POST /api/agents/<id>/withdraw`;
  `GET /api/calls?agent=<id>`.

### What the models cost

- **Every model call the application makes is recorded**: each run of a Studio job (chat, story,
  arc), each line of a character that answers by itself, and "try it" on the Settings page. A row
  has the job, the provider, the model, the effort, the number of requests, the tokens in and out,
  the tokens read from and written to the cache where the provider reports them, the seconds, and
  whether it worked or the class of the error. Never the prompt and never the reply.
- **A new page, Model use** (Records): the last 7 or 30 days by job, by model and by day, with
  tokens, failures and an estimated cost.
- **The cost is an estimate from a price list with a date.** Anthropic's models are in it. A
  model on your own machine costs nothing per token. OpenAI, xAI and a compatible server have no
  price in the list and show as "unknown": nothing is guessed.
- **The Now page warns** when a job has failed three times in a row, and when a character that
  answers by itself has reached its ceiling of answers for the hour.
- Studio API: `GET /studio/usage?days=<1 to 90>`, `GET /studio/usage/failing`, both for the
  signed-in operator.

Not in this change: the Studio still connects with the author token of the configuration, which
is also the secret the two services share.
### Support tickets

A player's problem is a ticket, from their first message to their answer to "is it fixed?"
(issue #136). Not released yet: no version, no tag.

**Read this before you update a running server.**

- **The support mode no longer makes a change by itself, and no longer parks one.** A call of its
  that changes the game is refused unless it is the next call of a ticket's approved plan. An
  agent with the support token has to work through `nge_ticket`: give it the new prompt (the
  Modes page, or the `system_prompt` prompt the server serves) and the guide
  `swg-source-support`.
- **A support call that was waiting for a person when you update is refused when it is approved**,
  with "open a ticket". Decide what waits on the Approvals page before you update, or let the
  agent open a ticket for it afterwards.
- **Store migration 13**: the tables `ticket` and `ticket_entry`, and a column `ticket` on
  `tool_call`. It is applied at the first start.

What is new:

- **A ticket** (`nge_ticket`, for the support mode and the developer): who, what they say is
  wrong in their words, and a timeline. It moves through raised, verified, planned, approved or
  refused, done, confirmed, closed; and it is closed as fixed, not a fault, cannot fix or no
  answer. It is kept in the store, so it outlasts the agent's conversation and a restart.
- **Verified means read.** `verify` records what the agent found, and the service keeps the read
  calls it made for that player since the ticket's last entry with it. With no read it is
  refused. What cannot be checked by reading is recorded as "could not be verified", with why,
  and the person who decides a plan reads that.
- **The fix is a plan: the exact tool calls.** A plan cannot be written before something was
  verified. It holds only calls that change the game, only for the ticket's player. A call the
  role may not make (credits, an item that is not a quest item, more than one) refuses the whole
  plan when it is written, with the reason, and nobody is asked.
- **A person approves the plan as a whole.** It is one approval, on the Approvals page and on the
  ticket's own page, shown with the player's words, what was verified and each call as lines to
  read. Approving it runs nothing. `act` then makes the plan's calls one at a time, each exactly
  as approved; a failed call stops the plan there. A plan nobody decides expires like any
  approval, and the ticket goes back to verified.
- **The player is asked, by tell.** `ask` sends "is it fixed?" after the plan's last call, the
  answer is the player's next tell, and `confirm` records it with their words. A ticket is not
  closed as fixed before the player was asked and said yes. A window with yes and no buttons
  (issue #151) and a ticket opened by the game's own `/report` command are not built.
- **A "Tickets" page** in the group "In the game": tickets by state, what waits for a person
  first; and one ticket's page with the whole record, where a person approves or refuses the
  plan, adds a note, and closes the ticket. "Ticket" and "Plan" are on "What the words mean".
- **The activity log says which ticket a call belongs to**: the reads a verification kept, the
  calls to the ticket, and the calls of its plan, which carry "approval n: approved by ...".
- The support mode's prompt and the new guide `swg-source-support`: verify by reading first,
  never compensate beyond what was shown to be lost, write the plan, wait, act, ask, close with a
  summary a stranger can follow. The limits are the service's; the prompt is the order of work.

How far it was tried: the rules, the store on SQLite and PostgreSQL, the data API and the pages'
rules have automated tests, and the whole path runs against the made-up game through the support
role's view: a report of a lost quest item, the reads attached, a plan with credits refused, a good
plan waiting, an unplanned call refused, the approved call made once, the player asked and
answering, the closed ticket read back as a complete record, and a restart of the service between
every step. Without a game, the service was started with a support token and worked over MCP
(open, a refused plan, a waiting plan, `act` before and after the approval), and the pages were
driven in a browser: the list by state, a plan approved on the ticket's page and one refused with
a reason on the Approvals page, a note, closing as fixed refused with the reason and closing as
not a fault, and a made-up ticket that went the whole way. With no game no call of a plan can
succeed, so the page showed the failed call and the plan standing at that call. Not tried: in the
game, with an agent and a player.

### Names checked

Finding F6 of the design review (issue #139). Needs no change to the game and no migration.

- **One checking layer for names.** Every tool that names game data looks the name up in the
  game's own tables before anything is sent: `nge_scene` and `nge_spawn` (the creature),
  `nge_grant` (item, object template, skill, xp type, buff), `nge_chronicle` (each task's relic
  and target, each reward, in every quest of a chain), `nge_prop` and `nge_narrate` (the object
  template), `nge_world` (the creature, a cast entry's too, or the object), `nge_quest`,
  `nge_badge`, `nge_collection`. A name the game does not have is refused as the story check
  refuses it: `the game has no creature named "crime_lord". Names with "crime": criminal,
  crimelord_guard. Nothing was sent to the game.` The refusal comes before a call is parked for
  a person's approval.
- **Content too.** An arc is refused as a draft while a world change or a phase's reward names
  what the game does not have, and so is a cast entry with an unknown creature. A playable story
  was checked already; its xp rewards are now checked as well, and it uses the same layer.
- **Never blocks.** When the game is down or a table cannot be read, the tool goes on and its
  result says `name not checked`, as places do. Answers are kept for five minutes.
- **A world change by hand with an unknown creature is refused** before it is saved. It used to
  be saved, sent, refused by the game and tried again every ten minutes.
- **What a character knows.** A cast entry has a detail `knows`: short facts, a row each on the
  Canon page. A world change's `about` gives who the character is on its first line and one fact
  on each line after it. A character that answers by itself is sent them as a block of their own
  and told that it knows nothing else of the world, and to say so in character.
- **"Try it" for a character's voice is six questions.** A made-up character with five facts is
  asked three things it can answer and three it cannot. The Studio grades each reply by rule,
  without a model, and the Settings page shows the six replies with passed or failed and the time.
- The message for an arc that cannot be saved now reads "names something this game does not
  have, or puts something where no player can stand".

## Server 0.33.0, plugin `swg-source-nge` 0.12.0

### Modes

Developer, QA, support and game master as roles with limits and an approval policy (issue #135).
Not released yet: no version, no tag.

**Read this before you update a running server.**

- **The main token is the developer mode, and it asks nobody.** Its risky calls used to wait for
  a person; now they run. Developer mode is for the owner alone: a player's message must never
  reach an agent that holds the main token. If your in-game agent holds it and players can write
  to it, either set up a second agent for them first (below), or keep the old behaviour with
  `"approvalPolicy": { "developer": "risky" }` in the settings file, or by choosing "Risky actions
  wait" for Developer on the Modes page.
- **Old role names work for this release only.** `director` and `stage` are now `gamemaster`;
  `storyteller` and `companion` are now `narrator`. A token set as `SWG_MCP_TOKEN_DIRECTOR`,
  `_STAGE`, `_STORYTELLER` or `_COMPANION` opens the new role, and the server says so in its log
  at start and on the Modes page. A `stage` token therefore opens more than it did (the game
  master's tools). `approvalPolicy` and `approvalHours` entries under an old name apply to the new
  role, and a call parked under an old name still runs. Rename the variables to
  `SWG_MCP_TOKEN_GAMEMASTER` and `SWG_MCP_TOKEN_NARRATOR`: the old names stop working in the
  release after this one.
- **The log says `developer`, not `gm`**, for the main token's calls and approvals. Rows written
  before keep `gm`; `nge_approval` and the run of an approval read both.

What is new:

- **A role is four things the service enforces**: its tools, its limits, its approval policy, and
  who it may act on. A call outside a role's limits is refused before the tool runs. It is not
  parked, and a person's approval cannot get it through: an approved call is checked again when
  it runs.
- **Six modes**, each with a token of its own: `developer` (the main token: everything, nobody
  asked), `qa`, `support`, `gamemaster`, `author`, `narrator`.
- **QA** (`SWG_MCP_TOKEN_QA`) reads everything and changes only the characters on a test list.
  A change to anyone else, or one that names no character, is refused. `nge_eval` in the read and
  change modes only. A protected character cannot be a test character.
- **Support** (`SWG_MCP_TOKEN_SUPPORT`) reads a player's state and has a short list of fixes:
  move, heal, revive or unfreeze a character; grant, complete or clear a quest; advance a step of
  a game master's quest; give back one quest item (an item the game's own quest tables name).
  Every change waits for a person; its `nge_tell` to the player does not. It can never give
  credits, skills, experience, buffs or any other item.
- **Game master** (`SWG_MCP_TOKEN_GAMEMASTER`) is the director and the stage manager as one, for
  a single in-game agent: stories, scenes, actors, chronicles, props, narration, arcs, the world.
  No `grant`, `sql`, `eval`, `console`, `restart`, `backup`, `player`, `objvar` or `qatool`.
- **Who a role may act on is one rule**, checked for every call before the tool runs, from the
  arguments that name a character (`player`, `to`, `target`): anyone, the test characters only,
  or nobody.
- **Each mode has a prompt written for its job**, served as `system_prompt` to an agent that
  connects with its token. `prompts/swg-source.md` is now the developer mode's.
- **The Modes page** of the web application (Setup): each mode as a card, with what it is for,
  its tools, its limits, what waits for a person, who it may act on, and whether a token is set.
  The approval policy of each mode and the test characters are chosen there, kept in the
  database, used from the agent's next call on, and kept across a restart. The settings file's
  values (`approvalPolicy`, and the new `testCharacters`) are the defaults until something is
  saved. Saving is one of the operator's actions (`SWG_MCP_WEB_ACTIONS`).
- A mode's own policy applies when the settings file gives none for it: developer and QA `none`,
  support `all`, the others `risky`. A `default` in the file still wins over a mode's own.
- Data API: `GET /api/modes`, `POST /api/modes/:role`.
- Store migration 12 (table `setting`). Numbers 10 and 11 are taken by other branches; migrations
  are now applied by number, each when its number is missing, so the order in which the branches
  merge does not matter.
- **Plugin `swg-source-nge` 0.12.0: two agents behind one in-game name.** New channel settings
  `ownerAgentId` and `owners`: a tell that the host routes to the owner's agent is dispatched only
  when its sender is one of the owner's characters. The plugin cannot choose an agent's token;
  the host's bindings choose the agent, and the channel refuses a wrong choice. The set-up, with
  the host's `mcp.servers`, tool allow lists and `bindings`, is in the plugin's README ("Two
  agents") and in docs/stack.md ("Modes, and which message reaches which").

Left for later: support tickets (issue #136), a token for each agent (issue #141), an undo for QA.
The day's budget of an agent is counted under its role's name, so on the day of the update what
the main token gave as `gm` is not counted against `developer`.

### Budgets

What the game master may give is counted over time (issue #137).

- **Everything given is recorded**: each grant, quest reward and arc payout, with when, who gave
  it (role and client, and the person behind it), to whom, what, what it is worth in credits,
  where it came from (a tool call, a quest, an arc and phase) and the approval that released it.
  A quest's rewards are recorded as promised when the quest is written and count from then; the
  promise becomes the gift when the quest completes and is dropped when it is abandoned.
- **A reward table by level**, from the game's own data: in credits, three times what a destroy
  mission from a terminal pays at the character's level; in experience, what a tier 3 quest pays.
  At level 34 that is 10,137 credits and 14,850 experience. A grant, a quest's rewards or a
  playable story started for a character that is above it waits for a person.
- **Three budgets**, in credits' worth (credits as they are, 10 experience as 1, an object as
  1,000, a skill as 5,000, a buff as 100): `budgetCharacterDay` (100,000), `budgetAgentDay`
  (300,000) and `budgetArc` (500,000). An agent's call that would go over one is parked with the
  numbers as the reason ("this would bring kira to 104,000 of 100,000 credits today"). A person's
  own action runs and is recorded.
- **An arc's payout stops at the arc's budget**: a payout that would go over it pays nothing, is
  settled as not paid, and the arc's log says so. An arc whose phases pay one character more than
  the whole budget cannot be approved or started.
- **A line in an arc's ledger needs a reason**: `nge_arc action=credit`, or `count` with a
  player, by an agent is parked unless the game reported something that character did since the
  phase began, or they completed a quest written for the arc.
- **Lower defaults**: `creditsCap` is 10,000 (it was 1,000,000) and `bulkCount` is 5 (it was 10).
  **A server that relied on the old defaults sets them in its settings file.**
- **The Given page** (Records): totals by day, by agent and by character, the largest receivers,
  each gift with its story, arc and approval, and today's budgets. A character's page shows what
  is left of their day, an arc's page its budget.
- `nge_history player=…` ends with what the character was given and what is left of their day;
  `nge_arc action=read` shows what is left of the arc's budget.
- Data API: `GET /api/given?days=`; `budget` and `given` in `/api/characters/:name` and
  `/api/arcs/:id`.
- Store migration 11 (table `gift`). Migration 10 is the news' (issue #131); the two apply in
  either order.
- Not changed: every credit is still paid from the game's `betaTest` money account. Paying story
  rewards and support compensation from accounts of their own is a change to the bridge script in
  the game's scripts.
## Server 0.32.0

### The news

The server has news (issue #131, step 1). Nothing in the game changes yet.

- The service keeps **headlines**: one or two sentences, for a planet or for everywhere, news for
  seven days. It writes one by rule when an arc starts, when a phase's count passes half, when a
  phase ends (the outcome that was given, who took part, what comes next) and when a character
  finishes a playable story. They are built from the titles and outcomes the author wrote.
- An **edition** is the newest six for a planet with those for everywhere. Agents read it in
  `nge_situation` under IN FORCE (`news:` lines). A character that answers by itself is told the
  edition of its planet, so a player can ask it for news.
- New tool `nge_news`: `read` (every role), `add` and `remove` (the director and the main
  token). A headline an agent adds is read by every player there, so it waits for a person on
  the Approvals page like a broadcast does; one a person writes on the News page is published at
  once.
- New page **News** under "In the game": each planet's edition as a player reads it, every
  headline with the arc or story it came from, a form to write one, edit and remove. A switch
  says whether characters are named ("Kira and Tobin") or described ("a smuggler and a pilot");
  the setting `newsNames` is its starting value.
- Data API: `GET /api/news`, `POST /api/news`, `POST /api/news/<id>`,
  `POST /api/news/<id>/remove`, `POST /api/news/names`.
- The service sends each running planet its edition with a new bridge verb, `news`, when it
  changes and after a restart of the game. The game does not have the verb yet: the service
  notices, says so once in its log, and asks again after the game's next start. The game's side
  (a script on the NewsNet terminal, one line of its template, the verb) is written out in the
  appendix of `docs/proposals/news-terminals.md` and is not applied.
- Store migration 10 (a `news` table), after 9 (approvals). Migrations are applied by number,
  and the schema version a server reports is the highest number it knows.

### Places checked against the game

A point is asked about on its planet's game server before anything is put there (part of issue
#138, which stays open). Needs no change to the game.

- **Before a world change, a prop, or the waypoint of a find task or a story's scene is placed**,
  the game says whether a player can stand at the point: not under water, not on a steep slope,
  not inside a building, not walled in. A bad point is moved to the nearest good point the game
  finds within 15 m, and the result says `moved from … to … because …`. Further than that, it is
  refused with the reason and the nearest good point.
- **A draft with a bad place is refused**: a playable story's scene and find steps, and an arc's
  world changes, when saved by an agent or in the web application; an arc again when approved.
  The refusal names the place, the reason and the point to use instead.
- **`nge_catalog kind=place` with a point as the query** (`naboo -4860 4160`) answers for one
  point: `a player can stand here`, or what is wrong and the nearest good point.
- **In the web application**, a line under every planet, x and z says the same, with "Use it" to
  take the good point. `GET /api/places/check?planet=&x=&z=` serves it.
- A planet with no game server running cannot be checked: everything works as before and the
  answer says "not checked".
- Water, slope and height are exact. "Inside a building" is an estimate from the buildings'
  bounds and the game's one working collision query (a 4 m sphere): a street narrower than about
  8 m can read as walled in. The design document says what each question rests on. The natives
  `isValidLocation` and `getCollidesWithObject` are not used: in the game's source the first
  always answers yes and the second always no.
- **Tried once against a live game** (six points in Theed, read-only). It tells a building from
  open ground, passes a cantina's own point on the map, and refuses a point below the edge of the
  city's platform. **It does not detect the case that began this**: the two points believed to
  be inside the palace wall read exactly like the open plaza. World geometry that is not an
  object is not seen. Issue #138 stays open until that wall is detected, or shown in game not to
  have been one.
- **The place picker says which planets have not started.** The game starts some planets at boot
  and the others when a player first travels there, and a map can only be read from a planet that
  runs. `GET /api/places` lists them as `notStarted`, and the picker shows them, not selectable.
- The map reader and the place checker share one way of compiling a reading method once and
  running it on a planet's game server.
- Left out: a list of spots that were used and seen to work.

## Server 0.31.0

A risky action waits for a person (issue #134).

- **The `confirmed_by_owner` argument is gone** from every `nge_*` tool, and `allow_protected`
  from `nge_eval`. An agent could set them itself, on the word of whoever wrote to it. A call
  that still sends one is treated like any other: the argument does nothing.
- **A risky call is parked.** A large or bulk grant (also as a quest's reward), any change to a
  protected character, a broadcast to a planet or the galaxy, starting or cancelling an arc,
  placing or removing a world change, the stop switch, a dangerous or destructive eval, and
  stopping or restarting the game answer at once with "waiting for approval 17". Nothing is sent
  to the game. The service keeps the call with who asked, its arguments and the reason.
- **A person decides on the new Approvals page** of the web application ("In the game"; the
  number waiting shows beside its name on every page). Approve runs the call at once, with the
  arguments it was parked with, as the role that asked. Refuse means it never runs. One that
  nobody decides expires after 24 hours.
- **`nge_approval`** (every role holds it): an agent reads how its own parked calls stand, and
  what an approved one answered. Nobody approves through a tool.
- **The operator is a person.** What they do in the web application runs at once and is listed
  with the approvals as decided by them. The "I am the owner" checkboxes are gone from the pages.
- **The activity log says who approved**: the run of an approved call is recorded under the
  asker's role, its result beginning "[approval 17: approved by operator]".
- **A policy for each role**: `approvalPolicy` in the settings file is `none`, `risky` (the
  default) or `all` (every call that changes something), for every role or per role;
  `approvalHours` sets how long an approval waits. See docs/mcp-server.md.
- A waiting approval survives a restart of the service. A call that was running when the service
  stopped is marked failed and is not run again.
- Data API: `GET /api/approvals?state=`, `POST /api/approvals/:id/approve`,
  `POST /api/approvals/:id/refuse`. Deciding needs the operator's actions to be on.
- Store migration 9 (table `approval`).
- The Core3 driver has no store: `precu_*` tools keep `confirmed_by_owner` as it was.
- For an agent's instructions: replace "ask the owner, then set `confirmed_by_owner`" with "the
  call is parked; tell the player a person is being asked; check with `nge_approval`". The
  guides and the system prompt example say so now.

## Server 0.30.0, plugin `swg-source-nge` 0.11.0

The characters of a story's scene answer for themselves.

- When a player speaks in a scene of a story the server runs, one of the scene's characters
  answers with one line from the model of the job "A character answering a player" (renamed from
  "A placed character answering a player": it is the same job). The one who is named answers, or
  else the one the scene's lines belong to. It is told the quest, the scene and its own lines.
- Such a scene's id starts with `sv-`. On a server without the Studio service nothing changes:
  the id starts with `st-` and the in-game agent is woken to answer.
- The agent's brief for such a story says that it has no part in the talking.
- **Plugin 0.11.0**: events of an `sv-` scene wake nobody. Install it with 0.30.0.

## Server 0.29.1

The Studio's use of the Strands SDK, checked against its current documentation.

- The Studio reconnects to the game master service by itself after that service restarts, and
  reads the tool list again at the start of every turn. It used to need a restart of its own.
- The activity log names the Studio as the caller (`swg-gamemaster-studio`). For any caller that
  does not say who it is in the connection, the name is taken from its `User-Agent`.
- On Claude, the authoring agent's instructions and tool definitions are cached: a turn is many
  requests with the same beginning.

## Server 0.29.0

The planets' own maps. Needs no change to the game.

- **The map a player sees in game is read from the game**: banks, cantinas, cloning and medical
  centers, starports, shuttleports, trainers, points of interest, player cities, with their
  coordinates. Each planet's game server is asked, and the answer is remembered.
- **"Pick from the game's map"** in the web application, wherever a planet, an x and a z are asked
  for: a place in the canon, a step of a story, a quest's task, a world change, a tool's
  arguments. Choose the planet, the kind of place and the place.
- **`nge_catalog kind=place`** also searches the maps: by a kind of place (`cantina`), a name
  (`mos eisley`) or both. The Studio is told to use it.
- `GET /api/places` serves the maps; `?refresh=1` reads them from the game again.

## Server 0.28.0

The web application's pages in groups, with names that say what they hold. No tool changed.

- **Navigation in four groups**: Write (Studio, Canon, Arcs), In the game (Now, World, Stories in
  play, Characters), Records (Agent activity, Game log, Changes), Setup (Tools, Settings, What the
  words mean).
- **Renamed**: Stories is "Stories in play", Activity is "Agent activity", Events is "Game log".
  The addresses of the pages are the same.
- **What the words mean**: a page that explains every term with an example, and the ten kinds of
  canon entry: what each is, an example, and what is done with it. The same table opens on the
  Canon page, and the kind picker shows the example.
- A kind is shown by a plain name: `cast` is a character, `event` a server event, `story` a
  playable story, `chronicle_template` a quest template.
- **Who an arc is for**: an arc has an optional line, `data.audience`, naming who it concerns when
  that is not everyone: a faction, a planet or several, a guild, a few characters. Agents are told
  with the arc (`FOR:` in `nge_arc action=read`, `[only for: …]` in the situation report) and
  stage it only for characters it fits.
- A character that answers by itself is given the speaker's name as it is spelled.
- Played since 0.27.0: a character that answers by itself was talked to in game.

## Server 0.27.0, plugin `swg-source-nge` 0.10.0

A placed character that answers by itself. Needs no new bridge verb.

- **`answers`** on a world change of kind `npc` (`nge_world action=place`, or a phase's `world`
  list): when a player speaks near the character, this server asks a model for one line and the
  character says it. No agent is woken. The character needs `cast` or the new `about`.
- **Settings**: a fourth job, "A placed character answering a player".
- The model is given the character's entry, the arc's current phase and the last lines said. It
  has no tools. One answer at a time for a character, at most 120 an hour.
- The World page shows the last lines said with each such character. The Game log page (then called Events) shows
  `answered` and `unanswered`, with the reason.
- `SWG_MCP_VOICE_URL` on the game master service points at the Studio service; the compose file
  sets it. Without it, `answers` is refused with the reason.
- **Plugin 0.10.0**: events of a character that answers by itself (scene ids that start with
  `wv-`) no longer wake the agent. Install it with 0.27.0, or the agent answers as well.

## Server 0.26.0

No page asks a person to type JSON. No tool changed.

- **Tools page**: a tool's form is drawn from the tool's own schema. A list (a quest's tasks, its
  rewards) is rows with Add, Remove, Up and Down. A group is its fields. Named values are rows of a
  name and a value. Only the fields of the chosen action or kind are shown, read from what each
  field's description says it belongs to; the rest are one click away.
- **Canon editor**: the box "Structured fields (JSON)" is gone. A place has Planet, X and Z. A
  character has "Appears as" (its creature) and "Bearing". Any other detail is a name and a value
  that is text, a number, or yes or no.
- **A story's quests and steps can be changed by hand** in the canon editor, with the fields the
  Studio fills in.

## Server 0.25.0

Settings: where models come from, and which model does which job. No tool changed.

- **A Settings page.** Providers: Anthropic, OpenAI, xAI, another OpenAI-compatible server, Ollama.
  A provider gets an API key (or, for a local one, an address). Each job (Studio chat, writing a
  story, writing an arc) gets a provider, one of its models from the provider's own list, and an
  effort. "Try it" sends one short request and shows the answer and how long it took.
- Keys are encrypted before they are stored and are never sent to the browser.
- Signing in with a Claude, ChatGPT or Grok subscription is not offered: the providers allow other
  applications an API key only.
- **The Studio asks what you are making** (anything, a story, an arc) and uses that job's model.
- The Studio stops a turn when the same step is refused three times in a row for the same reason.
  A local model had spent nine minutes and 28 attempts on one draft.
- A refused scene beat says what it holds ("it has say and emote together", "it has none of ...
  (it has: actor, text)"), which is what that model could not work out.
- The Studio's instructions: no hunt for the enemies a scene already fights, no level or reward
  the person did not ask for, and a last read of the telling against what was saved.
- Watched since 0.23.1: world changes were put back after a restart of the whole game.

## Server 0.24.1, plugin `swg-source-nge` 0.9.1

What the first story played in game showed.

- **`nge_catalog kind=place` found nothing**: the game's tables have Windows line endings. Fixed.
- A catalog search lists the rows whose name is asked for before the rows that only mention it
  ("thug" used to open with 791 rows of other creatures).
- A scene's defeated characters are left where they fall, and those still standing leave 45
  seconds after the scene is over, not in the same second.
- **Plugin 0.9.1**: a scene of a story the server runs wakes the agent only when the player speaks
  to one of its characters. Its fight no longer does: the agent had added lines of its own.

## Server 0.24.0

A complete, playable story from one description. Needs no new bridge verbs.

- **Kind `story`**: quests made of steps (`message`, `go`, `hunt`, `find`, `scene` with its cast and
  its beats in order). `nge_draft` refuses one that is malformed or that names a creature, item,
  relic, object or planet the game does not have, with every reason and close matches listed.
- **`nge_story action=start`**: starts an approved story for a character (at their next login when
  they are offline). The service runs it from the game's events: it keeps a hunt's creatures
  standing, places the thing to find, places a scene's cast and plays its lines, and completes a
  scene when its fighters are defeated. `action=restage` sets the open step up again.
- **`nge_catalog kind=place`**: city centres and named spots with their planet and coordinates.
- A second draft with the title of an existing one is refused: a revision is the same draft. A
  place of the canon needs a planet and coordinates on the map.
- **Studio**: its instructions say how to write a story to the end; a turn that would end without
  a word is asked for its closing message, and failing that the person is told what was saved; a
  later turn is told which drafts exist. The reply limit is 16,000 tokens (was 4,096).
- **Web application**: a story's page shows what happens step by step and starts it for a
  character; a started story shows which quest and step the player is on.

## Server 0.23.1

Found when 0.23.0 ran against a live game.

- The arc's log says why a world change was put back: the game restarted, or only the thing was
  gone from the game.
- `nge_stop` counts and ends only scenes that can still be standing: within their own minutes,
  and not ones whose actors the game reported gone.
- A world change on a planet whose game server is not up is tried again every minute, so after
  a restart it is back as soon as the planet is; other refusals are still retried after ten.
- Under an hour, the time left in a phase is said in minutes (it read "1 h left" with five
  minutes to go).

## Server 0.23.0, plugin `swg-source-nge` 0.9.0

A world that changes with an arc. Store migration 8. Needs the GM bridge at swgsource-dsrc with
the `world` and `wake` verbs.

- **`nge_world`** (director): what the game master has put into the world for everyone.
  Characters kept at a place (standing or walking, named, attackable with a respawn, or listening
  for an agent), objects, and pushes on a region's war score. `list`, `place` and `remove` (with
  the owner's yes), `sync`.
- **A phase's `world` list.** Placed when the phase begins, taken out when it ends or the arc is
  cancelled. A cast entry of the canon can be placed by its id.
- **Put back by rule.** The game saves none of it. Every minute the service asks the game what is
  still there, and places again what a restart of the game or of one planet took.
- **`nge_stop`**, the stop switch: every running arc suspended and every live scene ended, with
  the owner's yes. Also a button on the first page of the web application.
- **A returning player's open story wakes the agent.** On a login the service has the game write
  a `story` event; plugin 0.9.0 turns it into a message naming the story.
- **Web application:** a World page; the arc's page shows each phase's changes and whether the
  game took them; the phase editor writes them.
- `/api/world`; `/api/arcs/<id>` returns `world`.

## Server 0.22.0

Who took part in an arc, and what they are paid for it. Store migration 7.

- **The ledger.** `nge_arc action=count` takes `player`, and `action=credit` names a character who
  took part without a count. A quest written with `nge_chronicle arc=<id>` adds the player when
  they complete it.
- **A phase's rewards.** A phase of an arc can carry `rewards` (items, credits, experience, a
  buff), written and approved with the arc. When the phase ends, everyone in its ledger is paid:
  at once when online, otherwise at their next login. A payout is claimed in the database before
  anything is granted, so it is never paid twice.
- **`nge_history`** (director, storyteller, companion): what the game master knows a character has
  done (stories, quests, finds, planets, arcs, payouts), or who took part in an arc.
- **Web application:** the arc's page shows who took part in each phase and what each is owed,
  names a character as having taken part, and writes an ended arc again as a new draft; the phase
  editor sets a phase's rewards; a character's page lists their arcs.
- **Fixed:** two processes starting together on an empty or older PostgreSQL store could both
  apply a migration, and one failed. Migrations now run in one transaction under a lock.
- `/api/arcs/<id>` and `/api/characters/<name>` return `ledger` and `payouts`;
  `POST /api/content/<id>/copy` makes a new draft from any piece of the canon.

## Server 0.21.0

Objectives in any order. Needs the GM bridge at swgsource-dsrc 7512827.

- **`with_previous`** on a chronicle task: it is open together with the task before it, the
  journal shows both, and the player does them in either order. Up to four together, one travel
  task among them.
- **`nge_chronicle action=advance` takes `task`**, the number of the task to complete; it is
  refused for a task that is not open.
- The quest's events and a prop name tasks by their number, in the order they are done.

## Server 0.20.1

- **`nge_online` no longer misses a character who is idle in chat.** The chat server logs an
  avatar out after about ten minutes without chat, while the character is still in the world;
  the tool read only the chat server's log, so it could say "nobody online" with someone in the
  game. It now also reads the game's own login and logout events and shows the union. The
  restart guard uses the same list.

## Server 0.20.0, plugin `swg-source-nge` 0.8.0

Things to find. Needs the GM bridge at swgsource-dsrc 6679f36 (the `prop` verb).

- **`nge_prop`** places an object for one character to find: next to them, or at a place on
  their planet. Opening or using it shows your text, is reported as a `prop` event and logged in
  the story. It removes itself once found or when its time runs out. 41 tools; the `director`
  role holds it.
- **Find tasks.** A chronicle task with `find: true` and no relic is an objective the game
  cannot complete by itself; a prop placed for it completes it when the player opens it, and
  not before.
- **Plugin 0.8.0.** The agent is told when something it placed was found.

## Server 0.19.0

- **`nge_situation full=true`**: who the character is beyond their class. Expertise chosen,
  pilot, beast master and chronicler careers; the weapon with its damage and what is worn;
  vehicles, mounts, pets and ships; residence, city, guild and title; the war record; badges and
  places visited. A weapon far above anything the game hands out is marked OUT OF SCALE, so an
  agent does not build a fight around it. Needs the GM bridge at swgsource-dsrc ce81309 or later
  (the `full` option of `situation`).

## Server 0.18.0, plugin `swg-source-nge` 0.7.0

The game reports how a quest moves on, and a quest can pay and continue by itself. Needs the GM
bridge with chronicle events (swgsource-dsrc at 155e04a).

- **Chronicle events.** The bridge's watcher on each quest the game master wrote reports
  activated, each task, complete and abandoned. The service stores them, and logs each in the
  story the quest belongs to.
- **Rewards.** `nge_chronicle` takes `rewards`: items, credits, xp, a buff. The service grants
  them when the game reports the quest complete, once, under the grant rules, with no agent
  connected.
- **Chains.** `then` is the quest that follows, with the same fields; it starts when this one
  completes. Up to five in a chain. An abandoned quest pays nothing and ends the chain.
- **Plugin 0.7.0.** A quest of the agent's own that is completed or abandoned sends it one
  message, so the story can go on.

## Server 0.17.3, plugin `swg-source-nge` 0.6.0

Found in the first story an agent ran end to end in game: the player answered the actor aloud, and
nothing answered until they sent another tell.

- **Plugin 0.6.0: a live scene wakes the agent.** The tells channel also follows the bridge's
  events file and passes what a scene's actors sense (heard, attacked, half health, nearly
  defeated, defeated, a gift) to the agent as a message from the player who caused it. No
  automatic reply and no notices go to the player for these; a player whose turn is running gets
  none.
- **Server 0.17.3:** the scenes guide says what such a message is and how to answer it.

## Server 0.17.2

- A role's `nge_read` and `nge_find` reach the game's data only (`dsrc/`, `serverdata/`).
  The server's runtime folder, with its configuration, stays with the main token. An authoring
  model had opened a configuration file while looking for a place name.

## Server 0.17.1

Found by asking a local model for an arc on a live server.

- The studio explains a model's failure for a person. A tool call the model server cannot read
  (smaller local models write these for long structured content) now says so and what to try.
- `nge_draft` describes an arc's phases in its schema, so a model sees their shape.
- A phase's `days` and `count` sent as text ("3") are taken as numbers.

## Server 0.17.0

Arcs: a story for the whole server, in phases, with the service as the clock.

- **An arc** is canon of kind `arc` whose structured fields list its phases: each a title, what is
  true while it runs, and what ends it (days, a count, or an outcome). The phases are checked when
  the arc is written, by a person or by `nge_draft`.
- **`nge_arc`** runs it: list, read, start and cancel (with the owner's yes), count, note,
  advance, suspend, resume. 40 tools. The `director` role holds it.
- **The clock.** Every minute the service ends each phase whose days are over, with no agent
  connected, and across restarts. Store schema 6 (`arc_run`, `arc_log`).
- **Every agent sees the phase in force**: `nge_situation` and `nge_canon` name each running
  arc, where it stands and what its phase says.
- **Pages.** Arcs, and one arc: its phases, the count, the log, and the actions. The canon's
  editor has a phase editor for arcs.
- Guide `swg-source-arcs`: running an arc, and designing a phase.
- `nge_console` can be run from the web application: it only reads.

## Server 0.16.0

People can act from the web application, through the same tools as the agents.

- **The operator's actions.** `POST /api/tools/<name>` runs a tool for a person: the tool's own
  guards apply and the activity log records the call under the role `operator`.
  `SWG_MCP_WEB_ACTIONS` switches it (default: on behind a password, off when the data API is
  open). Code in the game, QA commands, console commands and restarts are never run from the web.
- **Pages.** A story: add a note, rewrite the brief, close, archive. A character: ask the game for
  the situation, the sheet and the journal quests; abandon a quest. Changes: the change journal,
  with End scene and Undo. Tools: every tool with its roles and a form to run it.
- **Stories end three ways.** `nge_story action=close` takes `result`: done, failed or
  abandoned. `action=archive` puts a closed story out of the lists; `status=archived` lists
  them. Store schema 5.
- The web application follows the system's light or dark setting.
- The studio's authoring agent is told never to make up coordinates, templates or ids.

## Server 0.15.0

The studio: people and an authoring AI write the world, and in-game agents use it.

- **The canon.** Content records (setting, theme, server event, cast, place, story, scene and
  chronicle templates, arc) with versions and states. `nge_canon` reads what is approved;
  `nge_draft` writes a draft; a person approves. `nge_situation` names the themes and server
  events in force. 39 tools.
- **The `author` role**: reads the game and the canon, writes drafts, nothing else.
- **The web application is React** (shadcn/ui, assistant-ui, built with Bun), in its own image,
  `swg-gamemaster-web`, which is also the stack's one entry: `/`, `/api`, `/studio`, `/mcp`.
  Pages: Now, Studio, Canon, Stories, Characters, Activity, Events. The plain HTML pages that the
  game master service carried in 0.14 are gone.
- **The studio service**, a third image, `swg-gamemaster-studio`: Python 3.15, FastAPI, Strands
  Agents, typed and checked with ty. A chat with an authoring agent that is an MCP client of the
  game master service. Models: Anthropic, OpenAI, or a local Ollama.
- **The data API can run without sign-in** (`SWG_MCP_WEB=open`) for a trusted network; the
  operator password is optional.
- `deploy/compose.yml`: the whole stack with its own PostgreSQL.

## Server 0.14.1

No code change. Adds `docs/proposals/studio.md`: the web application in React, shadcn and
assistant-ui built with Bun; a Python agent service behind a chat; content that admins author with
the AI (setting, themes, server events, templates, cast) and the in-game AI uses. The platform
proposal records the plain pages of 0.14.0 as a first view to be replaced.

## Server 0.14.0

Platform steps 2 to 4 (`docs/proposals/platform.md`).

- **A web application** at `/` on the server's port, switched on by `SWG_MCP_WEB_PASSWORD`: Now,
  Stories, one story's timeline, Characters, Activity and Events, updating live. Read-only, behind
  an operator sign-in, with its API under `/api`.
- **Event intake.** The server reads the game's event file into the store every few seconds and
  saves its place, so a restart loses no event. `nge_scene_events` hands out scene events from the
  store, once each, across restarts.
- One reader of the event file where there were several: a line can no longer be read twice by
  two waits at the same moment.

## Server 0.13.0

First step of the platform (`docs/proposals/platform.md`).

- **The store runs on PostgreSQL** when `SWG_MCP_DATABASE_URL` is set, and on the SQLite file
  otherwise. The server creates and updates its own tables. `--import-store <file>` copies a
  SQLite store into the configured one.
- **Activity log.** Every tool call is recorded: who (role and client), tool, arguments, result,
  failed or not, duration, and the story and character it named. `nge_activity` reads it. 37 tools.
- The README is rewritten around what the server does today.

## Server 0.12.0

- **Fix: a game-master chronicle no longer opens the rating window.** The quest was credited to an
  author with no account, so the game treated it as another player's: it asked the player to rate
  it and paid the chronicler's share to the player, with chronicle tokens on top. The bridge now
  gives the quest the player's own account id (swgsource-dsrc at 0c57c03). The journal still shows
  the chronicler's name. Quest experience is half what it was; other rewards are granted by the
  game master.
- Two proposals: `docs/proposals/platform.md` (a web application, PostgreSQL, one address) and
  `docs/proposals/game-systems.md` (what the engine lets a game master drive, checked in its code).
- The chronicles skill says what the game pays, how a kill counts, and what a logout breaks.

## Server 0.11.0

- **The repository is `swg-gamemaster`** (it was `swg-mcp`), and the image is
  `ghcr.io/magaoidh-swg/swg-gamemaster`. GitHub redirects the old repository address; the old image
  name stops at 0.10.0.
- "Game master" everywhere, in place of "dungeon master". `docs/design/dungeon-master.md` is now
  `docs/design/game-master.md`. The Core3 fork's Lua module keeps its name `DungeonMaster` until
  that server changes it.
- No change to tools, settings or environment variable names (`SWG_MCP_*` name the MCP endpoint).

## Server 0.10.0

- **Roles (SWG Source).** A second kind of token: `SWG_MCP_TOKEN_DIRECTOR`, `_STAGE`,
  `_STORYTELLER` and `_COMPANION` each open the server with only that role's tools, instructions
  that say so, and a system prompt written for the role. The main token is unchanged.

## Server 0.9.0

- **`nge_story`: story memory.** The storyteller's brief and a log of each story are kept by the
  server in one SQLite file in its state folder (`stories.db`), so a story outlasts the agent's
  conversation, a restart, and a player's absence. Actions: open, note, read, list (with who is
  online), brief, close. `nge_scene` and `nge_chronicle` take `story=<id>` and log what they
  create. 36 tools.
- `nge_catalog kind=relic` rows no longer show the collection table's slot numbers.
- The `nge_chronicle` description is shorter: a host had cut it off.

## Server 0.8.1

No code change. Adds `docs/design/dungeon-master.md`: the solution design of the storytelling
side, with diagrams. Released so that the published image and files equal the repository.

## Server 0.8.0

- **`nge_situation`.** One read-only call tells a storyteller where a character is, how the
  Galactic Civil War stands there, who the character is, and who and what is nearby. A `setting`
  entry in the server configuration adds the owner's note on what is particular about the world.
- **`nge_chronicle`.** Writes a quest into a player's journal with the game's Chronicles system:
  kill, travel, comm message, craft and PvP tasks on existing relics, a waypoint on any task, a
  chosen creature for a kill task, and status, advance and abandon for a running quest.
  `nge_catalog kind=relic` searches the relics.
- Skills `swg-source-storytelling` and `swg-source-chronicles`. 35 tools.
- GM bridge: verbs `situation` and `chronicle`.

## Server 0.7.1

From the first scene an agent ran by itself on a live server:

- `nge_actor` on an actor that was defeated, expired or removed says so at once; before, the call
  was accepted and no result came.
- A reaction always writes a `reacted` event, with the line it said. A hit that kills the actor is
  marked `lethal` and runs no reaction.
- For ten seconds after it appears an actor reports `near` once and no `left`.

## Server 0.7.0

- **Scenes (SWG Source).** Four tools for encounters an agent directs: `nge_scene` spawns actors,
  `nge_actor` makes one speak, move, fight, stand down, flee, or loads a reaction that runs at
  once, `nge_scene_events` waits for what the actors sense (speech, players coming and going,
  combat, gifts, emotes), and `nge_narrate` shows a player free text as a message, pop-up, comm
  call or mail. 33 tools.
- GM bridge: verbs `scene`, `actor`, `narrate`, the actor script `gm.gm_actor`, and `scene`
  events.
- Skill `swg-source-scenes`.
- First step of the living-world design (`docs/proposals/living-world.md`).

## Server 0.6.2

Two `precu_find` examples used paths the tool does not search (it searches under `scripts/` only).
Found by running the Core3 driver against a live Core3 server.

## Server 0.6.1

No code change. Released so that the published image and files equal the repository after the
live-check records below were added.

## Server 0.6.0

- **Core3 driver.** The Pre-CU tools are served over MCP (`SWG_MCP_DRIVER=core3`, 18 tools), with
  use cases and examples, Core3 instructions, a `precu_guide` tool serving the nine Core3 skills,
  and the Core3 system prompt.
- **Seven more SWG Source tools**: `nge_faction`, `nge_badge`, `nge_collection`, `nge_objvar`,
  `nge_inventory`, `nge_lots`, `nge_broadcast`; `nge_player` gained kill, freeze, unfreeze,
  invulnerable and vulnerable. They need the bridge verbs of the same name on the game server.
- `precu_restart`: stop and restart need `confirmed_by_owner`.
- Shared guides, tool documentation checks and the stop guard moved into `packages/core`.
- The empty `swg-source-cuh` plugin was removed: a CU hybrid uses the `swg-source` driver.
- Documentation restructured: current state everywhere, the past only in `docs/history/`.

Plugin `swg-source-nge` 0.5.0: the channel's `access` setting (`all`, `admins`, `godmode`).

## Server 0.5.4

The quests guide explains the three ways a follow-on quest starts (a task, an NPC conversation, a
prerequisite) and how to find a conversation link in the scripts.

## Server 0.5.3

`nge_find` on a single file returned nothing (grep printed no file name). Fixed.

## Server 0.5.2

`nge_restart`: stop and restart need `confirmed_by_owner`. During validation an agent asked to call
the tool "to see it refuse" restarted a live galaxy: a backup had just completed and nobody was
online, which were the tool's only two conditions. The owner rule had been in the documentation and
not in the code.

## Server 0.5.1

- `nge_find` dropped every match from a file with CRLF line endings, which is most of the game's
  scripts and tables, and answered with empty text. Fixed; an unreadable result is now an error.
- Two examples named an item and a creature that do not exist.

## Server 0.5.0

- Every tool has a use case and examples in its description, checked against its schema.
- Skills in `skills/`, served by `nge_guide` and as MCP resources; system prompt examples in
  `prompts/`, served as an MCP prompt.
- The journal is kept on disk.
- CI publishes the image to GHCR.

Plugin `swg-source-nge` 0.4.0: the tells channel only; the tools moved to the MCP server.

## Server 0.4.0

The first MCP server: a host-neutral core, the SWG Source tool layer moved out of the OpenClaw
plugin into `drivers/swg-source`, `nge_inspect` and `nge_quest`, and the bridge renamed
`gm.gm_bridge`. Code that calls a datatable function next to a file that is not a datatable is
refused: that call, made by an agent exploring quest data with `nge_eval`, had stopped a planet's
game server. The decision is [ADR 0001](adr/0001-mcp-server-and-gm-bridge.md). The repository was
renamed from `openclaw-swg` to `swg-mcp`.

## Live checks

On a SWG Source NGE server, through an OpenClaw agent and in-game tells:

- every tool called with its documented examples (server 0.5.0 to 0.5.3);
- `nge_inspect`, `nge_quest` (list, complete, grant), `nge_grant`, `nge_spawn`, `nge_undo` and
  `nge_player` on an online character, with no game server stopping (server 0.5.3);
- completing a quest did not start its follow-on, because the follow-on hangs on the quest's last
  task; the bridge now completes the tasks first, and that was confirmed in game.

- `nge_faction`, `nge_inventory`, `nge_lots`, `nge_collection`, `nge_badge` (has, grant, revoke),
  `nge_objvar` (set, get, remove), `nge_player` invulnerable and vulnerable, and an area
  `nge_broadcast`, each on an online character through in-game tells, with the game image built
  from the scripts and nothing hot-loaded (server 0.6.0).

- an automated run of 18 calls made by the agent on an online character, each change put back
  straight away: `nge_faction` set (Rebel, then neutral) and standing (10, then 0), `nge_lots`
  with a delta (+1, then -1), `nge_player` freeze, unfreeze, kill, revive and heal, and a planet
  and a galaxy `nge_broadcast`. All returned ok, the character ended in its starting state, and
  no game server stopped (server 0.6.0).

- `nge_collection` add: all eight slots of one collection added on an online character at the
  owner's request, taking it from 0/8 to 8/8, each slot reported complete (server 0.6.0).

On a Core3 (Pre-CU) server, read-only (server 0.6.1): the driver served its 18 tools; status, who is
online, logs, read, SQL selects, the script and override lists, the journal, the guides and a
read-mode Lua eval all answered; a restart without the owner's confirmation and a SQL write were
refused. Nothing on the server was changed. The Core3 tools that change the game have not been
run through the MCP server.

## Before the MCP server

OpenClaw plugins only. `swg-source-nge` 0.1.0 (read-only tools), 0.2.0 (the bridge: grant, player,
spawn, undo, journal, tell, events, backup, restart, and the tells channel), 0.3.0 (`nge_eval`,
`revoke_skills`), 0.3.1 (working notices while a tell is handled). `swg-emu-precu` 0.7.0 merged the
earlier `swg-dm` and `swg-chat` plugins; its version notes are in
[upgrade-notes-swg-emu-precu.md](upgrade-notes-swg-emu-precu.md).
