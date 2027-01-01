# Using fewer tokens

The user hit the 5-hour limit on 29 December 2026 and asked for sessions about this alone.

## Measured, 27 to 29 December (7 sessions, 23 agents)

Local scripts, not in git: `.scratch/usage.py [hours]` (per session and agent), `.scratch/contexts.py [hours]` (what fills the contexts),
`.scratch/deep.py` (lost caches, repeated reads), `.scratch/cap.py` (effect of compacting earlier).
Cost is weighted: re-sent 0.1, new 1.25 (agents) or 2 (main session), written 5. How the 5-hour limit weighs them is not known.

- Agents are 81% of the cost, the main session 19%. All of it was on Opus at medium effort.
- Shares, roughly: reading code, docs and diffs 18%, writing code and commands 16%, output not visible in the files (probably mostly thinking) 15%,
  contexts cached again after a pause 7%, simulation output 2%, skill and connector lists 2%, test output 1%.
- Steps above 200,000 tokens: half of all steps, 70% of what is re-sent. Compaction only started at about 360,000.
- Three agents caused 45% of what agents re-sent.
- `src/sim/types.ts` is about 20,000 tokens and appears in 63 read commands, more than any other file. Then `src/sim/index.ts` (57),
  `config.ts` (49), `mapScene.ts` (43), `encounterMenu.ts` (39).

The day by day account is in `doc/usage-journal.md`.

## The log

`doc/usage-log.tsv` has a row for each agent and main session: steps, largest context, tokens re-sent, new and written, files read (estimate), cost.
`npm run usage` updates it, including sessions in worktrees, and prints averages. Run it before committing a batch, and commit the log: Claude Code deletes old transcripts.
To see the effect of a change: `npm run usage -- --since <when it was made>`.
Tasks differ in size, so wait for about 5 ordinary tasks, and look at `filesRead` and `peak` before `cost`. Don't compare cost between models: it is in
tokens of the model itself. Refactors and tooling are not ordinary tasks.

## The gauge

`npm run usage -- --window` estimates how much of the current 5-hour limit is used, over all projects on this machine, and when it resets.
`--at 2026-12-30T18:30` shows it for an earlier moment. The size, 19 M, is the lower of two times that the limit was reached. When it is reached again, compare
and correct `LIMIT` in `scripts/usage.ts`. Use on claude.ai or other machines is not counted.

## Changed on 29 December, effect not measured yet

1. Contexts are compacted at 200,000 tokens: `.claude/settings.json` and both coder agents. Estimated saving 14%.
2. No resuming of large contexts after a pause (rules in `CLAUDE.md`). Up to 7%.
3. `sim-coder` and `ui-coder` have only the tools they use. About 2%.
4. `ui-coder` runs on Sonnet, as a trial for one task. Compare cost, rounds of fixes and quality, then keep it or go back to Opus.

5. The rules code is split for reading in parts: `types.ts` and `config.ts` by subject, and `decide` in `npc.ts` (one function of 650 lines)
   into steps in `src/sim/npc/`. `doc/code-map.md` says where everything is.
6. `sim-coder` no longer reads all of `design.md` or runs the full suite, starts from the code map, and keeps files and functions short.

Over 12 `sim-coder` agents, `config.ts` and `types.ts` were about 8% of all tool output, mostly read in small pieces already.

## Next in the code

The tasks are GitHub issues with the label `code`.

Agreed with the user on 29 December: no comments by default. A type first, then an assertion, then a test, and a comment only for a reason or a
trap. Only in code that a task touches, not as a cleanup of its own.

To check a refactor: `node .scratch/same.ts save` before, `node .scratch/same.ts` after (18 s, 44 whole runs with every event; not in git).
The full suite takes 3 minutes and already uses nearly every core. Only a faster simulation or fewer whole runs would shorten it.

Since issue #156, checks on many seeds are in `tests/sim/every-seed/` and those on finished games in `tests/sim/whole-games/`, so that islands and games are
made once. `npm run test:wide` does them on more seeds, every night on GitHub.

Not worth it for now: a quiet test command, splitting `design.md`.

After about 5 ordinary tasks, compare: `npm run usage -- --since 2026-12-29T16:20`.
