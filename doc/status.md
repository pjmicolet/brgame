# Status

Where work stopped, so a new session can pick it up. The Game Designer updates this at every pause.

**Paused:** 27 December 2026, late evening. Branch `milestone-1`, local only, nothing pushed.

## Playable now

`play/` holds the stable build of `e2898c2`. Start it with `npm run play` and open `http://127.0.0.1:4188/` exactly
(`localhost` has separate storage). Runs are saved to `replays/` automatically; P flags a moment, F2 also works while typing.
New since the user last played: recording, crash capture, mouse everywhere, clear resting, a box for each sighting.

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

## Next, in order

**sim-coder** (last commit `0bf2761`, WIP, nothing uncommitted; tests and typecheck reported passing)
1. Finish the 6c second pass: final figures over 500 runs, speed compared with the old code, then five random lives and a
   one-line cast list for the Game Designer to read. So far: alone by day 47, 48, 54, 65, 76, 83, 89% (target met); theft
   2.3 per run, since lowered; people in groups still starve slightly more (36% against 32%, target not met).
2. Outdoor food: about 10 clicks per food, with honest visible signs. Not started.
3. Requests from ui-coder, below. Then E1, first encounters, once the lives are good. Then 6d, the full story.

Done: resting fix (`70681ef`). Replays recorded before it diverge on newer code, including those from the current `play/`
build; replay them on the commit they name.
Measuring scripts are kept in `.scratch/` (not in git); their paths may need adjusting.

**ui-coder** (last commit `e2898c2`, nothing uncommitted)
1. R3, replay playback in the game.
2. Drawing the food signs, once sim-coder has them. Then E2, encounter screen, and 10c, story reader.

Requests from ui-coder to sim-coder: the noticed person's position and visible activity in the `contact` event;
`previewEat` and `previewSleep`; crash stack in `npm run replay --at crash-N`.

**Game Designer**
- Ask the user how the new version played, and look at their recordings in `replays/`.
- Open: should sleep restore some health? Are sightings, only from 1 tile away, frequent enough now that they show?
- Proposed to the user, not yet answered: do "someone is coming" (hiding in houses) straight after encounters.
