# People: talking, joining and local stories

**Done when:** the player can talk someone into joining, travel and fight beside them, and follow a personal goal that came
out of a conversation. Every part can be tried at once from a debug room.

Each task is handed over rough: it works and passes its tests, but isn't tuned. Agreed with the user on 28 December 2026.

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| P1 | sim | Debug scenarios: a named starting situation as a game option | - | Each scenario starts in the situation it names, for any seed; same scenario and seed give the same state; the option is kept in the replay, which plays back exactly; a normal game is unchanged |
| P2 | ui | Debug menu to pick a scenario, also by page address | P1, P3 | Every scenario opens in one or two steps; normal players don't come across the menu; runs are recorded as usual |
| P3 | ui | One frame for every screen, and a short style guide in `doc/style.md` | - | Map, place, encounter, fight, look and story screens share one frame and one set of panel colours; picture edges don't shift between map and place; nothing is cut off at 256x224 |
| P4 | ui | Use the user's own sprites (`art/people/`, 64x64, separate layers): import, recolour, injury layers, pallor. Show the first person at the four levels of injury | P3, first sprite | Drawn at their own pixel size, never scaled; the PNG can be replaced without code changes; people keep their looks all game |
| P5 | sim | Conversations: dialogue trees as data, one full tree with variations for frightened, friendly, hard and grieving people. Joining the player | P1 | As in "Conversations" in the design; every path ends; every outcome has a recorded reason; replays are exact |
| P5b | sim | Insisting after a refusal | P5 | Always a warning before it turns bad; what they do follows from character, with a recorded reason; asking after a fair wait or a real change costs nothing |
| P6 | sim | Personal goals from conversations. First kind: find someone for someone | P5 | A goal only comes from something true in the run; it can be fulfilled, fail or be dropped, and the person who gave it reacts |
| P7 | ui | Conversation screen, companions in the group table, open goals | P2, P5, P6 | Playable by mouse and keys; the player never sees numbers for feelings |
| P8 | sim | Companions on both sides take part in fights, choosing for themselves | P5 | Up to three a side; choices follow from character; a fight always ends |
| P9 | ui | Fights with several people | P8 | It is always clear who did what to whom |
| P10 | sim, ui | Furniture rules: how many, where it stands, what it stands beside, never hiding something else | P3 | Over many seeds no room breaks a rule |

Not in these tasks: lying, orders to companions, names, an art reviewer agent (after P3 and P4 give it something to check against).
