# The hospital: the first large place

**Done when:** the player can see the hospital from afar, explore it room by room with a floor plan, take a risk for good loot,
run into people, and find the first part of the trail, which leads on to the mine.

**Changed on 29 December 2026, after the user played H1:** the hospital becomes a place to walk through, like a dungeon crawler. See
`dungeon.md`, which comes before H2 and replaces the floor plan and corridors of H6.

Agreed with the user on 28 December 2026. See "The trail and the large places" in the design. Rough first, as always.
Disarming collars, the guards who come after it, and the other places are not part of this.

H1, H1b, H2 and H4a are built. The other tasks are in the milestone "The hospital" on GitHub.

## H2: medicine and the gamble

Numbers and the three states are in the design, "The hospital". Built on `crawler`, on top of C2.
- The state is drawn from the seed: full, partly emptied, stripped, a third each. Stripped means no medicine at all in the hospital.
- **Signs** can be seen before searching, from the entrance hall or the waiting room on: such as wrappers and open cupboards. They always
  match the state, and what is left. Searched things look searched. The sim gives them as data, the UI writes or draws them.
- The signs show how much there was when the player came in, counting what others took before, but not the player's own finds.
  They don't change during a visit, or they would tell the player when nothing is left.
- Using medicine is an action like eating: same for everyone, takes time, heals when it ends, is interrupted like resting, and is only
  used up when it ends. Not possible at full health. It works for someone starving, but doesn't stop hunger.
- NPCs use what they carry when hurt and safe enough. Medicine is carried, dropped, shared as spoils and looted as other items are.
- It never makes anyone careless of wounds: decisions to fight don't count medicine as health.

## H4a: people come here

Part of H4, straight after H2.
- NPCs who are hurt, know of the hospital and dare to go there come for medicine. A few come to lie in wait, or to look around.
- Each has a recorded reason, and leaves once they have what they came for or found it stripped. What they saw there they remember.
- They only know what they have seen or been told: nobody knows the state beforehand.
- **Done**, aim met (about 54% of runs, 1 to 1.7 visitors per run). First aim (tune): somebody inside for part of days 1 to 3 in at least half of the runs, without more deaths by closing zones.
