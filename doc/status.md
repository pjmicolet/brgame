# Status

Where work stopped, so a new session can pick it up. The Game Designer updates this at every pause.

**Paused:** 27 December 2026, late evening. Branch `milestone-1`, local only, nothing pushed.

## Playable now

`play/` holds the stable build of `b50e26c`. Start it with
`python3 -m http.server 4188 --bind 127.0.0.1 -d play` and open `http://127.0.0.1:4188`.
It does not record runs yet and shows no sightings of other people.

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

**ui-coder**
1. `npm run play` with automatic saving, `play:update`, crash capture.
2. Resting messages, and a box for every sighting.
3. R3, replay playback in the game. Then E2, encounter screen, and 10c, story reader.

**Game Designer**
- When ui-coder's items 1 and 2 are done and checked: ask the user to stop their server, run `play:update`, tell them to use `npm run play`.
- Proposed to the user, not yet answered: do "someone is coming" (hiding in houses) straight after encounters.
