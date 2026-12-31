# Playtesting by the tuner

The `tuner` agent plays the game without screens, about 20 runs at a time, and reports at most 10 findings to the Game Designer.
It runs on a cheap model, so **the tools do the work**: they play, record, and point at moments worth reading. The agent reads those
moments and says what is wrong. When it misses something or gets it wrong, improve the tool before the model or the prompt.

## What it can and can't tell

- Can: crashes, rejected actions, contradictions, repeated text, long stretches where nothing happens, deaths without warning,
  choices that never matter.
- Can't: whether it is fun or tense, or anything about looks, sound and controls. The user's own games decide those.
- 20 runs say nothing about balance or rare events. Those need `npm run simulate -- --runs 500`, which has no player in it.

## The tools

**`npm run playtest -- [--runs 20] [--seed 0] [--out <folder>] [--allow-dirty]`** plays whole runs with the scripted players of
`scripts/player.ts`, in turn: careful, talking, aggressive, random.
- Every run is saved as an ordinary replay (`doc/replays.md`) that names its commit, also when the game crashes in it.
- It refuses to start when tracked files have uncommitted changes, so that a replay's commit is always the whole truth.
  It says so when the commit is not `origin/main`.
- Suspicious moments become flags in the replay, named by kind and number, such as `quiet-2`.
- It prints one short summary: commit, seeds, a line per run (style, how it ended, actions, file), and per kind of flag how many,
  in how many runs, and the few worst with file and action. At most about 80 lines, whatever the number of runs.

**`npm run replay -- <file> --story [--from <moment>] [--to <moment>]`** tells a stretch of a run in order, a short line or two per
action: the time, what the player did, what came of it, and the words that were said. Repeated uneventful actions are folded into one line.

**`npm run replay -- <file> [--at <moment>] --explain <name or id>`** says why a person behaves as they do, from what they lived through.
All numbers are those that the game uses, and the parts add up to the totals.

**Kinds of flags**, with limits in one place in the script:

| Flag | Meaning |
|---|---|
| `crash` | The game threw an error, or rejected an action that it had offered |
| `quiet` | Many actions in a row in which nothing happened to the player |
| `repeat` | The same person gave the same answer again |
| `sudden` | The player died within very few actions of being in good health |
| `stuck` | The player went back and forth between the same few places |

A flag is a reason to look, not a fault: a scripted player also does silly things that no person would.

## A finding

Title; kind (bug, feel, text or balance); what happens and why it matters to a player; how many of the runs had it; the commit, replay file,
seed and action to look at; an existing issue that covers it, if any; and how sure the agent is. Fewer than 10 is fine. None is made up to fill the list.

The Game Designer checks each one in its replay, drops what doesn't hold, and takes the rest to the user one at a time.
**Only those the user accepts become issues**, written by the Game Designer. Replays stay on this computer, so an issue gives
the commit, seed, style and action, from which the run can be played again.
