# Usage journal

One entry per working day, newest first: what we did, what it cost, what we learned and what we try next. `doc/usage.md` explains the weights.
Figures are in millions of weighted tokens (M). They come from `npm run usage` and `.scratch/day.py <date>` (local, not in git).

## 30 December 2026

**Did:** 35 pull requests merged. Threats, hardening by experience, locked hospital rooms, several large places, one-crate caches, music. Also the move to
GitHub: issues, the `github` skill, the merger, the `reviewer`, lint, the playtester and the event harness.

**Cost: 42.8 M** (29 December: 46.8 M), in 23 main sessions and 68 agents.

| Where | M | Share |
|---|---|---|
| Game work, without the scans | 26.2 | 61% |
| Merger sessions and their `/code-review` agents | 7.3 | 17% |
| Workflow and tooling, mostly set up once | 6.0 | 14% |
| `reviewer` scans before pushing | 1.7 | 4% |
| Planning, documents, release | 1.6 | 4% |

By kind: new context 41%, context sent again 35%, output 24%.

**Better than the day before**
- An average `sim-coder` cost 0.56 M instead of 0.95, a `ui-coder` on Sonnet 0.38 instead of 0.87. Tasks were smaller too, so not all of it is a saving.
- Caches lost after a pause: 0.6 M instead of 1.7.

**Worse**
- Main sessions went from 18% to 43% of the cost. Five of the 23 made up over half of that. The largest ran for 7 hours, over four pull requests: 3.2 M.
- 15,000 lines were added in `src`, `tests` and `scripts`, against 31,000. Per line, game work alone cost about the same as the day before, and the whole day
  nearly twice as much. A crude measure, as moved code counts too.

**Wasted**
- The 5-hour limit stopped us from 18:35 to 21:10. It cut off the reviews of 102 and 103 near their end: 0.85 M with no result.
- The merger kept one context all day. At 23:50 it woke up with its cache gone and paid 0.3 M to find nothing to merge.
- `npm run usage` skipped every session in a worktree, so nobody could see any of this during the day. Fixed.

**Learned:** a 5-hour window seems to hold about 20 M. It ran out at 19.0 M on the 29th and at 20.6 M on the 30th, and 17.7 M did not reach it.
Two cases only, with different mixes of models.

**Changed:** a gauge for the current window, `npm run usage -- --window`, to check before a review or a coder agent starts. On the 30th it would have
said LOW from 18:20, and the two lost reviews started at 18:33.

**Changed:** one pull request per main session, then clear (estimate: up to 1 or 2 M a day). And we agree on the end state of a new system before
building it: hardening took six coder agents and about 3 M, partly because its shape changed after the first version.

**Changed:** the `batch` skill, an orchestrator for settled issues. The one of the 30th opened six pull requests in under 40 minutes for 6.4 M: about 2.3 M per
1,000 lines, as much as the locked rooms and less than the threats (3.0). Its fault was the timing: it began with less than an hour of the limit left.

**Changed:** the merger. Seven finished code reviews cost 2.9 M and found 10 important faults in five pull requests, so they stay. But three of the eight times that
work was sent back, it was only behind `main` or in a small conflict. The merger now settles that itself, doesn't read a diff again after a `/code-review`, and
gets a fresh session for each round. Estimate: 1 to 2 M on a day like this.

**Looked at and left alone:** terser agents. All prose together, briefs and reports included, was about 1 M, so halving it saves 1%. Output that the
transcripts don't show, probably mostly thinking, was about 6.5 M. Less effort for small fixes may be worth a trial.

**Also left alone:** the `reviewer` scan before pushing. It is cheap, looks for private material before it is public, and found a few real faults.

**Not measured yet:** the event harness, which was merged at 22:14. Compare agents from 31 December on.
