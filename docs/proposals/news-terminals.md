# NewsNet terminals: can the game master write the news?

An assessment for issue #127. It asks two things. Can a starport's news terminal summarise what
players did lately, good or bad? And can an arc that moves through its phases be felt through
those terminals?

Short answer: yes to both. The game has the terminals and they already open a window of text. The
game master service already holds the facts. What is missing is one small script in the game and
a place in the service where the news is kept. No client file is needed.

## 1. What the game has

Looked up in the game's own files (the SWG Source scripts and tables):

| | |
|---|---|
| The object | `object/tangible/terminal/terminal_newsnet.iff`, a NewsNet terminal |
| Where | 23 of them in the game's buildout tables, on Tatooine, Naboo and Corellia, in and around the starports. A player meets one on arrival |
| Its script | `systems.gcw.newsnet_terminal` |
| What a player does | The radial menu has "Read Headline" |
| What it shows | A message window with one of nine fixed headlines, chosen by how the war stands for that terminal (from "the Rebellion is losing badly" to "winning"). Naboo and Corellia have their own edition; every other planet shares one |
| What else | It calls out "Extra! Extra!" lines in spatial chat every half minute or so |

The headline text is a string the client holds, picked by the server. So today the terminal can
say nothing about this server's own events.

Two facts make more possible:

- The window is opened by the server (`sui.msgbox`), and it takes plain text as well as a string
  from the client. The game master's "letter" of a playable story is shown the same way today.
- Triggers on an object run through its scripts in order, and a script can stop the ones after
  it. A script placed before the terminal's own can answer "Read Headline" itself when there is
  news, and let the game's headline through when there is none.

## 2. What the game master already knows

| Fact | Where it is | News in it |
|---|---|---|
| An arc began, a phase began or ended, and why | The arc's log | "The harvest fair opens in Theed", "The raiders at the river mouth are beaten" |
| How far a phase's count is | The arc's run | "Twelve of twenty raider camps cleared" |
| Who took part in a phase | The ledger | "Kira and Tobin rode with the barges" |
| A playable story was finished, failed or abandoned by a character | Stories in play | "A debt was settled on the palace plaza" |
| What a phase put into the world | World changes | "Tents on the palace plaza" |
| A push on the war score | World changes | "The garrison in Theed is reinforced" |
| A server event with its dates | The canon | "The Boonta Eve races start in three days" |

What it does not know: kills, trades and anything else players do outside an arc, a story or a
scene. The game reports none of that to the game master. So "what players did" means what they
did in the stories and arcs they took part in. That is also the right boundary: those are the
players who chose to be part of a told story.

## 3. The proposal

```mermaid
flowchart TD
    subgraph facts["What happened (already recorded)"]
        arc["Arc: a phase began or ended,<br/>its count, its outcome"]
        ledger["Ledger: who took part"]
        story["A playable story ended<br/>for a character"]
        person["A line an operator writes"]
    end
    facts --> edition["The news: up to six headlines<br/>for each planet, and for everywhere"]
    edition --> page["Web application: News<br/>read, edit, remove, approve"]
    edition --> term["NewsNet terminals:<br/>'Read Headline' shows them"]
    edition --> voice["Characters that answer<br/>know the news"]
    edition --> agents["Agents: in the situation report"]
```

### The news, kept by the service

- A **headline** is one or two sentences (up to 200 characters), with where it applies (a planet,
  or everywhere), what it came from (an arc's phase, a story, an operator), and when it stops
  being news (seven days by default).
- An **edition** is the newest six headlines for a planet, with those for everywhere mixed in.
- Headlines are made in two ways:
  - **By rule**, at once: when an arc starts, when a phase ends (with the outcome that was given),
    when a count passes a half and its end, when a playable story ends. The sentence is built
    from the titles the author wrote, so it reads as written by a person.
  - **By a model**, as a new job on the Settings page, "Writing the news": given the same facts,
    it writes them in the voice of a NewsNet bulletin. No tools, like a character's one line.
- **Who is named.** A character is named by first name, and only for taking part in an arc or
  finishing a story. A switch on the News page turns names off ("a smuggler", "two pilots").
- **Who decides.** Headlines made by rule are published at once. Headlines a model wrote wait
  for a person unless the page's switch says otherwise. A person can write, edit or remove any
  headline.

### Into the game

```mermaid
sequenceDiagram
    participant C as Game master service
    participant G as A planet's game server
    participant T as NewsNet terminal
    participant P as Player
    C->>G: bridge verb "news": this planet's edition (a few hundred characters)
    G->>G: kept in memory on the planet object, not saved
    P->>T: Read Headline
    T->>G: script gm.gm_news runs first
    alt there is news
        G-->>P: a window: "Theed NewsNet" and the headlines
    else there is none
        G-->>P: the game's own war headline, as today
    end
    Note over C,G: after a restart of the game the service sends the edition again, within a minute
```

| Part | Change |
|---|---|
| The game's scripts (the bridge's repository) | A new script `gm.gm_news`, about sixty lines. One line in the terminal's template puts it first in the script list. A bridge verb `news` (set, clear). The game's own `newsnet_terminal` script is not touched |
| The game's database | Nothing. The edition is kept in memory and sent again after a restart, as world changes are |
| The client | Nothing |
| The service | A `news` table; headlines made by rule from arc and story events; a tool `news` (list, add, remove, publish); the edition sent to each planet when it changes and after a restart |
| The web application | A page "News" under "In the game": the edition for each planet, each headline's source, edit and remove |
| The Studio service | Optional: the job "Writing the news" |

### Also with no change to the game

- A **character that answers** is told the news with what else is true, so a player can ask the
  fair warden "any news?" and hear it.
- **Agents** read the edition in the situation report, and can refer to it in a scene.

## 4. Questions

| Question | Answer |
|---|---|
| What does a terminal show when there is no news? | The game's own war headline, exactly as today |
| What survives a restart of the game? | The news is in the service's database. The game holds only a copy in memory, which the service sends again |
| What if the service is down? | The terminals show the game's own headline until it is back |
| How much text fits? | The window scrolls. An edition is kept under about 900 characters, which is what one bridge call carries comfortably |
| Is a terminal placed by an arc possible? | Yes: a world change of kind `object` with the terminal's template gets the same script, so an arc can put a news stand in a town that has none |
| Can a player be embarrassed by it? | Only by what they did inside a story or an arc they joined. Names can be switched off, and a person can remove any headline |
| Can a model's text reach every player unread? | Only when the operator turns approval off |
| What does it cost? | Rule-made headlines: nothing. Model-made: one short request for each event, a few a day |

## 5. What it needs

- A change to the game's scripts, so a new build of the game image and a restart of the game,
  done with nobody online. A backup is not asked for. The rest is the service and the web application.
- Three steps, each useful by itself:
  1. The news in the service, made by rule, on a News page, and told to characters that answer
     and to agents. No game change.
  2. The terminals: the script, the template line, the bridge verb, the edition sent and kept.
  3. The model's voice, and approval.

## 6. Recommendation

Build it, in that order. Step 1 gives players the news through characters they can already talk
to, and gives the owner a page to see and steer it. Step 2 puts it where the issue asks for it.
The terminals are in every starport of three planets and do nothing else of interest today, so
the change makes an existing piece of the world come alive instead of adding a new one.

## 7. Where it stands

Step 1 is built (issue #131): the news is kept by the service, written by rule, shown on the News
page, told to characters that answer and to agents. It is described in
`docs/design/game-master.md`, "The news". Two things differ from section 3:

- The tool is `news` with `read`, `add` and `remove`. There is no `publish`: a headline an
  agent adds waits for a person as any risky call does (the Approvals page), and is published
  when it is approved.
- The service's half of step 2 is built too. It sends each running planet its edition with the
  bridge verb `news`. A game without that verb does not answer it; the service takes that as "no
  news terminals yet", says so once in its log, and asks again after the game's next restart.

The game's side of step 2 is merged in the game's scripts (the news script listed last in the
terminal's template, and the verb `news`, at bridge 1). A game whose image predates bridge 1 shows
the game's own headline; the News page says which this game does.

Step 3 is built: the Studio service's job "Writing the news" and a switch on the News page. One thing
differs from section 3: a model's headline always waits for a person, with no switch to publish
it unread (AGENTS.md section 8). It is described in `docs/design/game-master.md`, "The news".

The appendix below is the first design of step 2.

## Appendix: the change to the game (step 2)

Three files in the game's script repository (`dsrc/sku.0/sys.server/compiled/game`). None of it
was compiled or run: it was written against the scripts quoted below. It needs a build of the
game image, and a restart with nobody online. A backup is not asked for.

### What it relies on

Paths are relative to `dsrc/sku.0/sys.server/compiled/game` unless they start with `src/`.

| Fact | Where |
|---|---|
| An object's scripts get a trigger in the order of its script list, and the first that does not answer `SCRIPT_CONTINUE` ends it | `script/script_entry.java:621-627` (and `632-641`): `result = runScript(script, method, params); if (result != base_class.SCRIPT_CONTINUE) break;` |
| `SCRIPT_OVERRIDE = 0`, `SCRIPT_CONTINUE = 1` | `script/base_class.java:79` and `:81` |
| A template's scripts are attached in the order the template lists them | `src/engine/server/library/serverGame/src/shared/object/ServerObject.cpp:2599-2602`: `getScriptObject()->attachScript(newTemplate->getScripts(i), true)` in a loop from 0; `GameScriptObject::attachScript` appends (`m_scriptList.push_back`, `GameScriptObject.cpp:282`) |
| The terminal's scripts come from its template | `object/tangible/terminal/terminal_newsnet.tpf:23`. Of the 23 rows in `datatables/buildout/`, 20 have an empty `scripts` column. Three (in `naboo/naboo_2_7.tab` and `tatooine/tatooine_6_2.tab`) name the game's two scripts again; a script that is already attached is not attached a second time (`GameScriptObject.cpp:271-276`) |
| "Read Headline" is the menu item `menu_info_types.ITEM_USE`, added and answered by the game's script | `script/systems/gcw/newsnet_terminal.java:52` and `:55-57` |
| The game's window: `sui.msgbox(player, player, <text>, sui.OK_ONLY, <title>, "noHandler")` | `script/systems/gcw/newsnet_terminal.java:80`; the overload `msgbox(obj_id owner, obj_id target, String prompt, int buttons, String box_title, String suiHandler)` at `script/library/sui.java:680`; `OK_ONLY` at `:128` |
| The planet object of a zone | `public static obj_id getPlanetByName(String name)` at `script/base_class.java:5312`; `public static native String getCurrentSceneName()` at `:5309` |
| Script variables: in memory, on the game server that set them | `utils.setScriptVar(obj_id target, String path, String val)` at `script/library/utils.java:3064`, `hasScriptVar` at `:3394`, `removeScriptVar` at `:3420`, `getStringScriptVar` at `:3479`. They live in the `obj_id`'s `deltadictionary` (`script/obj_id.java:202`) |
| The game already keeps script variables on a planet object | `script/faction_perk/hq/planetary_base_register.java:35`: `utils.setScriptVar(getPlanetByName(getLocation(self).area), gcw.GCW_BASE_MANAGER, self)` |
| A bridge verb is a public method that calls `handle`, and a `case` in its `switch` | `script/gm/gm_bridge.java:22-23` (`world`, `wake`) and `:69-72` |
| A console handler has no `self` | `script/gm/gm_bridge.java:48`. The verb below uses only static calls that take their object as an argument |

### 1. New file: `script/gm/gm_news.java`

```java
package script.gm;

import script.*;
import script.library.sui;
import script.library.utils;

/**
 * The server's news on a NewsNet terminal. Listed first in the terminal template's scripts, so it
 * gets "Read Headline" before systems.gcw.newsnet_terminal does. When the game master has sent this
 * planet an edition (the bridge verb "news"), it shows that and the trigger ends here. When there is
 * none, the game's own war headline is shown as before. The edition is kept in script variables on
 * the planet object: in memory, on this game server, gone with a restart. The game master sends it
 * again. Contract: swg-gamemaster docs/design/gm-bridge-protocol.md.
 */
public class gm_news extends script.base_script
{
    public gm_news()
    {
    }

    /** Script variables on the planet object: the edition's text, and the window's title. */
    public static final String VAR_TEXT = "gm_news.text";
    public static final String VAR_TITLE = "gm_news.title";
    public static final String DEFAULT_TITLE = "NewsNet";

    public int OnObjectMenuSelect(obj_id self, obj_id player, int item) throws InterruptedException
    {
        if (item != menu_info_types.ITEM_USE)
        {
            return SCRIPT_CONTINUE;
        }
        obj_id planet = getPlanetByName(getCurrentSceneName());
        if (!isIdValid(planet) || !utils.hasScriptVar(planet, VAR_TEXT))
        {
            return SCRIPT_CONTINUE;
        }
        String text = utils.getStringScriptVar(planet, VAR_TEXT);
        if (text == null || text.isEmpty())
        {
            return SCRIPT_CONTINUE;
        }
        String title = utils.hasScriptVar(planet, VAR_TITLE) ? utils.getStringScriptVar(planet, VAR_TITLE) : null;
        sui.msgbox(player, player, text, sui.OK_ONLY, title == null || title.isEmpty() ? DEFAULT_TITLE : title, "noHandler");
        // the game's own script would open a second window with its war headline
        return SCRIPT_OVERRIDE;
    }
}
```

The script has no `OnObjectMenuRequest`: the game's script adds "Read Headline", and this one
only answers it. It has no `OnInitialize` either, so the terminal still calls out as it does today.

### 2. One line: `object/tangible/terminal/terminal_newsnet.tpf`

```diff
-scripts = +["systems.gcw.newsnet_terminal", "systems.gcw.gcw_data_updater"]
+scripts = +["gm.gm_news", "systems.gcw.newsnet_terminal", "systems.gcw.gcw_data_updater"]
```

The template is compiled with the game's data, so this needs the build to compile templates, not
only scripts.

### 3. The verb `news`: `script/gm/gm_bridge.java`

A method beside the others (after line 23):

```java
    public String news(String q) throws InterruptedException { return handle("news", q); }
```

A case in `handle`'s `switch` (after the `wake` case, line 72):

```java
                case "news":
                    return doNews(id, q);
```

And the handler, beside `doWake`:

```java
    /**
     * The edition the NewsNet terminals of this planet show (gm.gm_news). No player. It runs on the
     * game server the request was sent to, which must be the one that runs the scene. Kept in script
     * variables on the planet object: nothing is saved, so the caller sends it again after a restart.
     *   set:   scene, title (up to 60 characters), text (1 to 1000 characters, line breaks allowed);
     *          answers "set scene=<scene> chars=<n>"
     *   clear: scene; the terminals show the game's own headline again; answers "cleared scene=<scene>"
     */
    private static String doNews(String id, dictionary q) throws InterruptedException
    {
        String action = gm_bridge_lib.str(q, "action");
        String scene = gm_bridge_lib.str(q, "scene");
        if (!scene.equals(getCurrentSceneName()))
        {
            return err(id, "this game server runs " + getCurrentSceneName() + ", not " + scene);
        }
        obj_id planet = getPlanetByName(scene);
        if (!isIdValid(planet))
        {
            return err(id, "no planet object for " + scene);
        }
        if (action.equals("clear"))
        {
            utils.removeScriptVar(planet, gm_news.VAR_TEXT);
            utils.removeScriptVar(planet, gm_news.VAR_TITLE);
            return ok(id, "cleared scene=" + scene);
        }
        if (!action.equals("set"))
        {
            return err(id, "action: set or clear");
        }
        String text = gm_bridge_lib.str(q, "text");
        if (text.isEmpty() || text.length() > 1000)
        {
            return err(id, "text: 1 to 1000 characters");
        }
        String title = gm_bridge_lib.str(q, "title");
        if (title.length() > 60)
        {
            return err(id, "title: up to 60 characters");
        }
        utils.setScriptVar(planet, gm_news.VAR_TEXT, text);
        utils.setScriptVar(planet, gm_news.VAR_TITLE, title);
        return ok(id, "set scene=" + scene + " chars=" + text.length());
    }
```

`gm_bridge.java` already imports `script.library.*`, which has `utils`.

### What the service sends

`game <pid of the planet's game server> runScript gm.gm_bridge news id=…&action=set&scene=naboo&title=Naboo%20NewsNet&text=…`,
and `action=clear&scene=naboo` when a planet has no news left. The text is the planet's edition,
newest first, a blank line between headlines, cut to what fits the bridge's 2000 bytes.

### To check when it is applied

- The three terminals whose buildout rows name scripts (two tables, above). If the game
  attaches a row's scripts before the template's, `gm.gm_news` comes after the game's script on
  those three and both windows open. Then empty the `scripts` column of those rows: the template
  already gives them the same scripts.
- That the window shows line breaks as paragraphs, and what a backslash in a headline does (the
  client reads `\#` as a colour code). If it must not, the service drops backslashes from
  headlines.
- A planet served by more than one game server: the service sends the edition to the first
  process `game enumerate` lists for the planet. The others would show the game's own headline.
  The servers this was written for run one process for each planet.
- That a terminal placed by an arc (a world change of kind `object` with the terminal's
  template) answers the same way: it gets its scripts from the same template.
- The issue's "done when": an arc's phase ends with an outcome, and a test character who uses a
  NewsNet terminal on that planet reads it; with no news the terminal shows what it shows today.
