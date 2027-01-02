---
name: batch
description: Work through a milestone of brgame, or through named GitHub issues, without the user - fresh coder agents build the tasks, a fresh merger agent reviews and merges each pull request, until the user has to play or decide something. Use when the user asks for a batch, for an orchestrator, or to let agents work through a milestone or several issues.
---

# Running a batch

You are the lead as orchestrator. You start agents, act on what they report and keep going until the user is needed. You write no code, read no diffs and
review nothing, because your context has to last the whole day.

**Everything that counts is on GitHub**, so a batch that died is started again with the same command. Never keep a decision only in your context.

**Starting `/batch` is the user's approval** to build and merge into `main`, without asking again, every `ready` task of that milestone, or the issues they named. Nothing
else. Only one batch runs at a time, and no other merger next to it: if the user has one running, say so and stop.

Best in a fresh session. If this one has already done other work, suggest `/batch` in a new one first.

## 1. Read the state

At the start, after every merge, and whenever your context was summarised:

```sh
git fetch --quiet; .claude/skills/engineer/plan.sh show "<milestone>"
gh pr list --author @me --json number,title,isDraft,headRefName
```

Without a milestone or issues, ask which milestone. Issues that the user names outside a milestone must be settled: criteria that can be checked, a design in
`doc/design.md`, small enough for one or two agents. Leave out the others, and say why.

**What an earlier session left,** before anything new. Only for issues of this batch, and never for one labelled `needs-user`, as that is parked:
- A pull request that is ready: merge it, see 3.
- A draft with one `**Sent back**` comment: repair it, see 3. With two: park it.
- `in-progress` without a pull request: look for its branch in `.claude/skills/github/audit.sh`. `IN USE`, or changed within the last hour: another session may be on it, so leave it and
  tell the user. Otherwise a fresh agent goes on in that worktree: say in its brief that there is work to look at first.

**Next tasks:** labelled `ready`, not `in-progress`, and waiting for nothing. Tasks named under **Together with** are one piece of work for one agent. Two that change the
same files never run side by side: the second waits for the merge of the first.

Tell the user in a line each what you start with, and where you expect to stop. Don't wait for an answer.

## 2. Build: one agent for each pull request

- **Look at the gauge before every start,** also of a merger: `npm run usage -- --window`. LOW: see 4. Less than half left: two agents at once at most. Otherwise three, the merger included.
- Label the issue `in-progress` and remove `next`. Make a worktree from a fresh `origin/main` with `node_modules` linked, as in the `github` skill.
- Start a fresh `sim-coder` or `ui-coder`. The issue is the brief: give its text, the worktree, the number, what has changed since it was written, and the line
  **"Batch: take it as far as the pull request."** Its own file says what that means. Issues that are not a `task` get a brief as in `CLAUDE.md`, "Briefs".
- An issue with both rules and screens: the `sim-coder` gets the line **"Batch: only commit."** instead, then a fresh `ui-coder` in the same worktree takes it as far as the pull request.
- Don't poll: you are woken when an agent finishes. Until then, do nothing.
- Stop an agent that has clearly left its task. Look at what it has changed first, and keep that.

When it reports:
- **A pull request:** merge it, see 3. If its `reviewer` could not start, start one yourself first.
- **A design question:** decide small, easily changed details yourself, and write them on the issue. Anything else: park it.
- **Unfinished:** one fresh agent goes on from there. If that one doesn't finish either, park it.

**To park:** comment on the issue with the question, or with what is wrong and where the work is. Label it `needs-user`, remove `in-progress`, and see that its work is committed. Go on
with what doesn't depend on it.

## 3. Merge: a fresh agent for each round

As soon as a pull request is ready. **One merger at a time:** others that become ready meanwhile wait for the next round, which takes them all.

Start a `general-purpose` agent with this brief:

> You are the merger of brgame. Read `.claude/skills/github/SKILL.md` and follow "Merging what is pending" for these pull requests only: #…. The user approved
> merging them, except changes to the files that guard `main`. Run `merge.sh` in the foreground with a timeout of 10 minutes, and again if that runs out. Clean up only
> the worktrees and branches of what you merged. If `main` turns out broken by it, revert that merge as the skill says: this needs no approval. Report in 15 lines at most, for each: MERGED, SENT BACK or NEEDS THE USER, and why. For what was merged
> also what is new to try, with the scenario, and whether recordings or unfinished runs stop working.

- **MERGED:** back to 1. Make sure that the issue is closed: an open one keeps the next task waiting. Note what is new to try for the report.
- **SENT BACK, the first time:** a fresh coder in the same worktree, with the `**Sent back**` comment as the brief and the line "Batch: repair this pull request." Then a new round. Count by
  the comments on the pull request, not from memory.
- **SENT BACK again, or NEEDS THE USER:** park it.
- `main` is broken and the merger could not revert it: start nothing more, and tell the user at once.

Pull requests by others are never part of a batch.

## 4. When the limit is LOW

Start nothing, and let the running agents finish. Then wait for the reset in the background and stop: this costs nothing, and wakes you once.

```sh
while npm run --silent usage -- --window | grep -q '^LOW'; do sleep 300; done; echo "The limit has reset."
```

Tell the user when that is, and that the computer has to stay awake. Afterwards go on with 1. Agents that the limit cut off count as unfinished.

## 5. Stop

Go on until nothing is left that can be built or merged, and nothing is running:
- everything left waits for an open "Play: ..." issue, or for something that is parked;
- or the milestone has no `ready` tasks any more.

Never go around a play issue, and never close one: that is for the user. Don't refresh `play/` either: say that an update is ready.

Report in 20 lines at most:
- why it stopped, and what the user has to do now: with a play issue, what to try, with the scenarios;
- what was merged, in a line each, and whether recordings or unfinished runs stop working;
- what is parked or unfinished, and where;
- what it cost: the gauge before and after, and the number of tasks. Other sessions count too, so say if any were running.

If something is parked, end with the first question. Say that `/batch "<milestone>"` in a fresh session goes on from there.
