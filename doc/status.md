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

## From the user's first game with fights (28 December, `02cc31d`, seed 2605121357)

- Met three people. Attacked one, who fled after 7 rounds and left the player on 32 health. Slept 12 hours later, was
  attacked asleep, died on day 3. Chose Attack every time "because it was fun".
- Sleep heals nothing, so one bad fight nearly decides a run. The Game Designer proposed some healing; not yet answered.
- Wants to be able to chase someone who flees: in `doc/ideas.md`.
- The user is making a short transition clip into battle, then battle music.
- `npm run play:update` looks stuck during the tests. It should say they are running and take about a minute.

## Next, in order

The user chose to get a playable version first and tighten it after playing.

1. Done: E1 `eb2b9fa`, F1 `8422a32`, E2 `061f2ed`, F2 `02cc31d`.
2. Refresh `play/` to `02cc31d` once the user has stopped their game, then the user tests by hand.
3. Ask about: surprise attacks (113 of 122 attacks on a scripted player), which may feel unfair; quiet last days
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
- Ask the user how the new version played, and look at their recordings in `replays/`.
- Open: should sleep restore some health? Are sightings, only from 1 tile away, frequent enough now that they show?
- Proposed to the user, not yet answered: do "someone is coming" (hiding in houses) straight after encounters.
