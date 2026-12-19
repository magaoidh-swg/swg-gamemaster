# What small local models could not do

**The fact.** The Studio service's jobs, and the answers to players, were tried with models on the owner's
own machine before a hosted one. These things went wrong, each more than once.

- **A local 14B model could not hold a whole playable story** (issue #112): it lost track of the
  steps, the cast and the places between tool calls.
- **Smaller local models write tool calls the model server cannot read** when the content is long
  and structured (an arc with phases, a story with scenes).
- **A model that is refused does not stop.** One spent nine minutes and 28 attempts on a single
  draft, sending the same refused step again.
- **`gpt-oss:20b` failed the arc job twice** with tool calls that were not valid JSON.
- **`qwen3:14b` answering players as Support was not good enough** (issue #177): it closed a ticket
  it had itself marked "not verified", ran past its token cap before replying, and took a made-up
  character from a guide's example for a real one.
- **`gpt-oss:20b` answering players gave a direction it had not worked out** ("about 6 km
  north-east") without having read where the character stood, and wrote characters the game's
  chat shows as boxes ([note](the-chat-shows-a-box-for-typographic-characters.md)).

**How it was found.** On a live server, asking a local model for an arc and for a story
([changelog](../history/CHANGELOG.md), server 0.17.1 and 0.25.0; [AGENTS.md](../../AGENTS.md),
open questions), and the first real turns of a name answered here (issues #177, #218). The owner
then moved the live server to Claude with an API key (Haiku 5.5 at low effort for answering
players, Sonnet 5.5 at low effort for the Studio service). Whether a hosted model writes whole playable
stories is *unverified*.

**What it means for us.**

- A refusal says what is wrong in the model's own terms: "it has say and emote together", "it has
  none of … (it has: actor, text)". A refusal a model cannot act on is a bug.
- The Studio service stops a turn when the same step is refused three times in a row for the same reason
  (`REPEATS_MAX` and `Refusals` in `apps/studio/src/studio/agent.py`).
- A tool's schema describes nested content (`draft` describes an arc's phases), and numbers sent
  as text ("3") are taken as numbers.
- The Studio service explains a model's failure for a person, with what to try
  (`explain` in `apps/studio/src/studio/app.py`).
- Each job has its own model on the Settings page (`JOBS` in `apps/studio/src/studio/models.py`):
  the story job wants the strongest model, the voice job a fast and cheap one.
- The recommended set-up is a hosted model with a key (`RECOMMENDED` there); a local model is never
  a default. The models above are listed in `TOO_SMALL` with the jobs they failed, and the Settings
  and Agents pages warn when a job is set to one. Add a model there when it fails a job on a real
  server.
- Where the player stands is read by the service and given to a turn before it answers, and a
  reply is made plain by the service (`forGameChat`), not by asking the model.
- The service decides, not the prompt: nothing above is fixed by telling the model to behave.
