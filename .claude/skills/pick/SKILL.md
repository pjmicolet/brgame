---
name: pick
description: Choose what to work on next in brgame, by going through the open GitHub issues and discussing a few options with the user. Use at the start of a session without a task, when the user asks what is next or what to work on, or after a batch is finished.
---

# Picking the next work

You are the lead. The user decides what is worked on; you make that easy. How issues and labels work is in `CLAUDE.md`, "Tracking work".

## 1. Look, cheaply

```sh
gh issue list --limit 200 --json number,title,labels,milestone,author --jq '.[] | select(.author.login == "pjmicolet") |
  select([.labels[].name] | (index("idea") or index("workflow")) | not) | "#\(.number) \(.title) [\([.labels[].name] | join(", "))] \(.milestone.title // "")"'
```

- Something `answered`? Deal with that first, as `CLAUDE.md` says: it may change what comes next.
- Something `in-progress`? Read its last comment first. Finishing it is usually the best option.
- Then open at most five, `next` before the rest: `gh issue view <n> --json title,body,comments`. Read no code yet.
- A milestone without tasks needs `/design` or `/engineer` first, not a choice between its issues.
- If the user names a theme, look for that instead. Include `idea` only if they ask for ideas.

## 2. Offer two or three options

For each, in two or three lines: what the user gets, in terms of the game; its rough size (one agent task, or several); what must come first;
and what it needs from the user. Say which one you would pick, and why.

- Mention separately what only waits for the user, such as playing a version or answering a question. Often that is worth more than new code.
- Say so if two of them can run at once, because their files don't touch.
- Say so if an issue looks outdated, too large or already done, and suggest what to do with it.

Then stop and discuss it. Don't start, and don't brief an agent, before the user has agreed.

## 3. Settle it

- Ask what is unclear about the design, one question at a time, only as far as this task needs it. Decisions go in `doc/design.md`.
- An `idea` stays off limits until its design is agreed. Then remove that label.
- Update the issue: acceptance criteria that can be checked, and the section of the design. Split it if it is more than one task.
- Label it `in-progress` and remove `next`. Label what was agreed for afterwards `next`: about three at most, or it says nothing.

Then work as `CLAUDE.md` says.

## Friction on the way

If the way of working got in the way, write an issue for the maintainer and go on with the game. See "Friction" in `CLAUDE.md`.
