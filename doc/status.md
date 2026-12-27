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

## Next, in order

**sim-coder**
1. 6c second pass: fewer loners early, lives of their own, useful groups, more theft. Read five random lives before going on.
2. Resting fix: tiredness doesn't build up, the event says what happened and why.
3. Outdoor food: about 10 clicks per food, with honest visible signs.
4. E1, first encounters. Then 6d, the full story.

**ui-coder** (last commit `e2898c2`, nothing uncommitted)
1. R3, replay playback in the game.
2. Drawing the food signs, once sim-coder has them. Then E2, encounter screen, and 10c, story reader.

Requests from ui-coder to sim-coder: the noticed person's position and visible activity in the `contact` event;
`previewEat` and `previewSleep`; crash stack in `npm run replay --at crash-N`.

**Game Designer**
- Ask the user how the new version played, and look at their recordings in `replays/`.
- Open: should sleep restore some health? Are sightings, only from 1 tile away, frequent enough now that they show?
- Proposed to the user, not yet answered: do "someone is coming" (hiding in houses) straight after encounters.
