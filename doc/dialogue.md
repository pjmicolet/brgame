# Writing dialogue

Everything people say in a conversation is data. Changing it needs no code.

| File | What is in it |
|---|---|
| `src/sim/dialogue/stranger.ts` | Talking to someone who is not with the player |
| `src/sim/dialogue/companion.ts` | Talking to someone who travels with the player |
| `src/sim/dialogue/plotter.ts` | Someone in the group who plans, or planned, to kill another: the dark talk, and everything from the question what is wrong on |
| `src/sim/dialogue/goals.ts` | Looking for someone for somebody else: the parts shared by both trees, and the texts of the list of goals |
| `src/sim/dialogue/remarks.ts` | Hints about how they are taking it, what companions do, what people say who will not talk, and how they give their name on joining |
| `src/sim/dialogue/warnings.ts` | Someone was asking about the player: calling out (`CALLS_OUT`), the warning, and what they answered |
| `src/sim/dialogue/threats.ts` | What people answer when the player demands their food or their weapon |
| `src/sim/dialogue/demands.ts` | What people say who threaten the player: straight, or hesitant. A hesitant line always has "...", a straight one never |
| `src/sim/dialogue/hunter.ts` | Someone who is after the player: what they say was done to them, and the talk about it |
| `src/sim/dialogue/hunter-again.ts` | Their second talk about it, which settles it |
| `src/sim/dialogue/types.ts` | Every condition there is, with its values |

After a change, run `npx vitest run tests/sim/dialogue.test.ts`. It takes a second and says what is wrong and where.

## A node

```ts
know: {
  says: [
    { if: { manner: 'hard' }, text: 'So talk. Make it short.' },
    { text: "All right. I'm listening." },
  ],
  lines: [
    { id: 'ask-goal', text: 'What are you going to do out here?', to: 'goal' },
    { id: 'leave-early', text: "I'll leave you be.", feels: { affection: 3 }, to: 'parted' },
  ],
},
```

- **`says`**: of the texts that apply, the one with the most conditions is used. If several have as many, the first is.
  One must have no `if`. At most 110 characters.
- **`lines`**: the first four that apply are shown, so put the most important first. At least two should always apply.
  At most 60 characters.
- **`to`**: the next node. A line that asks them to join has a node for each answer: `to: JOIN`.
  One must always be shown, also after they said no. The rules decide the answer, not the text.
  A line that asks a hunter to let it go works the same way, with `to: PEACE`, or `to: SETTLED` in the second talk, which never leaves it open.
- For words that may come again soon, `or` gives other ways to say the same: `{ text: 'Tired.', or: ['Worn out.'] }`. They take turns.
- An ending has `end` instead of `lines`. Every path must end within five lines, and can't go round in circles.

## Conditions

All parts of an `if` must hold. A list means any of them: `manner: ['hard', 'plain']`. Days can be a range:
`day: { from: 5 }`. The most useful:

- `manner`: `frightened`, `friendly`, `hard`, `grieving` or `plain`. Worked out from who they are and whom they lost.
- `said`: the id of the line the player just said. Use it to have them react.
- `goal` and `goalWhy` (`home`, `answers` or `itself`), both `none` for those without a goal.
- `value`, `outlook`, `likes`, `trusts`, `fears`, `health`, `hungry`, `company`, `seeking`, `guarding`, `lost`, `day`, `night`.
- `met`, `last` (how the last conversation ended), `watched`. For companions `content`, `leaving` and `wary` (they suspect the player of a killing), `plotting`
  (they plan to kill someone, and the player has not asked what is wrong), `hinted` (the player could have noticed that, and has not asked),
  `cagey` (the player asked not long ago, or they dropped it by themselves) and `relented` (they gave up a plan against the player).
  The player must never learn whether it worked, so what comes after the question has to be true either way.
- `leftAsleep`: they woke up to find that the player had gone on without them, and the two have not talked since.
- `insisting` (they said no not long ago, and nothing has changed), `warned` (they told the player to stop asking) and
  `insisted` (how they take it, right after the player asked: `warned`, `again` or `gave-in`).
- `youArmed`, `youFood`, `youAlone`, `youHurt`, `youKilled`, `sought` (what the player knows of the person they seek).
- When the player looks for someone for somebody else: `helping`, `missing`, `word`, `reaction` and `waiting` for the one
  who asked, `wanted` and `found` for the one who is sought, `searching` for anyone, `reunited` for both afterwards.
- About revenge on the player: `wrong` (`stole-food`, `hurt`, `killed-companion`, `killed-kin`), `harm` (`some`, `grave`), `blame`
  (who started it: `you`, `them`, `victim`), `wasTold`, `starved`, `accused`, `answered` (what the player said in the first talk: `admitted`,
  `denied` or `nothing`). `score` says whether the one they have something
  to settle with is the player (`you`) or someone else (`other`).
- About a hunter who asks the player about someone else: `hunting`, `asking`, `prey` (what the player really knows of them).
- About a warning (these can also hold in the opening, after someone has called out): `hearsay` (they only heard of it), `warning`, `hunterNamed`, `hunterHurt`, `hunterArmed`, and `warner` for what they say they answered.

## What a line does

`feels` adds to their affection, trust and fear, for good. It counts once per person. Use a list to have it differ:
`feels: [{ trust: 3 }, { if: { manner: 'hard' }, trust: -3 }]`. The best fit is used, as with `says`.
With `countsAgain: true` a line counts in every conversation.

- The same points decide whether they join. About +40 in all (affection + trust - fear) is a very good conversation.
- After a line with points below zero in all, they may leave or attack, depending on who they are.
- How much it all counts is in `CONFIG.encounters.conversation`.

`does` makes something happen as well, such as `ask-name`, `ask-seen` or `give-food`. All of them are in `types.ts`
(`Line.does`, `HuntDeed` and `GoalDeed`).

`answers: 'admitted'` or `'denied'` marks a line to a hunter that they remember as the player's answer. The last one counts.

## Gaps

`{name}` is filled in by the game, and `{Name}` starts with a capital. The test says which condition each one needs.

| Gap | Example |
|---|---|
| `{name}`, `{you}`, `{day}` | Their name, the player's name, the number of the day |
| `{sought}`, `{soughtLooks}`, `{soughtHe}`, `{soughtHim}` | my brother, man of about 40, he, him |
| `{seenArea}`, `{seenWhen}` | C4, yesterday: where and when the player saw or heard of that person |
| `{lost}`, `{yourLost}` | my sister, your sister |
| `{newsLooks}`, `{newsHe}`, `{newsArea}`, `{newsWhen}` | What they tell when asked what they have seen |
| `{victim}`, `{victimName}`, `{wrongArea}`, `{wrongWhen}` | my brother, his name, where and when it happened: only in `hunter.ts` and `hunter-again.ts` |
| `{hunterName}`, `{hunterLooks}`, `{hunterState}`, `{hunterWeapon}`, `{hunterArea}`, `{hunterWhen}` | the person who was asking: only for warnings |
| `{who}`, `{they}`, `{them}`, `{their}` | the woman, she, her, her: only in `remarks.ts` |

## Rules

- **Never change or reuse an `id`.** Recorded runs refer to it. Text, conditions, points and order can change.
  Adding a line breaks no recording. Changing points can, since that changes what happens.
- **The player only says what is true.** A line that states a fact needs a condition that makes sure of it, such as
  `youArmed: true` for "I'm putting this down". The one exception is denying a wrong to a hunter who was only told of it.
- What they say must be true as well. Don't invent a past, clothes or events: the game doesn't know them.
- Short, plain and tense. Only letters, digits and `. , ? ! ' " -`.
