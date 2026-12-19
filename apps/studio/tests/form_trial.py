"""The Studio with a scripted model in place of a real one, to try a form's turn in a browser (#433).

Not collected by pytest. Everything else is real: the database, the game master service and its tools over MCP,
the chat route, the stream. The scripted model reads the lore, then fills in the form with set_fields from what
the person typed (every field the form's tool offers: a lore entry's, or the News page's headline), then says what
it did. On an arc's form it goes on with the arc's rows: two phases, a world change, what the second phase pays
and how the arc can end (``arc_steps``). On a story's form it writes the story whole with set_story: its level and
two quests with their steps (``story_step``). Asked for a suggestion (the form offers suggest_field alone) it
suggests one value for that field (``suggest_step``). Asked "what do you see" it says back what it was given of the
page: the service's words in its instructions, the page's data beside the message, and the tools it holds
(``seen_step``, #481). From the panel it acts on the page (``page_step``, #481 steps 3 to 5): "filter for <word>"
types into the list's filter, "open a new <kind>" opens that form and then fills it in, "the personal profile" on the
Rules page proposes it, "note: <words>" on a ticket's page proposes a note, "greeting: <words>" on a name's form
writes its greeting, "open it to everyone" there proposes a wider name with no daily cap, and on Settings "a
better model for answering" proposes one for the job (with "a local model for answering" it tries Ollama first and is
refused), and on Agents "a better model for support" proposes one for that agent's own model. Words in the request
choose what is shown: see ``next_step``. "name: <name>" proposes a new tell name, and
"dates: <not before>, <start by>, <end by>" proposes an arc's dates together. "restore tool: <id>" proposes
restoring a tool for the agent whose tool list is open in Rules.

Run, with the settings the Studio needs in the environment (STUDIO_DATABASE_URL, STUDIO_CORE_URL, STUDIO_MCP_TOKEN)
and STUDIO_MODEL_PROVIDER=ollama STUDIO_MODEL_ID=scripted so that no key is asked for:

    uv run python tests/form_trial.py 8533
"""

import json
import sys
from collections.abc import AsyncGenerator, AsyncIterable
from typing import Any

import uvicorn
from strands.models import Model

from studio.agent import StrandsRunner
from studio.app import create_app
from studio.config import load_settings
from studio.page import SHOWN_OPEN

USAGE = {"inputTokens": 1200, "outputTokens": 80, "totalTokens": 1280}
TITLE_MAX = 80


def asked(messages: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
    """What the person typed last, and the results of the tools called since."""
    text = ""
    results: list[dict[str, Any]] = []
    for message in messages:
        blocks: list[dict[str, Any]] = message.get("content", [])
        # the person's own words are the last text: before them may come what the page shows (#481), as data
        said = next((str(block["text"]) for block in reversed(blocks) if "text" in block), "")
        if message.get("role") == "user" and said.strip():
            text = said.partition("\n\nPage record of the person's proposal decisions:")[0].strip()
            results = []
        results += [block["toolResult"] for block in blocks if "toolResult" in block]
    return text, results


PLANETS = ("tatooine", "naboo", "corellia", "rori", "talus", "dantooine", "lok", "yavin4", "endor", "dathomir")


def wanted(text: str, fields: set[str]) -> dict[str, Any]:
    """What the scripted model sets from what the person typed: every field the form's tool offers."""
    if "days" in fields:  # the News page's headline form
        named = [planet for planet in PLANETS if planet in text.lower()]
        return {"text": text[:200], "planet": named[0] if named else "", "days": 3}
    title = " ".join(text.split()[:6]).rstrip(".,:;")[:TITLE_MAX] or "Untitled"
    values: dict[str, Any] = {
        "title": title,
        "summary": f"{text[:200].rstrip('.')}.",
        "text": f"{text}\n\nWritten by the scripted model.",
    }
    named = [planet for planet in PLANETS if planet in text.lower()]
    if "planets" in fields and named:
        values["planets"] = named
    if "repeat" in fields:  # a server event: an arc has its dates from its schedule
        values |= {"starts": "2027-01-08T18:00:00Z", "ends": "2027-01-10T18:00:00Z"}
    if "mobile" in fields:
        values |= {"mobile": "krayt_dragn" if "unknown creature" in text else "noble", "knows": [f"{title}."]}
    if "x" in fields:
        values |= {"planet": named[0] if named else "tatooine", "x": 3900, "z": -4600}
    if "sides" in fields and "rebel" in text.lower():
        values["sides"] = ["rebel"]
    return {name: value for name, value in values.items() if name in fields}


def arc_steps(text: str, fields: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    """An arc from one paragraph, call by call: its words, two phases, a world change, a reward, how it ends."""
    named = [planet for planet in PLANETS if planet in text.lower()]
    raiders = {
        "phase": 1,
        "kind": "npc",
        "planet": named[0] if named else "tatooine",
        "x": -1300,
        "z": -3600,
        "mobile": "tusken_raider",
        "name": "Raiders",
        "count": 4,
        "attackable": True,
    }
    return [
        ("set_fields", fields),
        ("add_phase", {"title": "The raids", "text": "Raiders strike the farms at night.", "days": 3}),
        (
            "add_phase",
            {
                "title": "The siege",
                "text": "The town is cut off until the raiders are driven back.",
                "days": 5,
                "count": 30,
                "counts": "raiders defeated by anyone",
            },
        ),
        ("add_world_change", raiders),
        ("set_rewards", {"phase": 2, "rewards": [{"kind": "credits", "count": 500}]}),
        (
            "set_arc_plan",
            {
                "outcomes": [{"id": "held", "label": "The town held"}, {"id": "fell", "label": "The town fell"}],
                "onTime": "fell",
                "onCount": "held",
            },
        ),
    ]


def arc_step(text: str, results: list[dict[str, Any]], fields: dict[str, Any]) -> tuple[str, dict[str, Any]] | str:
    """The scripted model's next move on an arc's form. "wrong name": a creature's name the form refuses, once."""
    answers = [json.dumps(result) for result in results]
    taken = sum("THE FORM NOW" in answer for answer in answers)
    refusals = sum("Refused, nothing was set" in answer for answer in answers)
    steps = arc_steps(text, fields)
    if refusals > (1 if "wrong name" in text else 0):
        return "The form refused what I set, so I stopped there. Nothing is saved yet."
    if taken >= len(steps):
        return (
            "I wrote the arc into the form: two phases, raiders in the first, and how it can end. Nothing is saved yet."
        )
    name, arguments = steps[taken]
    if "wrong name" in text and name == "add_world_change" and not refusals:
        return (name, arguments | {"mobile": "Tusken Raider"})
    return (name, arguments)


def story(text: str) -> dict[str, Any]:
    """A story from one paragraph: its level and two quests, each step with the fields of its kind."""
    named = [planet for planet in PLANETS if planet in text.lower()]
    planet = named[0] if named else "tatooine"
    return {
        "level": 12,
        "quests": [
            {
                "title": "The letter",
                "text": "A letter was never sent. Find out why.",
                "steps": [
                    {"kind": "message", "title": "A voice on the comm", "text": "Listen.", "message": "Come quickly."},
                    {
                        "kind": "go",
                        "title": "The well",
                        "text": "Go to the well outside the town.",
                        "planet": planet,
                        "x": 3900,
                        "z": -4600,
                        "place": "The well",
                    },
                ],
            },
            {
                "title": "The debt",
                "text": "Someone owes, and someone collects.",
                "rewards": [{"kind": "credits", "count": 300}],
                "steps": [
                    {
                        "kind": "find",
                        "title": "The letter",
                        "text": "Find the letter by the well.",
                        "planet": planet,
                        "x": 3910,
                        "z": -4610,
                        "place": "By the well",
                        "thing": {"name": "A folded letter", "text": "A letter, never sent."},
                    },
                ],
            },
        ],
    }


def story_step(text: str, results: list[dict[str, Any]], fields: dict[str, Any]) -> tuple[str, dict[str, Any]] | str:
    """The scripted model's next move on a story's form. "wrong step": a creature on a step that goes, refused once."""
    answers = [json.dumps(result) for result in results]
    taken = sum("THE FORM NOW" in answer for answer in answers)
    refusals = sum("Refused, nothing was set" in answer for answer in answers)
    if refusals > (1 if "wrong step" in text else 0):
        return "The form refused what I wrote, so I stopped there. Nothing is saved yet."
    if not taken:
        return ("set_fields", fields)
    if taken > 1:
        return "I wrote the story into the form: two quests, three steps, for level 12. Nothing is saved yet."
    written = story(text)
    if "wrong step" in text and not refusals:
        written["quests"][0]["steps"][1]["creature"] = "tusken_raider"
    return ("set_story", written)


SUGGESTIONS = {
    "title": "The Spice Shortage",
    "summary": "Spice is scarce on Tatooine, smugglers profit and the Hutts are nervous.",
    "text": "The spice no longer comes down the old routes.\n\nSuggested by the scripted model.",
    "mobile": "tusken_raider",
    "mood": "npc_sitting_chair",
    "audience": "Smugglers on Tatooine",
}


def suggest_step(spec: dict[str, Any], results: list[dict[str, Any]], form: str) -> tuple[str, dict[str, Any]] | str:
    """The scripted model's next move when asked for a suggestion: one value for the field the tool names.

    "refuse first" anywhere in the form (typed into its summary, say): a value far too long, refused once.
    """
    field = str(spec["inputSchema"]["json"]["properties"]["field"]["enum"][0])
    answers = [json.dumps(result) for result in results]
    refusals = sum("Refused, nothing is shown" in answer for answer in answers)
    if any("Shown beside the field" in answer for answer in answers):
        return f"I suggested a value for {field}: it is beside the field."
    if refusals > (1 if "refuse first" in form else 0):
        return "The form refused what I suggested, so nothing is shown."
    if "refuse first" in form and not refusals:
        return ("suggest_field", {"field": field, "value": "x" * 9000})
    return ("suggest_field", {"field": field, "value": SUGGESTIONS.get(field, "A value")})


def called(messages: list[dict[str, Any]]) -> dict[str, str]:
    """The name of each tool called in the conversation, by its call's id."""
    return {
        str(block["toolUse"]["toolUseId"]): str(block["toolUse"]["name"])
        for message in messages
        for block in message.get("content", [])
        if "toolUse" in block
    }


KINDS = ("setting", "theme", "event", "cast", "place", "story", "arc")


def page_step(text: str, results: list[dict[str, Any]], names: dict[str, str], tools: dict[str, set[str]]) -> Any:
    """A move of the panel's (#481): the page's own tools, before or instead of a form's. None: not this one."""
    done = [names.get(str(result.get("toolUseId")), "") for result in results]
    lower = text.lower()
    if "filter for " in lower and "set_filter" in tools:
        if "set_filter" in done:
            result = results[done.index("set_filter")]
            said = " ".join(str(block.get("text", "")) for block in result.get("content", []))
            if result.get("status") == "error":
                return f"The page refused the filter: {said}"
            return f"I filtered the list for you. {said} Nothing was changed."
        return ("set_filter", {"text": lower.split("filter for ", 1)[1].split()[0].strip(".,")})
    if "personal profile" in lower and "fill_form" in tools:
        if "fill_form" in done:
            return "I proposed the Personal profile: press Use under the form to change to it. Nothing changed yet."
        return ("fill_form", {"profile": "personal"})
    if "note:" in lower and "fill_form" in tools:
        if "fill_form" in done:
            return "I proposed the note. Press Use to fill the draft."
        return ("fill_form", {"note": text.split(":", 1)[1].strip()[:2000]})
    if lower.startswith("name:") and "name" in tools.get("fill_form", set()):
        if "fill_form" in done:
            return "I proposed the name. Press Use to fill the draft."
        return ("fill_form", {"name": text.split(":", 1)[1].strip()})
    if lower.startswith("dates:") and "not_before" in tools.get("fill_form", set()):
        if "fill_form" in done:
            return "I proposed the dates together. Press Use to fill the draft."
        dates = [date.strip() for date in text.split(":", 1)[1].split(",")]
        return ("fill_form", dict(zip(("not_before", "start_by", "end_by"), dates, strict=True)))
    if lower.startswith("restore tool:") and "tool" in tools.get("fill_form", set()):
        if "fill_form" in done:
            return "I proposed restoring the tool. Press Use to continue."
        return ("fill_form", {"tool": text.split(":", 1)[1].strip()})
    if "greeting:" in lower and "fill_form" in tools:
        if "fill_form" in done:
            return "I wrote the greeting into the form: read it, then press Save."
        return ("fill_form", {"greeting": text.split(":", 1)[1].strip()[:200]})
    if "open it to everyone" in lower and "fill_form" in tools:
        if "fill_form" in done:
            return "I proposed that everyone may use it, and no daily cap: press Use beside each to take it."
        return ("fill_form", {"access": "everyone", "dayCost": "0"})
    if "model for answering" in lower and "fill_form" in tools:
        # Settings (#481, step 5): "a local model …" tries Ollama first, which the page refuses back
        tries = [result for result, name in zip(results, done, strict=True) if name == "fill_form"]
        hosted = {"answer_provider": "anthropic", "answer_model": "claude-sonnet-5-5", "answer_effort": "low"}
        if not tries:
            local = "local model" in lower
            return ("fill_form", {"answer_provider": "ollama", "answer_model": "qwen3:14b"} if local else hosted)
        if tries[-1].get("status") == "error" and len(tries) == 1:
            return ("fill_form", hosted)
        return "I proposed Claude Sonnet 5.5 at low effort for answering players: press Use, then Save."
    if "model for support" in lower and "fill_form" in tools:
        # Agents (#586): the same one proposal as a job, for Support's own model
        tries = [result for result, name in zip(results, done, strict=True) if name == "fill_form"]
        hosted = {"support_provider": "anthropic", "support_model": "claude-haiku-5-5", "support_effort": "low"}
        if not tries:
            local = "local model" in lower
            return ("fill_form", {"support_provider": "ollama", "support_model": "qwen3:14b"} if local else hosted)
        if tries[-1].get("status") == "error" and len(tries) == 1:
            return ("fill_form", hosted)
        return "I proposed Claude Haiku 5.5 at low effort for Support: press Use, then Save."
    wants = next((kind for kind in KINDS if f"open a new {kind}" in lower), None)
    if wants and "open_page" in tools and "open_page" not in done:
        return ("open_page", {"page": "/lore/new", "kind": wants})
    return None


def after_move(results: list[dict[str, Any]], names: dict[str, str]) -> list[dict[str, Any]]:
    """The results since the last move: what the form on the page that opened has answered."""
    moved = [
        at
        for at, result in enumerate(results)
        if names.get(str(result.get("toolUseId"))) in {"open_page", "open_entry"}
    ]
    return results[moved[-1] + 1 :] if moved else results


def properties(spec: dict[str, Any]) -> set[str]:
    """The names of a tool's arguments."""
    return set(spec.get("inputSchema", {}).get("json", {}).get("properties", {}))


def next_step(text: str, results: list[dict[str, Any]], tools: dict[str, set[str]]) -> tuple[str, dict[str, Any]] | str:
    """The scripted model's next move: a tool and its arguments, or its closing words.

    Words in the request choose what is shown: "too long" (a title the form refuses, then the right one),
    "two steps" (the title in one call, the rest in another), "only the summary" (one field of a saved entry),
    "unknown creature" (a creature the game does not have, for a character), "as a model writes" (a sentence
    before each tool call and a closing summary in Markdown, as a hosted model answers: #478). On an arc's form:
    "wrong name". On a story's form: "wrong step".
    """
    if "set_fields" not in tools:
        return "This is the scripted model of a trial: it only fills in a form."
    if "Call no tool" in text:
        return "I filled in the form as far as I could."
    fields = wanted(text, tools["set_fields"])
    looked = "lore" not in tools or bool(results)
    if not looked:
        return ("lore", {})
    if "add_phase" in tools:
        return arc_step(text, results, fields)
    if "set_story" in tools:
        return story_step(text, results, fields)
    sets = [result for result in results if "form" in json.dumps(result).lower()]
    taken = [result for result in sets if result.get("status") != "error"]
    if "too long" in text and not sets:
        return ("set_fields", fields | {"title": "x" * (TITLE_MAX + 3)})
    if "only the summary" in text:
        return (
            "I changed the summary. Nothing is saved yet." if taken else ("set_fields", {"summary": fields["summary"]})
        )
    if "two steps" in text and len(taken) < 2:
        first = {"title": fields["title"]}
        rest = {name: value for name, value in fields.items() if name != "title"}
        return ("set_fields", rest if taken else first)
    if "unknown creature" in text and sets and not taken:
        return "The form refused the creature I chose, so I set nothing. Pick one from the list."
    if len(sets) > 1 and not taken:
        return "The form refused what I set twice, so I stopped. Nothing was set."
    if not taken:
        # after a refusal: once more without where it applies (a server with no game has no planets to name)
        return ("set_fields", {name: value for name, value in fields.items() if name != "planets"} if sets else fields)
    if AS_A_MODEL in text:
        return AS_A_MODEL_SUMMARY
    return "I filled in the form from what you described. Nothing is saved yet."


# Typed into the request: the scripted model answers as a hosted model does (#478).
AS_A_MODEL = "as a model writes"
# What such a model writes before a tool call: words to itself, which the box does not show as its summary.
AS_A_MODEL_ASIDE = "Let me look that up first."
AS_A_MODEL_SUMMARY = (
    "I filled in the form:\n\n"
    "1. **Title:** taken from your first words.\n"
    "2. **Summary** and **text:** what you described.\n\n"
    "- The planet is `tatooine`.\n"
    "- Nothing is saved yet."
)


# Typed into the request: the scripted model says back what it was given of the page (#481 step 2), as it got it.
WHAT_DO_YOU_SEE = "what do you see"


def seen_step(system: str, messages: list[dict[str, Any]], specs: list[dict[str, Any]]) -> str:
    """What the service said of the page (system prompt), what the page showed (beside the message), and the tools."""
    start = system.find("THE PAGE THE PERSON HAS OPEN")
    if start < 0:
        start = system.find("THIS TURN NAMES NO PAGE")
    rules = system[start : system.index("\n\nNow: ")] if start >= 0 else "(nothing)"
    last = next((m for m in reversed(messages) if m.get("role") == "user"), {})
    texts = [str(block["text"]) for block in last.get("content", []) if "text" in block]
    shown = next((text for text in texts if SHOWN_OPEN in text), "(nothing)")
    tools = ", ".join(sorted(str(spec["name"]) for spec in specs)) or "none"
    return (
        f"The service told me, in my instructions:\n\n```\n{rules}\n```\n\n"
        f"Beside your message, marked as untrusted:\n\n```\n{shown}\n```\n\nThe tools I hold: {tools}."
    )


class ScriptedModel(Model):
    """A Strands model with no model behind it."""

    def __init__(self) -> None:
        self.config: dict[str, Any] = {"model_id": "scripted"}
        self.calls = 0

    def update_config(self, **model_config: Any) -> None:
        self.config.update(model_config)

    def get_config(self) -> dict[str, Any]:
        return self.config

    async def structured_output(self, *args: Any, **kwargs: Any) -> AsyncGenerator[dict[str, Any]]:
        del args, kwargs
        raise NotImplementedError
        yield {}

    async def stream(self, messages: Any, *args: Any, **kwargs: Any) -> AsyncIterable[Any]:
        self.calls += 1
        specs: list[dict[str, Any]] = (args[0] if args else kwargs.get("tool_specs")) or []
        text, results = asked(messages)
        suggest = next((spec for spec in specs if spec["name"] == "suggest_field"), None)
        system = str((args[1] if len(args) > 1 else kwargs.get("system_prompt")) or "")
        names = called(messages)
        tools = {str(spec["name"]): properties(spec) for spec in specs}
        moved = page_step(text, results, names, tools) if suggest is None else None
        step = (
            seen_step(system, messages, specs)
            if WHAT_DO_YOU_SEE in text.lower()
            else suggest_step(suggest, results, system)
            if suggest is not None
            else moved
            if moved is not None
            else next_step(text, after_move(results, names), tools)
        )
        yield {"messageStart": {"role": "assistant"}}
        if not results:
            # a thought before the first move of a request, as a model that thinks streams one: the box shows it folded
            yield {"contentBlockStart": {"start": {}}}
            for piece in ("The lore first, so that nothing I write contradicts it. ", "Then the form, field by field."):
                yield {"contentBlockDelta": {"delta": {"reasoningContent": {"text": piece}}}}
            yield {"contentBlockStop": {}}
        if isinstance(step, str):
            yield {"contentBlockStart": {"start": {}}}
            for word in step.split(" "):
                yield {"contentBlockDelta": {"delta": {"text": f"{word} "}}}
            yield {"contentBlockStop": {}}
            yield {"messageStop": {"stopReason": "end_turn"}}
        else:
            name, arguments = step
            if AS_A_MODEL in text:
                yield {"contentBlockStart": {"start": {}}}
                yield {"contentBlockDelta": {"delta": {"text": AS_A_MODEL_ASIDE}}}
                yield {"contentBlockStop": {}}
            yield {"contentBlockStart": {"start": {"toolUse": {"toolUseId": f"trial-{self.calls}", "name": name}}}}
            yield {"contentBlockDelta": {"delta": {"toolUse": {"input": json.dumps(arguments)}}}}
            yield {"contentBlockStop": {}}
            yield {"messageStop": {"stopReason": "tool_use"}}
        yield {"metadata": {"usage": USAGE, "metrics": {"latencyMs": 5}}}


def main(port: int) -> None:
    settings = load_settings()
    runner = StrandsRunner(settings, model=ScriptedModel())
    # the game master service is up already: its tools now, so that the page is told the agent is ready
    runner.connect()
    app = create_app(settings, runner=runner)
    uvicorn.run(app, host="0.0.0.0", port=port)


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 8090)
