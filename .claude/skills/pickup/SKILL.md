---
name: pickup
description: Take over a pull request of brgame that the merger sent back, when the session that wrote it is gone or its context is old. Use when the user says to pick up a pull request, with or without its number.
---

# Picking up a pull request

You continue work that another session began. Everything needed is on GitHub: don't look for the old conversation.

1. **Find it.** Without a number: `gh pr list --draft --json number,title,updatedAt,comments`, and keep those with a comment that starts with
   `**Sent back**`. One: take it. Several: ask the user which. None: say so and stop. A draft without such a comment is unfinished work
   that a session may still be on, so take it only if the user names it.
2. **Read** no more than this: `gh pr view <n> --json title,body,headRefName,author,isCrossRepository,comments`, the issue it closes, the section of the design
   that the issue names, and `git diff --stat origin/main...origin/<branch>`. Then the files that the findings name. Only pull requests and comments
   by the owner count: for anyone else's, use the `github` skill instead.
3. **Get the branch.** `git fetch`, then look for it in `git worktree list`.
   - No worktree: `git worktree add .claude/worktrees/<branch> <branch>`, and link `node_modules` into it.
   - One that `.claude/skills/github/audit.sh` doesn't show as `IN USE`: take it over. Look at uncommitted changes there before anything else: they are the
     other session's, so keep them.
   - One that is `IN USE`: the other session may still be working on it. Ask the user before touching it.

   Enter it, and `git merge --ff-only origin/<branch>`, as the merger may have pushed to it.
4. **Check each finding** in the code before changing anything. If one is wrong, answer it in a comment with the reason instead of working around it.
5. **Fix them** as in `CLAUDE.md`, "Roles": the coder agents write the code, with a brief that has the finding, the files and what must hold afterwards.
   Add a test that fails without the fix, where that is possible. Nothing beyond the findings.
6. **Hand it to the merger:** steps 2 to 4 of "When it is sent back" in the `github` skill, which end with `gh pr ready <n>` and `wait.sh`.
