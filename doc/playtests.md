# What the user said after playing

History, newest first. Not a list of tasks: open work and questions are GitHub issues, and what is said here about "next" or "being fixed" was
true on that day. Read it only when a task needs the background. Add a section after each game the user talks about.

## First win, and a look back at nine games (31 December, last three on `827e550`)

**What the user said**
- Won for the first time, "just by taking the collar off and everyone else died". Has not tried the boat or fighting everyone off.
- The game has a decent core, and milestone 1 is looking good. Fun things happen by themselves: a woman of about 60 beat them to death with
  her bare hands after they had emptied their pistol.
- "People still stay alive way too long."
- It is hard to tell where things are in the hospital, the place they repeat most. Papers on operating tables or in boxes make no sense, and make
  it harder to see why something was missed.
- F should take no time: it costs an hour for only looking. They stopped using it because of that.

**From the recordings**
- The win (seed 137691293): found all four parts of the code by day 6, noted each on the map, and opened the collar at the first try. So the
  trail as far as the collar works for someone who plays normally. They never hit anyone, and were starving for most of the last two days.
- It was lonely: 14 meetings on day 1, 3 on day 2, 2 on day 3, and none from day 3, 05:28, to the end. 37 were alive when day 3 closed, 17 when day 6 did.
- 14 were alive two minutes before the end. The win only says "You are the last one left alive", without a word about the collars going off.
- Alive at the end of day 6 in the four games that got there: 28, 17, 13 and 17.
- A man looking for his girlfriend agreed to come along and left at the next step (action 1388). He had left another group for the same reason
  an hour before.
  The user finds this funny and a bit odd, and wants to keep it: it adds flavour.
- Of 136 searches in the win, 53 were of things already opened and gave nothing, and 11 gave a text already read. Each takes about 10 minutes.
- Going back to things they had searched themselves, by place: in the win the hospital had 28 of 62 searches, the lighthouse 7 of 21, all others 2 of 53.
  In seed 1894124251 the hospital had 14 of 42. Another 26 and 27 searches there were of things that others had opened first, and 7 and 4 of those still held a text.
- Looks around (F): 13, 9, 17 and 18 in the four longer games before the evening, then 3, 1 and 3 in the last three, two of which were the longest of all.
- Two deaths came after hitting 2 of 7 times with an axe (seeds 477514727 and 1150004961). Too few blows to call it a fault.

**From the tester**, 20 scripted runs on the same code (seeds 3100 to 3119), no crash
- Meetings per run still going, days 1 to 7: 1.9, 1.8, 1.3, 1.2, 0.9, 0.6, 0.3. Only 3 runs reached day 7, so the last figures are rough.
- None of the 3 companions who joined left at once.

## On guns, killers and the hospital, after a few games (30 December)

- Killers are a good addition. Never found a gun lying about. Calling the bluff is a good concept that will work well in the long run.
- The hospital's size is fine, but outside the pharmacy there is often nothing to find. Wants logs and diaries about what goes on, hints to
  the other places, and a collar code with a part in each. Now in the design: "The story of the island" and "Escape".

## From the user's seventh game (29 December, `43cdd78`, seed 1936301839, two runs)

- Always starving in the end: 56 of 120 hours in the first run (1 food found in 5 days), the last 43 hours in the second.
  Done in `0e87657`: an item of food lasts 14 hours, not 10. The amount of food is unchanged.
- Over 160 runs hunger deaths fell from 8.2 to 4.2 per run, and 16.3 instead of 13.6 live as day 7 ends (target 10).
  Ask whether food feels right first, then bring the number alive down some other way than hunger.
- Wanted tombstones where people died. Done in `0e87657`, scenario `graves`, "Graves" in the design. The user has not seen them yet.
  Ask: should graves hold what the dead carried, and should people react to the grave of someone they knew?
- `ui-coder` on Sonnet did the tombstones in one round, without fixes: about 156k tokens, 6 minutes.

## From the user's sixth game (29 December, `1cd65be`, seed 2976653153)

- Explored the hospital. Doors in a picture are confusing: make it a dungeon crawler to walk through, with recognisable walls.
- Special buildings must not be obvious on the map at once. Finding a radar reveals them. They need a look of their own.
- Plan and everything known about it: `doc/dungeon.md`. C1 is approved.

## From the user's fifth game (28 December, `239fc70`, seed 3221424486)

- Good: the conversation, and being turned down because the other already had too many people with them.
- Died on day 3 by walking into a danger zone. The game asked first, but Enter meant "do it anyway" and only Esc turned back:
  the user saw no way to stop. Fixed: "Turn back" is selected first.
- Two of the three people met walked off without a word (`refused-talk`). Fixed: they say why, in their own manner.
- Aimless: 271 of 348 actions were steps, and three people were met in two and a half days.
- Wants next: interesting places to explore, dungeon-like, with clues and tools for escaping, which guide a playthrough.
  Design the story and what is found there with the user before any rooms.

## From the user's fourth game and design notes (28 December, `c3f59c4`, seed 2420891070)

Said by the user. Still being discussed unless `doc/design.md` or `CLAUDE.md` says otherwise:

- **Look**: borders change between the map and interiors. Make it consistent, and have an agent watch over it.
- **Rooms** look messy. Put rules on the objects themselves, such as no two shelves side by side.
- **People**: rework them in the direction of Persona 1 and 2 (`doc/references/characters*`).
- **Hurt people** should look hurt: palette swap, blood, torn clothes. Combat is otherwise fine.
- **Ways of working**: show the user a rough version before perfecting it, define roles and feedback better, decide when
  cheaper models will do, and build debug rooms (meeting a person, being in a room, and so on).
- **To do later: names.** They read oddly. Decide how names are chosen.

The bare-handed fight in that run was the user trying things out, not a fault.

## From the user's first game with fights (28 December, `02cc31d`, seed 2605121357)

- Met three people. Attacked one, who fled after 7 rounds and left the player on 32 health. Slept 12 hours later, was
  attacked asleep, died on day 3. Chose Attack every time "because it was fun".
- Sleep healed nothing, so one bad fight nearly decided a run. Fixed: V1.
- Being attacked in their sleep felt fine: keep surprise attacks as they are.
- Wants to be able to chase someone who flees: issue #43.
- The user is making a short transition clip into battle, then battle music.
- `npm run play:update` looks stuck during the tests. It should say they are running and take about a minute.

## From the user's second game (28 December, `e2898c2`, seed 730492240, recorded in `replays/`)

- Alive until the collars detonated after day 7. No crash.
- Houses were ransacked fast: 17 of 24 buildings searched by dawn of day 2 (about 13 on average over 8 other seeds),
  and 8 of the 10 the player entered. Agreed: task 6e. More buildings is parked in issue #42.
- After leaving the base, 30 people passed close and the player noticed 2, though often asleep or very tired.
  The Game Designer thinks that is too few: look at it with E1. The user expected sightings to lead somewhere.

## From the user's first full game

- No crash on the stable build. Earlier crashes were on the dev server while agents were editing; the cause is likely, not proven.
- Saw nobody: sightings had no screen. Resting gave no clear result. Both are being fixed.
- Starved after a few days. The hunger pressure felt right ("it pushed me to just enter every house"), so keep it.
  Foraging outdoors takes about 40 clicks per food against 11 in buildings: fix the clicking, not the pressure.

## Figures and notes as of 29 December 2026

**Figures to keep in mind**
- Revenge, per run: 7 take it up, 2.5 set out, 42% of those find the person. A player who stays put is found within 2 days by 17 of 40
  hunters from far away and 31 of 40 from nearby. If the user finds it too rare: help more of them recover and set out, not know more.
- At 40 health about 8 in 10 die before they get out of a fight. By day 5, 93% of attackers give chase (55% on day 1).
- About 14 live as day 7 ends, target 10. Balance only after revenge has been played.
- Word of who killed someone hardly spreads, so killing unseen is nearly safe. The user was asked whether rumours should travel.

**Other**
- Recordings from before H1 only play back up to `933b753`, and any rule change since breaks older ones.
- In ordinary buildings companions still mostly wait outside. The user was told, and has not asked to change it.
- Not seen in a browser: slipping away by a door, being woken from a healing sleep, a reunion with a hunter in a group fight or asleep,
  peace with a hunter.

## From the user's game of `companion-plans-it` (30 December, `e2ba960`, seed 2818842674)

- Gave a companion who planned to kill them food, talked again at once, and got the same dark answer: "it makes it feel like I should never
  give them food and just kill them". The food had ended the plan, but only on the companion's next turn, and nothing showed it.
- Wants one chance to change their mind, more desperate people towards the end, more lines so that they don't repeat themselves, and no
  warning whether it worked: "just keep the player paranoid".
