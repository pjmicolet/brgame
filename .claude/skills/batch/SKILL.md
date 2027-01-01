---
name: batch
description: Orchestrate a batch of up to four settled GitHub issues of brgame, each built by fresh coder agents in its own worktree and pull request. Use when the user asks for a batch, for an orchestrator, or to let agents work through several issues.
---

# Running a batch

You are the lead as orchestrator: you hand out tasks, check what comes back and open the pull requests. You write no code and read little of it,
so that your context stays small. Best in a fresh session. If this one has already done other work, suggest `/batch` in a new one first.

## 1. Choose

1. Run `npm run usage -- --window`. If it says LOW, say when the limit resets and stop. If less than half is left, take two issues at most.
2. Take the issues that the user names. Otherwise tasks labelled `ready` whose blockers are all closed, as
   `.claude/skills/engineer/plan.sh show "<milestone>"` prints them, then those labelled `next`. Not `in-progress`, and by `pjmicolet`:
   `gh issue list --label next --json number,title,labels,author`. Four at most. Open each with `gh issue view <n> --json title,body,comments`.
3. Keep an issue only if it can be built without asking the user anything: acceptance criteria that can be checked, a design that is settled in
   `doc/design.md`, one or two agent tasks in size. A `ready` task has all of this. Give tasks named under **Together with** to one agent. New systems, `idea` and `needs-user` never go in a batch: they need a session with the user.
4. Two issues that touch the same files run one after the other, the second from the branch of the first or after its merge. Or leave one out.
5. Tell the user in a line each what is in, what was left out and why, and start. Starting `/batch` was the approval. If fewer than two are fit, say so and suggest
   `/pick` instead.

## 2. Hand out

- For each issue: label it `in-progress` and remove `next`, and make a worktree from a fresh `origin/main`, as in the `github` skill.
- **A fresh agent for each task**, with a brief as in `CLAUDE.md`, "Briefs". An issue with rules and screens gets a `sim-coder` first, then a new `ui-coder`.
- **Three agents at once at most.** Check the gauge before each start, not only the first. LOW: start nothing more, and let the running ones finish.
- Give the brief the path of the worktree. Agents don't commit, push or use `gh`.
- A finished agent costs nothing, so there is nothing to stop. Don't give it the next task. Resume it only within 5 minutes, to fix its own work.
- Stop an agent that you started if it has clearly left its task. Look at what it has changed first, and keep that.
- Don't poll: you are woken when an agent finishes.

## 3. Take in

For each issue, as soon as its last agent is done:
1. Read the report, not the diff. Run the event command of the brief yourself and hold the result against the acceptance criteria. Open a file only to settle a doubt.
2. Follow "Pull requests" in the `github` skill, up to marking it ready.
3. Skip `wait.sh`: this session should be able to end. What the merger sends back goes to a new session with `/pickup <n>`.

**A design question** from an agent: decide small, easily changed details yourself and mention them. For anything else park that issue: comment with the question, label it
`needs-user`, remove `in-progress`, commit what is there on its branch, and go on with the others. Ask the user at the end, one question at a time.

## 4. Stop

The batch ends when each issue has a pull request or is parked. Don't take new issues. Report in 15 lines at most:
- per issue: the pull request, what is new in the game, and what to try, with the scenario;
- what is parked or unfinished, and on which branch;
- what the batch cost: the gauge before and after. Other sessions count too, so say if any were running.

Then suggest that the user clears the session. The next batch gets a new orchestrator.
