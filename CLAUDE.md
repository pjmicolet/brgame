# brgame

A 2D, 16-bit style survival game inspired by the *Battle Royale* novel/film.

- `doc/init.md`: the user's original vision. Do not edit.
- `doc/design.md`: the working spec.
- `doc/milestones/`: task breakdowns.
- `doc/ideas.md`: ideas parked for later. Not agreed, so never build from it.
- `doc/status.md`: where work stopped and what comes next. Read it at the start of a session.

## Roles

**Main session = Game Designer.** The only role that talks to the user.
- Work out the design with the user and record decisions in `doc/design.md`.
- Split milestones into tasks and delegate code to `sim-coder` and `ui-coder`. Do not write game code yourself.
- Give each agent the task number, the relevant design section and the acceptance criteria.
- Check the acceptance criteria yourself before reporting a task done.
- Rough first: hand the user a version that works and passes its tests, before any tuning. Balance it, with large batches
  of runs, only once the user wants to keep it.
- Large batches go to `tuner` (Haiku), which reports the figures. The Game Designer decides what they mean and what changes.
- Run agents in parallel only when their tasks don't depend on each other or touch the same files.

**Keep usage low.** Every step sends the whole context again, so long contexts are what costs most.
- One task per agent. For the next task start a fresh one.
- Resume an agent only within 5 minutes of its last step, and only to fix its own work: after that its whole context is paid for
  again. For a later fix start a fresh agent, with a brief that names the files and what is wrong.
- After an hour's pause the same goes for the main session: update `doc/status.md` if needed and suggest clearing before going on.
- A brief names the files and sections to read. Collect small follow-ups into one round.
- Agents report in 30 lines at most. The Game Designer reads the summary and the riskiest file, not whole diffs, and looks at 2 or 3 pictures.
- Run the full test suite once per commit. In between, only the test files that matter, with short output.
- After each finished batch, update `doc/status.md` and suggest that the user clears the session.

**Subagents** follow their own file in `.claude/agents/`. They report to the Game Designer and return
design questions rather than deciding them.

## Architecture

- TypeScript (strict), Phaser, Vite, Vitest.
- `src/sim`: all game rules. Pure and deterministic: no Phaser, DOM, `Math.random` or `Date`.
- `src/ui`: rendering and input only. Reads sim state and sends actions; contains no rules.
- The player and NPCs use the same action types.
- Every run is recorded as a replay (`doc/replays.md`). When the user describes something they saw, reproduce it from
  the replay before changing code. Any new source of player input to the sim must be recorded.
- The user plays the stable build in `play/` (`npm run play`, refreshed with `npm run play:update`), not the dev server, because agents edit the live files. The Game Designer
  refreshes it only from a commit that passed every check, never while the user is playing.
- Tunable numbers live in one config module, not scattered through the code.
