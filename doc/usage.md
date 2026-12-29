# Using fewer tokens

The user hit the 5-hour limit on 29 December 2026 and wants a session about this alone: use fewer tokens, and see whether better
tooling helps. No game work in that session.

## Measured on 29 December

`python3 .scratch/usage.py [hours]` lists every session and agent (local file, not in git).

- The session and its eight agents re-sent about 77 million tokens of context, against 5 million new and 1 million written.
- One `sim-coder`, kept for V2, V3 and V3b with follow-ups, was about a third of it: 119 steps, 24 million re-sent.
- Most contexts grew to about 350,000 tokens. The main session was just under a fifth of what was re-sent.
- Everything ran on Opus, except `tuner` (Haiku), which was not used.
- The full test suite takes 130 to 180 s on 8 cores. That costs time rather than tokens, as long as its output is kept short.

## Done

- Rules under "Keep usage low" in `CLAUDE.md`: one task per agent, precise briefs, short reports, fewer follow-up rounds.

## To look into, not decided

1. **What fills the contexts?** Not measured yet: whole files read, diffs, test output, screenshots or long reports. Do this first, from the
   session files, because the rest depends on it.
2. **Cheaper models.** Suggested: `ui-coder` on Sonnet for one task, compare, then decide. The user has not answered yet.
3. **Large files.** `src/sim/types.ts` (over 1,500 lines), `config.ts` and `encounters.ts` are read for almost every task. Would splitting them, or a
   short map of the code, save reading?
4. **Docs every agent reads.** `design.md` is 30 KB. Agents could read only the section they need, or it could be split by subject.
5. **Tools.** A quiet test command that prints only failures; one that runs only the tests that a change affects; one script for
   screenshots in the browser, since each `ui-coder` wrote its own; a language server for finding code without reading files.
6. **When to clear.** A fixed size at which the Game Designer hands over to a new session.

Measure again after a normal task, to see whether a change really helped.
