# The hospital: the first large place

**Done when:** the player can see the hospital from afar, explore it room by room with a floor plan, take a risk for good loot,
run into people, and find the first part of the trail, which leads on to the mine.

**Changed on 29 December 2026, after the user played H1:** picking doors in a picture is hard to find your way in (34 trips
through doors, 24 empty searches). The hospital becomes a place to walk through, like a dungeon crawler. It is no longer marked on
the map from the start, and gets a look of its own. C1 to C4 come before H2, and replace the floor plan and corridors of H6.

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| C1 | ui | A rough walkable hospital, without rules, on a page of its own, for the user to try. In the worktree `.claude/worktrees/crawler`, branch `crawler` | - | The user can walk through it and says whether it feels right |
| C2 | sim | The hospital as a grid: steps, sight lines, searching, meeting and chasing by position rather than by room | C1 approved | Everything H1 and H1b promised still holds; ordinary houses are unchanged |
| C3 | ui | The real screens on top of C2, with people seen in the corridors and a map that fills in | C2 | The player always knows where they are and how to get out |
| C4 | sim, then ui | Not on the map until found, the radar, and a look of its own in the landscape | - | Recognised by sight; nobody knows of it who hasn't seen it, been told or used a radar |

Agreed with the user on 28 December 2026. See "The trail and the large places" in the design. Rough first, as always.
Disarming collars, the guards who come after it, and the other places are not part of this.

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| H1 (done) | sim | A large place: one hospital per island, two floors, rooms joined by corridors, a floor plan of what was seen, fixed layouts with small differences. Debug scenarios for the entrance and each room | - | On every seed it exists, can be reached, and stays open through day 3; every room can be reached; normal buildings are unchanged |
| H1b (done) | sim, then ui | Running away inside the hospital: from room to room towards a way out, and whether the other comes after you. Same rules for everyone. Companions stay in the same room as their leader | H1 | Nobody who flees lands outside at once; whether someone gives chase follows from who they are and has a recorded reason; a chase always ends |
| H2 | sim | Medicine, and loot as a gamble: untouched, partly emptied or stripped, with honest signs | H1 | Signs always match what is there; medicine helps, but never makes someone careless of wounds |
| H3 | sim | Obstacles: locked and dark rooms, each with several ways through, and noise that others hear | H1 | No seed locks the trail away for good; every way costs something different |
| H4 | sim | People come here: the hurt, the hungry, those after the truth or a way out. Hearing somebody in another room, meeting in the same one | H1, H3 | Clearly more people are met here than in other buildings; those who come have a recorded reason |
| H5 | sim | The trail: clues as data, and leads in the list of goals. A first lead on day 1 that points to the hospital | H1 | Every clue is true for that run; no text says that escape is possible; each fact can be had in more than one way |
| H6 | ui | Seen from afar, corridors, floor plan, dark and locked rooms, noises | H1, H3 | The player always knows where they are and how to get out |
| H7 | ui | Art of the eight rooms, clues to look at closely, leads in the list | H5, H6 | Nothing hides anything else; clues can be read at 256x224 |
