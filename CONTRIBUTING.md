# Contributing to brgame

Thank you for helping. [README.md](README.md) says how to install and play the game.

**Spoilers:** `doc/design.md` and the issues give away secrets of the game. Play first if you want to find them yourself.

## Report a bug or suggest an idea

Open an [issue](https://github.com/pjmicolet/brgame/issues/new/choose). For a bug, the recording of your run helps most, as it recreates the exact
moment. Press **P** when something looks wrong to flag it. With `npm run dev`, recordings are saved in `replays/`.

Report a security problem [privately](https://github.com/pjmicolet/brgame/security/advisories/new), not in an issue.

## Change something

1. **Ask first**, in an issue, for anything larger than a small fix. The owner decides what goes into the game. Issues labelled `idea` are not agreed
   yet, and `in-progress` means that someone is on it.
2. **Fork the repository and branch** from `main`, with one subject per branch.
3. **Find your way** with the table below.
4. **Check it:** `npm run check` (types, lint and unused code, in seconds), `npm run build`, and the test files around your change:
   `npx vitest run tests/sim/clock.test.ts`. All of them, `npm test`, take a few minutes and run on GitHub before merging. If you only changed documents, skip this step.
5. **Open a pull request.** The quick checks run there once the owner has allowed them, and all tests when it is about to be merged.

There is no licence yet. If you plan a larger contribution, ask in the issue how yours may be used.

| Where | What |
|---|---|
| `src/sim/` | Every rule of the game. [doc/code-map.md](doc/code-map.md) says what is in each file |
| `src/sim/config/` | The numbers that can be tuned |
| `src/ui/` | Screens and input, with Phaser. [doc/style.md](doc/style.md) keeps the screens consistent |
| `tests/` | Tests, with Vitest |
| `doc/design.md` | What the game should do. Where the code differs, one of them is wrong |
| `doc/replays.md` | How runs are recorded and played back |

`npm run lint` fails only on problems that are not in `lint-baseline.json`. Fix a new one rather than adding it there. After fixing old ones, run
`npm run lint -- --update`. If code with a known problem moves to another file, move its entry by hand.

## Rules that matter most

- **The same seed and actions always give the same run.** Nothing in `src/sim` uses `Math.random`, the date, the DOM or Phaser. Randomness comes from
  the seeded generator in the state.
- **No game rules in `src/ui`.** It shows the state and sends actions.
- **The player and everyone else use the same actions.** Every input of the player that reaches the rules is recorded.
- **Test every rule** you add or change.
- **Only original art and music,** or ask first. Never add anything copied from another game.
- Keep files and functions short, with names in the words of the design. Comment only on what the code cannot say itself.

## Try things quickly

- `?debug` in the address lists scenarios that start right at a situation, such as `?scenario=graves`.
- `npm run event -- graves` starts at such a scenario without the screen, or takes pictures of it: [doc/events.md](doc/events.md).
- `npm run replay -- <file>` shows what happened in a recording.
- `npm run simulate -- --runs 20` plays runs without a player and prints figures.

## Using an AI agent

That is welcome. Let it read [CLAUDE.md](CLAUDE.md), whose rules on issues, roles and merging are for the owner's own sessions. Read and try the
result yourself before you open the pull request: you answer for it.
