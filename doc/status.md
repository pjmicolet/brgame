# Status

Where work stopped, so a new session can pick it up. The Game Designer updates this at every pause.

**Last updated:** 29 December 2026. Branch `milestone-1`, local only, nothing pushed. The user agreed to a local
commit for each finished task.

**Under way:** H1 is done. So is the peace offer: nothing is selected until the player picks. H1b, running and being chased in the hospital, is done too: `?scenario=hospital-attacked`, `hospital-chased`,
`hospital-pursuit`, `hospital-companion`. V1, healing sleep, is done.
V2, taking up revenge and hunting, is done: `?scenario=hunted-far`, `hunted-near`, `hunted-met`. V3, the words, is done: `hunter-talks`, `hunter-asks`,
`warned-stranger`, `warned-companion`. V3b (warnings hardly ever reach the player: 2 of 160 runs) is with `sim-coder`, V4 (screens) with `ui-coder`.
Of 60 runs: 7 take up revenge per run, 2.5 set out, 42% of those find the person. A player who stays put is found within 2 days by 17 of 40
hunters from far away and 31 of 40 from nearby. If the user finds it too rare: help more of them recover and set out, not more knowledge.
To look at later: word of who killed someone hardly spreads. The user was told to update `play/` to `1cd65be`. The fixes from the fifth game are committed, but not in `play/` yet.
**Start here:** `doc/milestones/revenge.md`, then H2 in `doc/milestones/hospital.md`.
To watch in the chase: at 40 health about 8 in 10 die before they get out of a fight, and by day 5 93% of attackers give chase (55% on day 1).
Not seen in a browser yet: slipping away by a door, being woken from a healing sleep.
Healing sleep hardly changes how many live: about 14 as day 7 ends, target 10. Balance only after revenge.
Recordings from before H1 only play back up to `933b753`. Agreed: in the hospital, companions stay in the
same room as their leader. Part of H1b. In ordinary buildings they still mostly wait outside.

Agreed: revenge, right after H1b and before H2. Tasks in `doc/milestones/revenge.md`, rules in the design.

## From the user's sixth game (29 December, `1cd65be`, seed 2976653153)

- Explored the hospital. Doors in a picture are confusing: make it a dungeon crawler to walk through, with recognisable walls.
- Special buildings must not be obvious on the map at once. Finding a radar reveals them. They need a look of their own.
- Tasks C1 to C4 in `doc/milestones/hospital.md`. C1, a rough one to try, is under way in `.claude/worktrees/crawler`.

## Playable now

`play/` holds `1cd65be`: conversations, companions, goals, group fights, debug rooms (`?debug`). To refresh it, the user stops
`npm run play`, then runs `npm run play:update -- <commit> && npm run play`, at `http://127.0.0.1:4188/`. Only the user stops
their game. Runs are saved to `replays/`; P flags a moment, V mutes. Rule changes stop unfinished runs from resuming: say so.

## From the user's first full game

- No crash on the stable build. Earlier crashes were on the dev server while agents were editing; the cause is likely, not proven.
- Saw nobody: sightings had no screen. Resting gave no clear result. Both are being fixed.
- Starved after a few days. The hunger pressure felt right ("it pushed me to just enter every house"), so keep it.
  Foraging outdoors takes about 40 clicks per food against 11 in buildings: fix the clicking, not the pressure.

## From the user's second game (28 December, `e2898c2`, seed 730492240, recorded in `replays/`)

- Alive until the collars detonated after day 7. No crash.
- Houses were ransacked fast: 17 of 24 buildings searched by dawn of day 2 (about 13 on average over 8 other seeds),
  and 8 of the 10 the player entered. Agreed: task 6e. More buildings is parked in `doc/ideas.md`.
- After leaving the base, 30 people passed close and the player noticed 2, though often asleep or very tired.
  The Game Designer thinks that is too few: look at it with E1. The user expected sightings to lead somewhere.

## From the user's first game with fights (28 December, `02cc31d`, seed 2605121357)

- Met three people. Attacked one, who fled after 7 rounds and left the player on 32 health. Slept 12 hours later, was
  attacked asleep, died on day 3. Chose Attack every time "because it was fun".
- Sleep healed nothing, so one bad fight nearly decided a run. Fixed: V1.
- Being attacked in their sleep felt fine: keep surprise attacks as they are.
- Wants to be able to chase someone who flees: in `doc/ideas.md`.
- The user is making a short transition clip into battle, then battle music.
- `npm run play:update` looks stuck during the tests. It should say they are running and take about a minute.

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

## From the user's fifth game (28 December, `239fc70`, seed 3221424486)

- Good: the conversation, and being turned down because the other already had too many people with them.
- Died on day 3 by walking into a danger zone. The game asked first, but Enter meant "do it anyway" and only Esc turned back:
  the user saw no way to stop. Fixed: "Turn back" is selected first.
- Two of the three people met walked off without a word (`refused-talk`). Fixed: they say why, in their own manner.
- Aimless: 271 of 348 actions were steps, and three people were met in two and a half days.
- Wants next: interesting places to explore, dungeon-like, with clues and tools for escaping, which guide a playthrough.
  Design the story and what is found there with the user before any rooms.

## Next, in order

The user chose to get a playable version first and tighten it after playing.

1. Done: E1 `eb2b9fa`, F1 `8422a32`, E2 `061f2ed`, F2 `02cc31d`.
2. **Now:** the tasks in `doc/milestones/people.md`. Done: P1, P2 (`?debug`), P3, P5, P5b, P6, P7. P8 (companions in fights,
   rules only) is done too. P9, its screen, is done too. P10 waits for the user to say which rooms look messiest. P4 waits for the first sprite: the user is learning Pixelorama and draws the
   people at 64x64 (`art/people/`).
   **Next: the hospital**, tasks in `doc/milestones/hospital.md`. H1 is built: `?scenario=hospital-outside`. It is still empty, and looks like an ordinary house from outside until H6.
   Run full test suites one at a time: two at once make tests time out. Recordings from before P5 (`80916d3`) and P6
   (`eeef839`) only play back on the commit they were made with.
3. Music, once the user has exported `music/battle_start.wav` (a 1-2 s transition) and `music/battle_music.wav`: get the
   BPM, bars and loop start from them. Fit the flash and wipe to the clip, start the battle music right after it without
   waiting for Enter, and pause all music when the tab is in the background. Add tracks through `scripts/tracks.ts`.
   To judge by ear: the loop, the volumes and the 0.7 s fades.
4. Ask about: quiet last days
   (killings peak on day 5; 14 alive as day 7 ends, target 10); how often people are noticed (1.25 a day).

Small sim requests from ui-coder: keep the killer's looks when the player dies (`viewOfKiller` in `src/ui/encounterText.ts`
works around it); say in `struck` whether a gun was fired or used as a club; someone can refuse a truce and offer one in the
same turn. Not yet seen in a browser: an encounter inside a house, an interrupted rest, a fight with a gun.

Waiting until after that: outdoor food (about 10 clicks per food), 6e, 6d, R3, 10c, balancing.

6c is done (`d5cdaee`): figures and the five lives are in `.scratch/`. Groups starve 1.4 points more than the same people
alone, which is accepted for now. Before 6d, fix three record faults: plans to leave keep outdated reasons, a second spell
of starving within 36 hours isn't recorded, and the same decision can be entered twice within minutes.

Older requests from ui-coder to sim-coder: `previewEat` and `previewSleep`; crash stack in `npm run replay --at crash-N`.

**Game Designer**
- Joining by talking is agreed: see "Conversations" and "Local stories" in the design.
