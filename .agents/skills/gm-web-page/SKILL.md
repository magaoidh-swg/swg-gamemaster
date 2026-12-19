---
name: gm-web-page
description: Adding or changing a page of the swg-gamemaster web application - the navigation in nav.ts with the feature a page needs, the words in words.ts, the data API in packages/web/api.ts, the rule that no page asks for JSON, forms drawn from a tool's schema, the place picker, and trying the page in a headless browser against the service with no game. Use for any change under apps/web or packages/web.
---

# A page of the web application

React, shadcn/ui and assistant-ui, built with Bun and Vite (`apps/web`). It talks to two services
by relative paths: the data API under `/api` (`packages/web/api.ts`, part of the game master
service) and the Studio under `/studio`. Agents never use these pages; people do.

## What a page is held to

- **No page asks a person for JSON**, and none shows it ([AGENTS.md](../../../AGENTS.md),
  principle 10). A call's arguments are shown as lines to read (`apps/web/src/lib/readable.ts`,
  tested in `packages/web/readable.test.ts`); structured content is a form.
- **Every term a page uses is in the Glossary** (the page at `/words`), with an example.
- **A page shows only what this server has** (principle 8): the API says what is switched on
  (`actions`, a missing part) and the page hides the rest.
- **A control that could open the server asks for the password again**, in the service: the route
  calls `asked` (`packages/web/api.ts`), which answers 403 with `again: true` (ask) or `open: true`
  (no password: refused, with what to set). The page wraps the call in `useAgain`
  (`apps/web/src/components/password-again.tsx`), which shows the dialog and sends it again with
  `password`. The Studio asks the same through `POST /api/again`. Declared private (`SWG_MCP_WEB=private`),
  `asked` lets it go on with no password only when the request is JSON (`content-type: application/json`, which
  the page sends): a test of such a control sends that header, and one without it is refused (#386). A page
  that says what the web application does without a password reads `access` (`password`, `private`, `open`)
  and words it with `ACCESS_WORDS` (`apps/web/src/lib/access.ts`); who may reach it is `reach` on `/api/me` and
  `/api/setup` (the address list, the address seen), worded by `reachWords` (#419). A test stack with
  `SWG_MCP_WEB_ALLOW` set must list the address your browser is seen from (Settings shows it).
  A new such control is counted and named in each of these, which say how many there are (nine since #427):
  the header of `packages/web/again.ts` with its refusal for an open deployment and `openWebLine`,
  `OWNER_CONTROLS` in `apps/web/src/lib/access.ts` (`packages/web/access.test.ts` counts them), the Glossary
  words "Password, asked again" and "Declared private" in `words.ts`, the list `controls` in
  `packages/web/again.test.ts` (one request for each, tried open, private and behind a password), the table
  "What asks for the password again" in `docs/stack.md`, `SWG_MCP_WEB_ACTIONS` in `docs/mcp-server.md`, and
  "Who can reach the web application" in `docs/design/game-master.md`.
- **Every request that changes something is JSON from the page's own origin**, or the router refuses it
  before any route runs, in every access state (#415, `packages/core/same-origin.ts`; the Studio's
  `same_origin.py`). The page's `post` and `send` (`apps/web/src/lib/api.ts`) send the header; a request
  of its own, even a DELETE with no body, uses them. A test that POSTs sends `content-type: application/json`
  (Node's `fetch` sends `text/plain` for a string body). A new route needs nothing more:
  `packages/web/cross-site.test.ts` reads every route of `api.ts` from its source and sends each the
  requests another site could.
- **A page that words a cap or a budget asks the switch first** (#456): `capsOf(await api.ruleset())`
  (`apps/web/src/lib/rules.ts`) says whether this server holds gifts to the reward caps and the budgets, as the
  service's `capsHeld` does, and under which profile. A sentence, a table or a tick and cross that says something
  is cut, parked or refused for its size has a second wording for a server where it is not, in a rule file with a
  test for both states (`rewardRules`, `budgetLine`, `payoutLevels` in `apps/web/src/lib/payout.ts`); it says why
  once (`capsOffLine`) with a link to `/rules`. A ruleset that could not be read is taken as held.
- **A person's action goes through the same tools and guards as an agent's**, recorded as
  `operator`. A page never changes the store behind the tools' backs.
- **What is allowed and refused is a list of ticks and crosses whose lines come from the service**, not a
  paragraph and not text the page writes (#426). The Rules page is the model: each switch value carries one
  phrase in `packages/core/ruleset.ts` (`allows` or `refuses`, naming the thing and not the verdict, so two
  lists read line against line), `webRuleset` sends them as `lines`, and `Mark` in
  `apps/web/src/pages/rules.tsx` draws the green tick or red cross with the word for a screen reader.
  An agent's limits are the same (#468): each limit of a role is written with `never(…)` (a refusal: what
  the agent may never do) or `within(…)` (a bound: what it does, and how far) in the driver's `roles.ts`,
  `GET /api/modes` sends its `kind`, and `limitMarks` in `apps/web/src/lib/team.ts` turns it into the cross
  or the tick. **A page never reads a verdict out of a sentence's words**: a sentence that holds both ("is
  moved or healed; never killed") is two limits, and each driver's test fails on a limit that does not say
  which it is (`limitProblems` in `packages/core/roles.ts`).

## The places a new page touches

| # | Place | What to do |
|---|---|---|
| 1 | `apps/web/src/lib/nav.ts`, `NAV` | The page's entry: its group (Home, In the game, Story content, Team, Records, Setup), `to`, `label`, `about` (one sentence a person reads in the menu and in the Glossary), and `needs`: the feature the page is for. A server without it does not show the page, and the page opened by its address says so. Leave `needs` out only for a page every server has. A record for looking back is a tab of Records (`RECORDS`), with its own address, not a page of the menu. A page that goes keeps its address: `movedTo` (or `teamAddress`) says where it opens now |
| 1a | `packages/web/features.ts` and `apps/web/src/lib/features.ts` | Only for a new feature: add it to `FEATURES` in both (a test holds them equal), derive it in `featuresOf` from the tools or the parts the service has, never from the driver's name, and give it its words in `FEATURE_WORDS`. Need the feature of what the page shows, not of a part that happens to serve it: Model use needed `studio` (the writing tools) and so was hidden on a Core3 server whose agents answer on a model; it needs `usage`, the writing tools or the runner's turns (#370). A section of a page that needs a feature asks `useHas()` (`apps/web/src/lib/server.tsx`) |
| 1b | `aboutFor` in `apps/web/src/lib/nav.ts` | Only when a page's `about` lists what it holds (Records' tabs, Connect's keys, the Rules page's test list): the sentence for a server that lacks some of it is made there, from the features and whether a Tester key can be made (`useTester`), and the menu and the Glossary read it (#388). Tested in `packages/web/glossary.test.ts` |
| 1c | `PAGES` in `apps/web/src/lib/page-context.ts`, then `bun run gen` | The declaration for the Writer (#481) of every route the page has in `App.tsx`, by its pattern (`/stories/:id`): `of` (the menu page an entry's page belongs to), `own` (name, group and purpose of a page outside the menu), `shows` (`list`, `form`), `entry` (what one entry is called, when the route's `:param` names one), `tools` (the page tools its forms may offer), and `secrets` for a page that can show a key or a password (its lists tell counts only). A route of `App.tsx` without a line fails `packages/web/page-context.test.ts`; `bun run gen` writes the Studio's copy, `apps/studio/src/studio/pages.json`. Its lists tell themselves (the shared table); never report a key's field or anything else secret |
| 2 | `apps/web/src/lib/words.ts`, `WORDS` | Each new term: the word, what it means, an example. `KINDS` for a new kind of lore entry |
| 3 | `apps/web/src/pages/<name>.tsx` | The page. Load with `useLoad` from `apps/web/src/lib/live.tsx`, so that it reads again when the live tick moves |
| 4 | `apps/web/src/App.tsx` | The `<Route>` |
| 5 | `apps/web/src/lib/api.ts` | The types of what the API returns, and a method on `api` |
| 6 | `packages/web/api.ts` | The route: `GET /api/<things>` reads the store, a `POST` runs a tool or a store method. Check every query value with a pattern (`text`, `limit`, `NAME`, `ID`), and answer a problem with a sentence a person can act on |
| 7 | `packages/web/api.test.ts` | The route's test, on a store in memory |
| 8 | `apps/web/src/lib/<rule>.ts` and `packages/web/<rule>.test.ts` | Any rule the page uses (what to show, how to word it), in a file without React, with a test. `tickets.ts`, `modes.ts`, `agents.ts` are examples |
| 8a | `apps/web/src/lib/kinds.ts` | Only for a kind of lore entry: its four parts (what it is, who it reaches, the game system that carries it, what a player sees), its group in the chooser and its example, which the Server lore form, the Server lore list and the Glossary all read. Each sentence is held to the service's code; `packages/web/kinds.test.ts` asks for all four of every kind. What the Server lore form says is wrong while a person types is `apps/web/src/lib/lore-form.ts`, never stricter than `checkContent` |
| 9 | `docs/stack.md`, "The pages" | One line for the page; the README's status table when it is a new feature |

- **A rule file a test imports must not import `apps/web/src/lib/api.ts`**, not even for a type: the root type
  check (`bun run typecheck`) follows the import and cannot resolve the `@/` paths `api.ts` uses, while the web
  build passes. Declare the small type in the rule file and let its test hold it equal to the service's
  (`kinds.ts`, `scope.ts`).
- **`Expand` (`apps/web/src/components/rows.tsx`) is a `<details>` that renders its children while closed**: a
  child that loads (`useLoad`) loads with every card on the page, opened or not. A block that is large or read
  rarely is loaded when it is opened: render it only while the `<details>` is open (`onToggle`), as `GivenBox` in
  `apps/web/src/pages/turns.tsx` does (#436).
- **A link to a card on another page** (`/connect#qa`, a name's row `/agents#name-holocron`) lands on it only if the page scrolls there
  itself: the card is drawn after the data arrives, and the browser scrolls to a hash only when the
  element is already there. A page with such cards calls `useScrollToHash(Boolean(loaded.data))`
  (`apps/web/src/hooks/use-scroll-to-hash.ts`) and gives each card the `id` and `scroll-mt-4`.
- **A page of tabs keeps the open tab in the address's hash** (the Agents page, #425): the tab is a rule
  without React (`tabOf` in `apps/web/src/lib/team.ts`: the hash names a tab, or something inside one), the
  `Tabs` are controlled by it, and choosing a tab navigates to its hash with `replace`. A tab's panel has no
  `id` of the hash's name: scrolling to it would push the tab list off the page. Only the open tab is drawn, so
  `useScrollToHash` waits for what the rule needs (the names) before it looks for a row inside one.
- **A page that moves keeps its address**: `/team` is a route to `Moved`, and `movedTo` carries the hash. The
  new address may have been an older page's (`/agents`): what its anchors meant then is sent on by the page
  itself (`agentElsewhere`), tested with the rest of the addresses in `packages/web/team.test.ts`.
- **A card that opens a page and holds links of its own** (the Tools page) is not one `<Link>`:
  a link inside a link is not valid HTML. The title is the link and covers the card
  (`after:absolute after:inset-0`), and the inner links sit above it (`relative z-10`).

## A list is the shared table

A page that lists records uses `DataTable` (`apps/web/src/components/data-table.tsx`) and never a bare
`<Table>` with `rows.map`: every list has a text filter, selects, sorting and pages from the start (#429).

- **Columns** say `head`, `cell` and, when the column sorts, `sort` (the value a row sorts by; `first: "desc"`
  for a number or a date that matters when large or new). **`filters`** are the columns with few values:
  each is a select whose choices are the values the rows have, so it is never free text. **`text`** is what
  the text filter looks in, and **`find`** its placeholder with an example ("Type or class, e.g. copper").
  **`empty`** is the sentence for a list with no rows at all; "Nothing matches" with "Clear filters" is the
  table's own.
- **The view is in the address** (`q`, a parameter for each filter's `id`, `sort`, `page`, `size`), so a
  filter's `id` must not be a parameter the page already sends to the service. A second list on one page
  takes a `prefix` ("notes."). A control of the page's own that asks the service (a name, a state, a span of
  days) goes into `before`, keeps the page's other parameters when it changes (`new URLSearchParams(params)`,
  never `setParams({ … })`) and deletes `page`; `useLoad` depends on what is sent to the service, never on
  `params.toString()`, or every step of the pager reads the list again.
- **A list drawn as cards** (Turns, the Server lore list, the notes) uses `DataList` in the same file: the same
  controls and pager, and `children` draws the page's rows. Its `sorts` are a "Sort" select.
- **A table inside another record** (a character's calls) passes `inner`: its state is not in the address,
  and it shows no controls while it fits on one page. `CallsTable`, `EventsTable`, `StoriesTable` and
  `GiftsTable` are inner unless given `list`.
- **A row that keeps a state of its own** (a headline being edited) is drawn by `row`, which returns the
  whole `<TableRow>`; the columns then only give the headers and what sorts.
- **A link to one row** (`#turn-12`) passes the row's key as `show`: the table opens the page it is on and
  keeps the `#`, and the page calls `useScrollToHash(ready, page)` so it scrolls once the row is drawn.
- **A list that can outgrow its limit is paged by the service** (#455): Activity, the Game log, Turns, Tells,
  each gift on Given, Human approvals' "Decided" and "Ran without asking" (#465), and an arc's "Who took part"
  (`/api/ledger`, #489: the ledger's lines added up for each character and phase, a grouped subquery as `from`). The table is given
  `serve` in place of `rows` (`serveOf(SERVED.calls, scope)`,
  `apps/web/src/lib/serve.ts`) and asks the route itself: `offset`, `limit`, `q`, `sort` and each select,
  answered with `rows`, `offset`, `matched` and `total`. The address is the same (`q`, the filters, `sort`,
  `page`, `size`). `text` is `true` (the service looks), a column's `sort` and a filter's `value` are not
  needed, and the table offers **only the sorts and selects listed for the list in
  `apps/web/src/lib/served.ts`**: a column the route cannot sort over the whole record gets no button.
  `packages/web/served.test.ts` holds that list to the routes. To add one: `…Page` and `…Choices` in the
  store on `pageOf` (skill `gm-store`), `paging(…)` in the route, an entry in `SERVED`, and its sorts and
  filters in that test's loop come by themselves.
  - **`scope`** is what the page's own address asks for beside the table (a character from a link, a name,
    a span of days): `scopeOf(params, ["player", "story"])`. The route counts `total` within it and
    `matched` within the table's own filters, which is how "Nothing matches" differs from `empty`. A scope
    with no control of its own is shown by `<Only names={{ player: "character" }} />` in `before`.
  - **A list read whole stays in the browser**: one whose route gives every row (Characters, Server lore), or
    whose record is short by its nature (Changes: the journal keeps 500 lines). There, ask for the most the
    route gives and pass `note` ("The newest 500") when that many came back. Never a sentence that says
    what the pager already shows.
  - **After an action of the page's own** that changes a served list (a decision on Human approvals), count
    `again` on the `serve` object up: the list and its choices are asked again. Two served lists on one page
    each take a `prefix` and their own `scope` (`state=decided`, `state=unasked`).
  - Typing waits 250 ms before it asks; a step of the pager asks at once. `useLoad` keeps the page shown
    while the next one loads. A request the service refuses is said in the table ("Could not load: …"),
    never drawn over the rows of an earlier answer.
- **Never cut a list to show it** (`rows.slice(0, 10)`, `slice(-30)`): give the table every row, a `sort`
  for the order that mattered and, for a short first page, `size`. Given's "Largest receivers" showed ten and
  World's "Taken out again" thirty of the oldest 500, and neither said so (#465).
- **Rows with no key of their own** (the lines of a report) get their place as the key before they reach the
  table: `rows.map((row, i) => ({ ...row, i }))` and `rowKey={(r) => r.i}`. A key made in `rowKey` from the
  page's index would change with the sort.
- **Several lists on one page** each take a `prefix` (Model use: `job.`, `agent.`, `model.`, `day.`,
  `prices.`), also when the page's data is not in the address (the Audit report, asked for with the password
  every time): the filter of one must not filter another.
- **A select's value is a word, never an id**: a filter's `value` returns what a person reads ("a call an
  agent made", "placed by hand"), or the filter gets `word`. A kind's name from the store is not a choice.
- **A timeline or a log inside a record** (a story's, a ticket's, an arc's log) is a table with `inner`, sorted by
  its place in time (`sort` on its index or number, not on a time two lines can share): just its rows while they fit
  on one page, the controls once they do not.
- **A list inside an agent's tab** (its names, a prompt's versions, its latest runs, its lessons) is the same: `DataList`
  for cards, `DataTable` for a log, with `inner`.
- **Left on purpose, and why** (#465, #489), so the question is not asked again. A list is left as it is drawn when it
  is one of these, and the issue that decides it says so:
  - **a fixed reference, not records**: the Glossary's ten kinds of lore entry, its terms;
  - **a form of settings**, where each line is a control of one choice and the set is fixed by the role or the
    ruleset: the Rules page's switches and its "Agents' tools" (a role's own tools with a checkbox each, all or none
    of a heading, and a filter of its own);
  - **the parts of one record a person writes**, read in their written order: an arc's phases, a story's steps, the
    arc form's reward table (`lore-arc.tsx`, #465);
  - **a short summary read at once**: a budget card.
- **The parts of a story or an arc fold** (#590): one component, `Part` and `PartsBar` in
  `apps/web/src/components/parts.tsx`, with its state in `useParts` (`apps/web/src/lib/parts-state.ts`) and its rules
  and words in `apps/web/src/lib/parts.ts` (tested in `packages/web/parts.test.ts`). Every list of groups drawn from a
  schema folds by itself (`Rows` in `schema-form.tsx`); a list drawn by hand (the arc form's phases, the arc page's
  phases, a story's outline) calls `useParts(count, one)` and draws each row as a `Part` with a `PartLine` from the
  data it holds, never a field made up for the line. A part is named as the service names it (`quest 2 step 3`,
  `phase 1`): a form tells its lists what to open with `PartsTelling` (a refused save, the Writer's problems,
  `changedParts` of what the Writer set), and a list inside a part reads where it is from the part around it. A
  refusal of a story or an arc carries the path of each problem's part (`located`, `packages/core/located.ts`):
  a new check of a story or an arc gives one beside its sentence, and a new route that refuses part of a form
  sends it (`POST /api/content` and `/api/content/check` do), so the page opens and marks that part; the page
  reads words (`wordsWhere`) only for a refusal that has none (a tool's, the Writer's). Rows are keyed by `parts.key(i)`, never by index. A
  folded part's body stays drawn (`hidden`), so its fields and its own lists keep their state; a browser test reads a
  part's button by `[data-part='…'] > div:first-child > button`, since its body holds the buttons of the parts inside it.
  Anything that grows with use or with the game's traffic is never one of these: it is the shared table.
- The rules (what the address holds, filtering, sorting, the page) are `apps/web/src/lib/table.ts`, tested in
  `packages/web/table.test.ts`. To try a list with many rows and no game, put made-up rows into a SQLite file
  of your own with the store's own methods before the service starts (a few lines of Bun that `openStore({ file })`
  and call `recordCall`, `addEvents`, `queueTurn`, `addTell`, `addGift`), or answer its route in the browser:
  Playwright's `page.route("**/api/**", …)` with made-up rows, and let every other request reach the service.
  A page whose feature a server without a game lacks (Resources) needs `features` added to the answer of
  `/api/tools` the same way.

## Forms from schemas

- A form for a tool is drawn from the tool's JSON schema by
  `apps/web/src/components/schema-form.tsx`, with the rules in `apps/web/src/lib/schema.ts`: which
  fields show for the chosen `action` or `kind` (read from how each description opens), and what
  is sent (`tidy`: nothing empty, nothing hidden). The Tools page uses it for every tool, so a
  tool's description is also its form (skill `gm-add-a-tool`).
- Do not build a second form for something a tool already takes. Fix the schema or the
  description.
- **The place picker.** Wherever a form's group has `planet`, `x` and `z`, `schema-form.tsx` adds
  the picker (`apps/web/src/components/place-picker.tsx`): the planet, the kind of place, the
  place, from the planets' own maps (`GET /api/places`). Under it, `PlaceCheck` says whether a
  player can stand there (`GET /api/places/check`) and offers the nearest good point. Name the
  three fields exactly so and a new form gets both. A planet that has not started is listed and
  cannot be chosen.

- **One of the game's names is picked, never typed.** A field that holds a creature, an item, a buff,
  an experience type, an object template, a lair type, a quest or a bearing is a
  `CatalogSelect` (`apps/web/src/components/catalog-select.tsx`) with its `kind`: it searches
  `GET /api/catalog?kind=&q=` as the person types, saves the row's `id` and shows its label. The kinds and
  their words are `apps/web/src/lib/catalog.ts`; the route's rules are `packages/core/catalog.ts`.
  A short list (`xp`, `mood`) is drawn as a plain select by the same component.
- **In a form drawn from a schema the description picks it**: a field whose description says
  `(catalog kind=creature)` is drawn as that select. A field whose kind depends on the group's `kind`
  says so by value: `"static_item: the item (catalog kind=item). xp: the xp type (catalog kind=xp)."`
  (`catalogKindOf`, tested in `packages/web/catalog.test.ts`). Do not name a field in `schema-form.tsx`.
- **With no game the route answers `problem` and no rows**, and the field becomes a text box marked
  "Not checked". To look at the select itself with no game, answer `**/api/catalog**` in the browser
  with Playwright's `page.route`: rows for a search, and `{ state: "known", rows: [row] }` for `&id=`.
  The two fixed kinds need no mock: the service ships their lists.

## A form with rules of its own

- **The rules live in one file without React** (`apps/web/src/lib/arc-form.ts` for the arc form,
  `lore-form.ts` for the other kinds), and a test in `packages/web/` holds them to the service's own
  check: every "one wrong thing" case refused by both. A rule changed in `packages/core` then fails
  that test until the form follows.
- **No limit, list of choices or shape of a name is written in a rules file** (issue #433). They are
  described once, in `packages/core/content-form.ts`, from the constants the service's checks use,
  and `bun run gen` writes them for the pages as `apps/web/src/lib/content-form.generated.ts` (the
  web application is built alone and cannot import `packages/core`). A rules file imports
  `CONTENT_FORM` from there; the Writer's `draft` tool takes its fields from the same file. After a
  change to a limit: `bun run gen`, or `tests/generated.test.ts` fails. `packages/core/content-form.test.ts`
  tries every bound of the description against `checkContent`: at the bound taken, one past it refused.
- **A new field of a kind of lore entry** is added in three places, or a save refuses it (#494): its
  description in `dataFields()` (`packages/core/content-form.ts`), its name in `KIND_DATA_FIELDS`
  (`packages/core/kind-fields.ts`, the list `checkContent` reads), then `bun run gen` for the pages and the
  field tables of `docs/design/domain.md`. A field only the service writes goes under `service` there, with
  what it is. The form lists what an entry holds and its kind does not (`strayDetails` in `lore-form.ts`),
  with a button that takes each out: a form never offers a free "name and value" row.
- **A field two kinds share** (an arc's and a server event's `schedule`) is described once in `dataFields()` and
  named in both kinds of `KIND_DATA_FIELDS`. The kind that takes only some of its words says which under `only`
  (`event: { …, only: { schedule: wordsOf("event") } }`), and that kind's field table lists those rows alone. `only`
  refuses nothing: the words are refused by the check of when (`checkWhen`, `packages/core/when.ts`), in a sentence
  that says which kinds take the word. A field may be narrowed in every kind that has it (the schedule: an arc, an
  event and a theme each take some words) as long as their `only` lists together hold all its words:
  `tests/generated.test.ts` holds that. `scripts/gen.mjs` reads every kind's fields from `dataFields()`: a kind
  whose fields are its own (a theme's `headlines`) is added there, or the generator stops (#486).
- **A theme is in force by one function's answer too** (#486): `themesNow` and `standings` in
  `packages/core/themes.ts` (its time from `inForce`, the person's switch, how many at once). `lore`, `situation`,
  the voice, the Server lore list, the Roadmap and the clock ask it; a page's words come from the API (`when`, `theme`).
- **Whether an entry is in force is one function's answer** (#495): `inForce(entry, now, facts)` in
  `packages/core/when.ts`. A read, a sync, a route or a page that needs to know whether a server event is on asks it
  and never compares `starts` and `ends` itself: the window of this year for an event that comes back, a schedule
  that cannot be read, and the entry's state are all in the answer. "Unknown" is not in force. A page's words for it
  come from the API (`forceWords`, the field `when` of an entry), and the Roadmap's bars from `windows`. A new word
  of when goes into `WHEN_WORDS` with the kinds that take it, is checked in `checkWhen` (shared) or `checkSchedule`
  (an arc's own), and is read in `inForce`. A form's own sentence or rule about dates lives in `lore-form.ts` and is
  held to `checkContent` by `packages/web/lore-form.test.ts`.
- **A stricter check and the entries a store already holds**: the product has no backwards
  compatibility (AGENTS.md, "Where the product stands"), so an entry the check refuses is dropped by a
  migration or a reset, and no code keeps reading it. `checkContent` throws on the first thing wrong, so a
  refusal would hide whatever else a form tool's call made wrong: make it a problem the reporting check can
  go on past (`StrayProblem`, and `checkDraft` in `packages/core/content-check.ts`).
- **A check that saves nothing**: `POST /api/content/check` takes what a save takes and answers
  `{ok, saved: false, problems, unconfirmed}`: the save's own refusal in the same words, and the game
  names it could not confirm (`checkDraft` in `packages/core/content-check.ts`, which the save itself
  runs before it writes). Use it where a value is set by something other than a person typing.
- **A value an agent sets in a form** goes through the form's rules like a typed one
  (`apps/web/src/lib/form-tools.ts`), with one difference: a typed value that breaks a rule stays
  with its reason beside it, a set value that breaks one is refused whole and the form left as it
  was. How the Writer reaches the form is in the skill `gm-studio` ("Form tools").
- **Every form tool goes through `applied`** in `form-tools.ts`: build the form that would result
  (your function, no React), the form's rules on what was set, the service's check that saves
  nothing, then refused (form untouched) or taken (form set, read back). Two things it does that a
  new tool must not do again by hand:
  - **It refuses a call only for what the call made wrong.** A form that is not finished fails the
    check before the call too, so the check is asked about the form as it is as well, and only a
    problem that was not there before refuses. Without this no tool could set anything in a new
    arc: "an arc needs phases" would refuse a title.
  - **It asks the check with stand-ins** (`standIn`) for an empty title, summary or text:
    `checkContent` throws on the first thing wrong, an empty title is the first, and the check
    would never reach what the tool set.
- **A tool for rows of a form** (an arc's: `apps/web/src/lib/arc-tools.ts`, the pattern for the
  next one). What was learned writing them:
  - Cut the arguments from `CONTENT_FORM.schema` (`…arc.phases.items.properties`), never a limit or
    a list of choices of your own; a row is named by its number in the form read back, from 1, and
    the number's range is the schema's own limit. Leave out a field the form has no control for (a
    world change's `onMap`): the Writer must not set what the person cannot see.
  - Build with the functions of `form-changes.ts` and `schedule.ts`, then run the form's rules
    (`arcProblems`) and keep only the problems of the rows the call set: every problem of a row
    that is the call's whole (a phase added, the rewards set), and for a row it changed only the
    problems that were not there before the call. The entry's own three fields are `set_fields`'.
  - A tool chooses nothing for the Writer. The form's own select starts a push on the war score
    with a side and shows a weather that is not in the data yet; a tool that did the same would
    put a value nobody chose into the form. Leave it empty and let the rule ask for it.
  - A function that drops what does not fit (`outcomesChanged` drops an outcome the arc does not
    have) must not do it in silence for a tool: compare what was asked with what came out, and
    refuse with the reason.
  - The tool says what it did in its own words (`Built.line`: "Added phase 2: The siege."); the
    page writes that line under the box and gives it to the Writer with the form read back
    (`didAnswer`).
- **A tool for a part of a form that is drawn from a tool's schema** (a story's quests:
  `apps/web/src/lib/story-tools.ts`). The story's form is `Group` over what `/api/tools` says of
  `draft`'s data, so that description is the one schema here, not `content-form.ts`: `set_story` is
  cut from it at run time (`setStoryTool(data, lists)`), and a driver that describes no quests has
  no such tool to offer. What was learned:
  - Such a form's own rules are the description itself: a select holds a choice to its list, a
    number box to its range, a list to its most, and `keepShown` drops the fields of another
    `kind`. `shapeProblems(spec, value)` says the same in words for a value nobody typed, and
    refuses a field of another kind instead of dropping it in silence. It reads any `FieldSpec`:
    use it for the next form that is drawn from a schema.
  - The whole thing in one call is right where the parts make no sense alone (a step is checked
    with its quest and the story's level), and it costs the model a full rewrite at every refusal:
    tell every problem of a call at once, and name the quest and the step as a person counts them.
  - A block the form keeps closed (the steps) must open when the Writer wrote into it: a person
    reads what it wrote. `useWriterSet(parts)` (`apps/web/src/lib/writer-marks.ts`) says whether any of the parts is marked, and
    `WriterMark` takes several parts for a block that shows them together.
  - The service's reasons do not all end with a full stop; `refusedAnswer` and `refusedLine` end
    each as a sentence.
- **A suggestion for one field** (`apps/web/src/lib/suggest.ts`, `components/suggest.tsx`): the
  value is shown under the field with Use and Dismiss and is not in the form until Use is pressed.
  What was learned:
  - It is a form tool like the others up to the last step: `suggestField` returns the form that
    would result, so that `applied` runs the rules and the check on it, and the page then keeps
    the suggestion (`suggest` of the store) and not that form. Use is `suggestionUsed` and the
    store's `take`: the person's own change, `typed`, so no mark and no step.
  - The tool is cut for the one field asked about (`suggestFieldTool`): the field's name as the
    only choice and the value's schema taken from `set_fields` for the kind. One tool whose value
    depended on the field could not be described to a model in one schema.
  - A request with a job and tools of its own goes through the box (`Writer.ask(text, own)` from
    `DescribeBox`'s `onWriter`, which is `useWriter().ask`), in the same conversation: its job and
    its tools belong to the ask they were made with for every request of that turn (`askLine` in
    `apps/web/src/lib/writer-panel.ts`), and the next ordinary ask has the form's own. A new field
    gets the button by its name in `SUGGESTED`, a `SuggestButton` beside its label and a
    `Suggested` under it; both draw nothing where the form offers none (no Studio, another kind).
  - A context and its hook live in `lib/` (`suggesting.ts`, `writer-marks.ts`), the components in
    `components/`: a file that exports both gets a lint warning.
- **Rows in the form's state** (`form-state.ts`): a phase's own fields, its rewards and each of its
  world changes are a part each (`data.phases.1`, `data.phases.1.rewards`, `data.phases.1.world.0`),
  so one row is marked and one row is taken back. Rows are named by their number, and that has two
  consequences that are code, not hope (`movedRows`): taking back a step that added or removed a row
  takes back the later steps on that row and the ones after it; and once a person added or removed
  a row, the Writer's earlier steps on the rows from there on are `stale` and lose Undo. A row that
  only moved keeps the mark it had. A new kind of row needs its parts in `partsOf` and `restored`
  and its list in `movedRows`, with a test for each of the three.
- **A rule the form enforces by not letting a person type further** (a `maxLength`, a list's row
  count) does not hold for a value a tool sets. Write it into the rules file as well
  (`CAST_KNOWS` in `lore-form.ts`), and read the same constant in the field.
- **The mark "Set by the Writer"** is `<WriterMark part="…" />` beside a field's label, with the
  name of the part of the entry the field shows: `title`, `where`, `data.mobile`. The form that
  holds the store wraps its fields in `<WriterMarks marks={…}>` once; an editor far down needs no
  new argument. The store sets and clears the marks (`marks` in `form-state.ts`): a person's
  change of that part, an undo and a save clear it.
- **Another form with the box** (the News page's headline form is the example): its entry, rules
  and tool in a file without React (`news-form.ts`), its moves from `formOf(flatShape())` when each
  field is a part, its store from `createStoreOf`, and a check that saves nothing on the service
  that runs the save's own function and stops (`POST /api/news/check`).
- **The lore form is held in a store outside React** (`apps/web/src/lib/form-store.ts`, zustand's
  `createStore` from `zustand/vanilla`; the `Editor` of `pages/lore.tsx` makes one for each form and reads
  it with `useStore`). The store only keeps the state: every change is a function without React and
  without the store, so a test can call it. `form-changes.ts` is what a control does to the entry's
  details (a phase changed, a reward's kind, a world change's kind, the outcomes): a button of the form
  and a form tool call the same function, so write a new change there and not in a component.
  `form-state.ts` is the entry with the steps the Writer made, each keeping the parts it changed
  (`title`, `where`, `data.audience`, one row of an arc) for an undo, the marks, the form as a save is sent it (`entryOf`)
  and the form read back for the Writer (`readBack`).
- **A test in `packages/web/` cannot import `zustand`**, nor anything else of `apps/web/package.json`:
  the root's checks install the root's packages only, so the import fails in CI's `check` job while it
  works on a machine where `apps/web` was installed. That is why the store is a file of its own that no
  test imports, and holds no rule.
- **A type a rules file needs from `apps/web/src/lib/api.ts`** is moved into a file with no `@/` import
  and exported from `api.ts` again (`arc-fields.ts` holds an arc's phase, reward, world change and
  outcome): the pages' imports stay as they were.
- **`ref.current.x = await …` writes to the object the ref held before the wait.** A ref that a
  render replaces with a new object (`ref.current = {...}`) loses that write. Keep what outlives a
  render in a ref of its own.
- A problem carries the path of its field (`data.phases.0.rewards.1.count`), its reason, and whether
  it is only an empty field: a wrong value is said on the field at once, an empty one after the
  person has left it, and all of them in the list under the save button, which stays off until
  the list is empty.
- **A button that writes into another component's field** (a slot at the cursor) sets the value with
  the element's native setter and sends an `input` event, so React sees it; `onMouseDown` with
  `preventDefault` keeps the field's focus and cursor.
- The web application's type check is `bun x tsc -b` in `apps/web`. `npx tsc` there installs a
  package of that name that is not the compiler.
- **Two things in one list never share an id.** An id made from two kinds of name (`<prefix>-<heading>` and
  `<prefix>-<tool>`) collides when a tool is named like its heading (the tool `world` under the heading
  `world`): the label then points at the wrong element, and a browser test finds two. Put the kind into the id
  (`…-heading-<id>`, `…-tool-<name>`), as `apps/web/src/pages/rules-tools.tsx` does (#427).

## The chat's thread and its composer

The Studio's chat is `Thread` (`apps/web/src/components/thread.aui.tsx`, assistant-ui's own file from its
registry: change as little of it as a page needs). The Writer's panel and the Writers' room draw the same one,
`WriterThread` (`apps/web/src/components/writer-thread.tsx`), so what is added to it must work in a narrow
one (24rem).

- **A page's own parts go into the thread's slots**, `components` of `<Thread>`: `Welcome` (an empty
  conversation), `ComposerExtra` (the composer's bottom row, beside the attach button), `ComposerEnd` (the same
  row, before the send button) and `ComposerNote` (a line under the composer). A slot takes no arguments: it
  reads a context (`useWriter()` in `apps/web/src/lib/writer.ts`). The object given as `components` is a constant of the module: a new object
  at each render mounts every slot again, and a menu that was open closes.
- **The composer's row holds one small control for each thing, never a row of selects** (#483). A thing with one
  choice is a select with no border of its own (`MakingSelect` in `apps/web/src/components/composer-choice.tsx`);
  a thing with several is one button that reads as what was chosen and opens a popover of labelled selects
  (`ModelMenu`: "claude-sonnet-5-5 · Low"). What each reads as is a rule without React
  (`apps/web/src/lib/composer-choice.ts`). The part that can be long (a model's id) is the one that is cut short
  (`truncate` on it, `min-w-0 shrink` on the button), and the part that says the choice (the effort) is never cut.
  A sentence about a control goes into its menu; only what stops a send is said in `ComposerNote`.
- **A select whose options explain themselves**: the option holds the label and a line under it, the trigger
  shows the label alone (`<SelectValue>{label}</SelectValue>`), and the option takes `textValue={label}` so that
  typing a letter finds it. An option that opens a form instead of choosing (A season) leaves the select's
  `value` as it was: the select is controlled, so nothing else is needed, and the dialog takes the keyboard.
- **A select in a narrow menu cuts a long name without an ellipsis** (shadcn's `SelectTrigger` makes its value a
  flex box, where `line-clamp` shows none): `IN_MENU` in `composer-choice.tsx` is the classes that end it in one.
- **A popover's content is not in the page while it is closed.** What it loads (a provider's models) is kept by
  the component that holds the popover and asked for when it first opens (`useModels`), or every opening lists
  them again.
- **Whatever holds the thread has a height of its own** (`h-svh`, or a parent with one). The thread keeps the
  newest turn at the top of its viewport by reserving a screen of room under it; in a box that grows with its
  content (`min-h-…`) that room grows the box, which grows the room: at 390 pixels the Writers' room grew by 3,000
  pixels a second from the second message on. A browser driver shows it as a button that is "not stable" for the
  whole wait, and `offsetHeight` of the section read twice shows it at once.

## The Writer's panel: one runtime above the pages

There is one assistant-ui runtime in the application, in `WriterProvider`
(`apps/web/src/components/writer-provider.tsx`, around `Shell` in `App.tsx`), and one conversation in it
(#481). `WriterPanel` and the Writers' room draw it; a page reads and drives it with `useWriter()`
(`apps/web/src/lib/writer.ts`). The rules without React are `apps/web/src/lib/writer-panel.ts`.

- **Never give a page a runtime of its own** (`useDataStreamRuntime` in a component of a page). That is what
  #478 and #480 came from: a second thread drawn by hand, and a conversation nobody listed. A page that wants
  the Writer to do something asks through `useWriter().ask(text)`.
- **A form lends the conversation its tools while it is open**: `attach(() => form, at)` when it mounts,
  `.at(…)` when its kind, entry or job changes, `.detach()` when it goes (`Box` in `describe-box.tsx`). The
  provider reads the form at each request, so the getter must read the form's store, not a value of a render.
  A turn that holds a form's tools is stopped when that form goes: its tool calls would set fields of a form
  nobody sees.
- **What the page posts is made in the runtime's `body`**, which may be an async function and is called for
  each request of a turn: the conversation is created there, at the first ask (`studio.create`), so that
  opening the panel makes nothing. assistant-ui reads the tools (`registerModelContextProvider`) before it
  calls `body`, and it reads them whenever a component asks for the model context, in a render too: anything
  with an effect (a form's `onAsk`, clearing the problem line) belongs in `body`.
- **`thread.isRunning` stays true between the requests of one turn**, so it is the one "the Writer is at work"
  for a turn with twenty form tool calls. Read it with `useSyncExternalStore(runtime.thread.subscribe, …)`
  above the thread, where `useThread` has no provider yet.
- **A conversation is put into the runtime with `runtime.thread.reset(messages)`** (`toThread` in
  `apps/web/src/lib/stored-thread.ts` makes them from the Studio's stored ones), after `cancelRun()` if a turn
  runs. A read that answers late must not replace a newer one: count the reads and drop the stale answer.
- **What the page tells the Writer** goes with each request as `page` (`pageOf` in `apps/web/src/lib/page-context.ts`,
  read in the provider's `body`): the route the address opens (never the address, and never what the page is: the
  Studio knows that from the route), the entry its `:param` names by itself (hidden unless the shape of an entry),
  its declared parts as they report themselves now (`useTell`; each `DataTable` and `DataList` that is not `inner`
  reports through `reportOf` in `lib/list-report.ts`: counts, chosen selects that are known choices, sort and typed
  filter, and a served list only for a current answer), the open form's kind and entry, and the tools of that form
  the page declared. Everything but the route can come from a link someone else made: it is cut at a character's
  edge, a part named like a secret is dropped and a key-shaped text hidden (`SECRET_NAME`, `KEY_SHAPED`); the Studio
  does both again and gives it to the model beside the message as untrusted. Beside any page but the Writers' room the
  Writer saves nothing. To see what a request told in a trial, type "what do you see" with the scripted model of
  `apps/studio/tests/form_trial.py`: it says back its instructions' page section, the untrusted block and its tools.
- **What the browser keeps is one key** (`gm.writer-panel`: open or not, and the conversation's id), read
  through `keptFrom`, which takes nothing that is not that shape. Nothing about the panel is stored on a server.
- **The panel pushes the page aside from 1280 pixels, so a page's columns follow the page area, not the
  window.** `<main>` is a container (`@container/main`), and a page's own layout classes are
  `@min-[49rem]/main:` where they would be `lg:` and `@min-[65rem]/main:` where they would be `xl:`. Those are
  the window's 1024 and 1280 pixels less the menu (13rem) and less 2rem: the page area is narrower than the
  window by the menu **and by the window's scrollbar** (15 to 17 pixels on Windows, none on a phone or a Mac),
  and a container is measured without it, so a class at exactly 51rem would stack the Rules page's four cards
  on a 1280 pixel window that showed them in a row. Nothing moves while the panel is closed. `sm:` and `md:` stay: under
  1280 pixels the panel lies over the page. A row of three fields that used `md:grid-cols-3` (a job's or an
  agent's provider, model and effort; an arc's three dates) is the exception: at 1280 pixels with the panel
  open, `md:` still holds and the provider select ran into the model field, so those rows follow the page
  area too (`@min-[49rem]/main:grid-cols-3`, #586). A dialog, a sheet and a popover are drawn outside `<main>`: inside
  them a container class of `main` never applies, so keep the window's classes there.
- **The composer takes the keyboard when a turn starts** (assistant-ui's `unstable_focusOnRunStart`, on by
  default). In the panel a turn also starts outside the thread, from a form's box or **Suggest**, and the
  person must stay where they pressed: the panel's thread has it off (`focusOnRunStart` of `Thread`), and
  `reveal()` opens the panel without giving it the keyboard.
- **Escape closes the panel only where it lies over the page**, and only an Escape nothing in it took first: a
  Radix menu that closes and the composer stopping a turn (`cancelOnEscape`) both call `preventDefault` from a
  listener on the document, which runs before React's `onKeyDown` on the panel, so `e.defaultPrevented` tells them
  apart. Closed by the person, the keyboard goes back to **Ask the Writer** (`#writer-button`).
- **With the scripted model the thread may not scroll to a new ask** in a long conversation: the newest ask
  stays at the bottom edge with the arrow down over it. It is the trial's model, not the page: the thread
  scrolls the ask to the top over some 300 ms, the **Reasoning** block locks the scroll for 200 ms while it
  opens (`useScrollLock`), and a model that streams its first thought within that time freezes the scroll
  where it is. With 0.9 seconds before each answer (a hosted model takes longer) the ask is at the top every
  time. To see it in a trial, put `await asyncio.sleep(0.9)` at the start of `ScriptedModel.stream` in your
  copy of `apps/studio/tests/form_trial.py`.
- **A route change is not instant in a browser test**: after a click on a link of the menu, the page you
  left is still there for a moment, with its box. Wait for something only the new page has before you type.
- **In a browser test** the box and its field share a label: `getByRole("textbox", { name: "Describe what you
  want" })` is the field, and the panel is `#writer-panel` (`getByRole("complementary", { name: "The Writer"
  })`). The panel's own composer is the textbox inside it.

## Trying it in a browser

The repository has no browser test runner. A page is tried by hand or with a headless browser
kept outside the repository: Playwright with its own headless shell (`chromium.launch({ headless: true })`
and no `channel`). A browser the machine already has works too (use a current `playwright-core`: an older one
starts the installed Edge or Chrome and loses it at once, with "Target page, context or browser has been
closed"), **but not on a Windows machine a person signs in to**: an installed Edge or Chrome checks the
account's logon at every launch, each launch counts as failed logons, and a pass that launches it a few times
locks the account. If one must be used, launch it once for the whole run. Without a game:

1. `bun run build`, then start the service with a state folder and the data API open:
   `SWG_MCP_TOKEN=<24 characters or more> SWG_MCP_WEB=open SWG_MCP_STATE_DIR=<an empty folder> bun dist/swg-source-mcp.mjs`.
   It listens on port 8080 (`SWG_MCP_PORT`) and keeps its store as a SQLite file in that
   folder. `SWG_MCP_WEB=open` is for a machine nobody else reaches. With it, running tools from
   the pages is off: add `SWG_MCP_WEB_ACTIONS=on` to try a form that runs one.
2. `cd apps/web && bun install && bun dev`: the pages on port 5173 (on Windows it may answer on
   `localhost` and not on `127.0.0.1`), with `/api` proxied to
   `GM_CORE_URL` (default `http://127.0.0.1:8080`) and `/studio` to `GM_STUDIO_URL`.
3. Put made-up records in through the API or the tools; a call that needs the game fails, and the
   page must say so in a sentence.
4. Look at 1280 pixels wide, in the dark and the light theme, with an empty list and with a long
   one. Wait for the page's own content before a screenshot: the data arrives after the first
   paint.
   A record only the game writes (a tell, a game event) has no API to add one: put made-up rows
   into the SQLite file in the state folder with `node:sqlite` while the service runs.
5. Say in the pull request what you looked at, and what you could not: with no game no tool call
   succeeds.

- **Behind a password** (`SWG_MCP_WEB_PASSWORD` in place of `SWG_MCP_WEB=open`, to see a control ask for it
  again): a headless browser signs in from the page itself, `fetch("/api/login")` with JSON in
  `page.evaluate` after loading `/`, and puts state in the same way through the page's own `POST`s. Several
  trials on one machine each take their own ports: `SWG_MCP_PORT`, `SWG_MCP_HOST=127.0.0.1`, and
  `bun dev --port <n> --strictPort` with `GM_CORE_URL`.
- **A control the open deployment refuses** (a policy that lets an agent act alone, a key, a prompt made live)
  cannot be seen through with `SWG_MCP_WEB=open`: the service answers with what to set instead. To look at what
  the page shows after it, start the service declared private for your own machine:
  `SWG_MCP_WEB=private SWG_MCP_WEB_ALLOW=127.0.0.1 SWG_MCP_WEB_PROXIES=none` (it refuses to start with the
  address list and no word about proxies).
- **A page's Studio parts without a Studio** (an agent's model, the Writer's prompts): the page reads
  `/studio/settings` and `/studio/prompts`. A few lines of `node:http` kept outside the repository that answer
  those two with made-up models, on the port `GM_STUDIO_URL` names, are enough to look at them.
- **Wait for `load`, not `networkidle`.** The live tick and Vite's own socket keep the network busy:
  a screenshot that waits for an idle network times out. Wait for a text of the page's own content.
- **Look at 390 pixels wide too** wherever the page holds the chat's thread or a row of controls, and measure
  what "fits" means instead of reading a picture: the bounding boxes of the row's buttons (the same middle, each
  inside the composer, none over the next), `scrollWidth` against `clientWidth` of each button, and the
  document's `scrollWidth` against the window's. A menu fades in: wait a third of a second before its picture.
  While a dialog is open, the page behind it is hidden from roles: `getByRole` finds nothing there, read it by a
  CSS selector. The `innerText` of a button whose parts are flex items has a line break between them.
- **`pkill -f <name>` in `docker exec <it> bash -c '…'` stops the shell that runs it**: the pattern is in that
  shell's own command line. Put the commands in a script file in the container and run that.
- **Started from WSL through `wsl -e bash -lc`, a background process dies with that shell** (`&` and
  `nohup` are not enough): start each with `setsid -f`. `setsid` forks, so the pid of `setsid cmd &` is
  not the service's: stop it by the pid that listens on its port (`ss -ltnp`), after checking its
  working folder is yours. From Git Bash on Windows, a path argument such as `/turns` is turned into a
  Windows path: set `MSYS_NO_PATHCONV=1`.
- **What an upgrading server sees** (only for a migration that is meant to keep rows): build `origin/main` in a worktree of its own (`git worktree add`,
  with `node_modules` linked), start it on a database of your own, put the old state in through its
  data API, stop it, and start your branch on the same database. Remove the worktree after. In the
  container of the checks it is shorter: `git archive origin/main | docker exec -i <it> tar -xf - -C /main`, then
  `bun install --frozen-lockfile && bun run build` there, start `/main/dist/…` on a state folder, put the old state
  in, stop it by the pid on its port, and start `/src/dist/…` on the same folder. Wait a minute and more: what
  the clock writes at its first tick (#486: one line for each theme) is what the upgrade shows.
- **Rows that can overlap get a row each in the year view.** Bars on one lane hide each other and their titles
  run together (#486: four themes in force all year drew one bar). The server events still share one lane;
  an arc and a theme have a row each, titled and linked.
- **An upgrade on PostgreSQL, as a deployed server meets it** (only for a migration that is meant to keep rows): pull the previous release's images
  (`ghcr.io/magaoidh-swg/swg-gamemaster:<version>`, `-web`, `-studio`), build yours (`docker build -t <yours>-core .`,
  `docker build -t <yours>-web apps/web`), and write a compose file of your own with its own `name:` and port, no
  Docker socket and `SWG_MCP_SERVER_CONTAINER` set to a name that does not exist. Start it on the old images, put
  state in through the API, then `up -d` again with your images on the same volume. `down -v` after.
- **What the game says about itself** (the bridge's `hello`: its version, `detached=`, `builder=`) needs a
  game that answers. Give the stack a made-up one: a container of `node:24` (it runs the `.ts` file as it is)
  that starts the repository's fake Docker engine (`startFakeDocker` in `packages/docker-engine/fake-docker.ts`)
  with `TMPDIR` on a named volume the service's container also mounts, sets a container (the
  `SWG_MCP_SERVER_CONTAINER` name) whose `onExec` answers the console's `ping`, `game enumerate` and `hello`
  as `boot()` in `drivers/swg-source/story.test.ts` does, and links its socket to a fixed name; the service reads
  it from `SWG_MCP_CONFIG` (`{"socketPath": "/<volume>/docker.sock"}`). The service asks `hello` once for each
  start of the game: give the container a new `startedAt` to make it ask again. Never mount the host's
  Docker socket into a test stack.
- **A turn of the runner** has no API to add one either: insert a `queued` row into `turn` in the
  SQLite file, and a Studio started beside the service claims it (with no model set it ends as
  failed, which is enough to see what the turn was given).

The whole stack as containers, with the Studio and PostgreSQL:
[docs/stack.md](../../../docs/stack.md). `bun run build` must pass (skill `gm-checks`); it runs
the type check of the pages.
