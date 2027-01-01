# Engineering decisions

How the game is built, and why: decisions that outlive one task. What the game does is in `design.md`, what is in which file in `code-map.md`.
Each entry gives the decision, the reason, and what was turned down. Correct an entry when it changes, rather than adding a second one.

## How work is planned

**Design, engineering and building are separate** (the user, 1 January 2027). The designer settles what and why, the engineer how and in which tasks, and building
starts from those tasks. The user approves the engineer's breakdown, and that covers building and merging all of it, up to the points where they play.

**The order of tasks is stored as links between GitHub issues** (sub-issues, and "blocked by"), not in text, so that a program can read it. A point where the user
plays is an issue that blocks what comes after. Turned down: a line `Needs: #n` in the issue, which nothing would check.
