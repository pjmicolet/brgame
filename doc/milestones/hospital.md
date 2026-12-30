# The hospital: the first large place

**Done when:** the player can see the hospital from afar, explore it room by room with a floor plan, take a risk for good loot,
run into people, and find the first part of the trail, which leads on to the mine.

**Changed on 29 December 2026, after the user played H1:** the hospital becomes a place to walk through, like a dungeon crawler. See
`dungeon.md`, which comes before H2 and replaces the floor plan and corridors of H6.

Agreed with the user on 28 December 2026. See "The trail and the large places" in the design. Rough first, as always.
Disarming collars, the guards who come after it, and the other places are not part of this.

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| H1 (done) | sim | A large place: one hospital per island, two floors, rooms joined by corridors, a floor plan of what was seen, fixed layouts with small differences. Debug scenarios for the entrance and each room | - | On every seed it exists, can be reached, and stays open through day 3; every room can be reached; normal buildings are unchanged |
| H1b (done) | sim, then ui | Running away inside the hospital: from room to room towards a way out, and whether the other comes after you. Same rules for everyone. Companions stay in the same room as their leader | H1 | Nobody who flees lands outside at once; whether someone gives chase follows from who they are and has a recorded reason; a chase always ends |
| H2 (done) | sim | Medicine, and loot as a gamble: untouched, partly emptied or stripped, with honest signs | H1 | Signs always match what is there; medicine helps, but never makes someone careless of wounds |
| H3 | sim | Obstacles: locked and dark rooms, each with several ways through, and noise that others hear | H1 | No seed locks the trail away for good; every way costs something different |
| H4 | sim | People come here: the hurt, the hungry, those after the truth or a way out. Hearing somebody in another room, meeting in the same one | H1, H3 | Clearly more people are met here than in other buildings; those who come have a recorded reason |
| H5 | sim | The trail: clues as data, and leads in the list of goals. The trail starts inside the hospital: nothing points to it (decided by the user) | H1 | Every clue is true for that run; no text of the game says that escape is possible, though the last of the medical staff believes it; each fact can be had in more than one way |
| H5b | sim, words, ui | The last of the medical staff: who they are, where they are, what they know, and talking to them. See the design. Open points with the user first | H4, H5 | Pity and anger are both well founded; killing them doesn't lock the trail away |
| H6 | ui | Seen from afar, corridors, floor plan, dark and locked rooms, noises | H1, H3 | The player always knows where they are and how to get out |
| H7 | ui | Art of the eight rooms, clues to look at closely, leads in the list | H5, H6 | Nothing hides anything else; clues can be read at 256x224 |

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
