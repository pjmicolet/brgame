# Game Design

Source vision: `doc/init.md`. This file is the working spec. Where they differ, this file wins.
Numbers marked (tune) are starting values, to be adjusted from simulation results.

## Pillars

1. **Dread**: meeting someone is rare and frightening.
2. **Trust with an expiry date**: allies keep you alive, but officially only one person lives.
3. **The island doesn't revolve around you**: NPCs follow the same rules, on-screen or off.

## Run structure

- 50 contestants: the player and 49 NPCs. 7 days, 1-2 hours of play, permadeath.
- Everyone wears an explosive collar.
- At the end of day 7, if more than one collared contestant is alive, all collars detonate.

### Endings

| Ending | Condition |
|---|---|
| Death | Killed, caught in a kill zone, or time runs out |
| Sole survivor | Last contestant alive |
| Escape (hidden) | Collar disarmed and away by boat, alone or with allies |

The game never states that escape is possible. It is only hinted at in the world.

## Map

- Global view: 8x8 quadrants, an island surrounded by sea.
- Local view: 16x16 tiles per quadrant.
- POV view: scan the surroundings from the current tile.
- Fully reproducible from a seed. Terrain, abandoned lots, weapon caches, food and escape items are placed at generation.

## Clock

- 24 hours per day, one clock shared by everyone. Day and night are both playable.
- Walking covers 8 tiles per hour (tune). Searching, scanning and resting cost whole hours.
- Injury makes actions slower, up to double the time at very low health. This is how health limits actions per day.
- Sleep is needed. Sleeping contestants can be found and surprised.

## Kill zones

- Whole quadrants, redrawn every dawn. Announced one full day ahead. None on day 1.
- Being inside an active zone with a live collar is fatal.
- Count grows daily: 0, 4, 8, 14, 20, 28, 36 of 64 (tune). Safe land must always remain reachable.
- Each dawn announcement also reads out the names of the dead.

## Combat (milestone 2)

- Turn-based, first-person Dragon Quest framing: the enemy is visible, the player is not.
- Attack, item, flee, talk. Encounters can interrupt navigation or a longer action such as searching.
- **Incapacitate**: take one item. They wake later and remember you.
- **Kill**: take everything, lose sanity.

## Persuasion (milestone 3)

- Persona-style conversation to recruit someone or talk them down. Details to be designed.
- Allies have their own trust and fear. Strain rises as the number of survivors falls.

## Escape (milestone 4)

Two halves, each solvable by exploring, by skill, or by recruiting the right person.

- **Collar**: find the schematic, a toolkit, and one component per collar. A failed attempt gives a warning; a second failure detonates it.
- **Disarmed collar**: kill zones no longer affect you, and the system records you as dead. Your name is read out at dawn, and people who knew you react.
- **Boat**: hidden on the coast. Needs fuel, a battery and a repair.
- Leaving with a live collar is fatal. The boat has 3 seats (tune), so a larger group must choose.
- Generation must guarantee that every seed is escapable, with key items spread out and never all locked behind early kill zones.

## Characters

- Stats are assigned at the start: Conversation, Fighting, Survival. No experience from combat.
- Age trades health against skill: younger is healthier, older is more skilled.
- Power during a run comes from items, knowledge and allies.

## Presentation

2D, 16-bit pixel style, between Dragon Quest and Final Fantasy. Placeholder art until artists are discussed.

## Open questions

- What does sanity do at low levels?
- Can an ally betray the player while they sleep?
- Tone and age range of the contestants.
