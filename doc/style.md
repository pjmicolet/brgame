# Style of the screens

What the code does now, to check that screens stay consistent. Colours and text spacing are in `src/ui/style.ts`,
positions in `src/ui/screen.ts`. No screen has a border or a panel colour of its own.

## Frame

A steel edge, lit from the top left, around openings for a picture or a navy panel. The screen is 256x224.

| What | Where | Function |
|---|---|---|
| Whole screen | 8 px of steel at the sides, 6 at the top and bottom, 5 between a picture and its panel | `drawFrame` in `frame.ts` |
| Menu, question or notice over a screen | Any size, with a 4 px edge | `drawBox`, or `drawDialog` for centred lines |
| Text over a picture | No edge, see-through | `drawGlass` |

- **Picture**: always from x 8 to 248, starting at y 6. In places, looks, encounters, fights and the story it is 240x120
  (`WINDOW`). On the map it reaches down to the group table (`mapLayout`): 172 px tall when
  alone, 20 less with one companion and 30 with two.
- **One opening for everything** (`PAGE`): the dawn announcement, the crash screen, the debug menu and the global map, which is a green
  monitor inside the frame.
- **Conversation** (`talkLayout.ts`): the person stands in the left 100 px of the picture, which stay free of text so that
  a large portrait fits there later. Their words are on glass beside them, with the hint in grey under them. The panel has
  what the player said and what came of it, then the lines to choose from, then the short choices side by side.
- **Fight**: the edge of the picture is red (`accent`). Nothing else about the frame changes.
- **Fight against two or three** (`crowdLayout.ts`): opponents side by side, 80 px each, with room for a drawing of 64x64 and
  under it their name, condition and weapon on glass. What else they are up to is on a small label over their head. The one
  the player aims at has an amber bar and corners. The choices are in the panel, in three columns (opponents, companions, ending
  it), where the news was. Without names, opponents are "man A" and "woman B" from left to right, and companions go by their number in the table.

## Same spot on every screen

- **Time and place**: a strip 13 px high along the top of the picture, by `drawStrip` in `strip.ts`. The opening and the
  resume screen have none. The announcement shows only the time. A danger zone warning is at the right end, or just under
  the strip if something else is there.
- **Condition**: `drawGroup` in `groupTable.ts`, one row each, for up to three people. The last row is always right above
  the keys. In a fight, condition and weapon replace hunger and tiredness. The global map, story screens and conversations
  have no table. Companions are described in words: how hurt they look, what they are doing and how far away they are, under
  headings of their own. In a fight everyone shares the headings, and the dead and those who ran stay in the table until it is over.
- **What happened**: `drawLines`, up to 3 lines at the top of the panel, or 2 with two companions outside of a fight. In a
  fight of several people each deed has its own line. Esc skips to the next page with a death, an offer, someone running or refusing. The map shows up to 2 lines on glass at the
  bottom of the picture, for a few seconds.
- **Question before something deadly or useless** (`question.ts`): a box in the middle with two answers. Not doing it comes
  first and is selected. Enter does what is selected, Esc never goes through with it. For half a second after it opens,
  only Esc works, and a held key never counts. Pointing with the mouse selects nothing, a click answers.
- **Sleep** (`sleepText.ts`): the box for the hours says what the sleep could do for their health: in grey, in amber if
  hunger sets in meanwhile or they are too hungry to heal at all, in red if they would starve to death before they wake.
  The last two ask a question of their own, in the same colours, and only the red one speaks of death. Nothing is promised, as anyone may turn up. Afterwards what hunger cost is told along with what sleep gave.
- **Doors of a room** in a house (`doors.ts`): the same name in what is told and in the picture. Before the player has
  been through one, it goes by its place among all doors of the room, from left to right: "Door" if it is the only one,
  then "Left", "Middle" and "Right door", and from four on "First door", "Second door" and so on. After that it goes by
  its room ("Ward"). The one they came in by is "Back to the ward", with a turning arrow in amber on the door itself.
  The way outside is always "Way out".
- **Walking through a large place** (`walkScreen.ts`, `crawl/`): first person, step by step. Arrows or WASD walk and turn,
  Q and E step aside, Enter searches what is faced, Tab hides the plan. The strip has the room and the compass direction,
  the bottom left of the picture what is ahead, and the plan of what has been seen is in the top right. A held key never
  takes the player out of the building, and stops at any question or screen. Whoever turns up is first seen in the corridor.
  Walls, doors and furniture are all loaded through `crawl/art.ts`.
- **On the run through a large place**: "Running" is on amber in the bottom right of the picture until the player stops for
  something. The panel says which room it is, whether they hear footsteps (all in amber if so), and that stopping costs
  time. The screen never shows whether someone is following unheard: `state.flights` must not be read.
- **Someone runs from the player**: the edge stays red, but the picture is the corridor, with them seen from behind.
  How they look is at the end of the strip. Nothing is selected at first, as catching them starts a fight. After that,
  Enter goes on.
- **Peace is offered**: nothing is selected and all choices are white, until the player picks one. The keys blink in amber
  and say to choose. Against a single opponent the strip says "Peace is offered". Enter and pointing with the mouse do nothing
  yet. For half a second after it opens no key or click counts, and a held key never does.
- **Someone who is after the player** (`describeReunion`): what they say was done to them comes first, on a page of its own,
  laid out like a conversation. Under it is who it is, and whether the player was warned of them ("This is", or "This may
  be" if it is not certain). For as long as they stand there the edge of the picture is amber, or red as ever in a fight, and
  "After you" is in amber among their looks, or over their head in a fight against several. Nothing is selected until the player
  picks something, and the page with their words waits half a second, as with an offer of peace.
- **Someone calls out a warning** as they meet the player: their words on a page of their own in the same way, without the amber edge.
- **Asked about someone else**: an amber line under the question says whom it could be of those the player knows, never as
  if it were certain. If the player could tell where they are, an amber line under the question says what that
  would do, and nothing is selected.
- **Someone was asking about the player**: "Asked for you" in amber among the looks of whoever fits, with a question mark if
  it is not certain. Nothing may show that someone is after the player unless they were told or it was said to their face.
- **News about a companion**: a box in the middle that has to be closed. In an encounter, a page of its own.
- **News about a goal**: the same box. In a conversation or encounter, an amber line among the rest.
- **Goals** (`goalScreen.ts`): one tall panel. The list on top, open ones first, with the status in amber (open), green
  (done), red (failed) or grey (given up). Below it how it ended, what you were told in white and what you found out in
  blue, the latest first. Giving one up asks first.
  Under the heading "Looking for you" (`hunters.ts`) are those who told the player to their face what they did, and then those
  the player was only warned of, with the time they were last seen or heard of in amber. Those it is over with come last, with
  "Over" in grey. Below: how it ended (green), what they said or who it is (amber), where they were last seen and each warning
  (white), and who gave it and what they had answered (blue).
- **How a conversation ended**, a warning included: their words in the picture, on a page to close before anything else.
  A warning says so in amber under them.
- **Last known**: on the global map, a green figure in the middle of the area where someone who is after the player was last
  seen or heard of, never closer than the area. The bottom line says who and when, wherever the cursor is in it, unless the place has notes of its own.
- **Keys**: the bottom line, at `HINT_Y`, by `drawHints`. On the map, J (goals) takes the place of H (help) while a goal is open or the player was warned of someone. The global map lists them under its legend instead.
- **Scenario name, seed and keys**: in 3x5 letters (`tinyText.ts`) on the bottom edge of the steel, only in a debug
  scenario. Nothing else goes there.

## Colours

| Name | For |
|---|---|
| `STEEL` | The edge: outline, light, face, shade |
| `PANEL.bands` | Panels, from lighter navy at the top to darker at the bottom |
| `PANEL.glass` | Text over a picture |
| `PANEL.label` | Names of things in a picture, the way out, the title at the end |
| `PANEL.alarm` | The edge of a fight, and the strip when the player is attacked |
| `UI.white` | Main text, and the current choice |
| `UI.grey` | Keys, other choices, and what is unclear or less important |
| `UI.blue` | Table headings, tiredness, night, who is speaking and what the player said |
| `UI.amber` | News, times and costs, the choice arrow, warnings; hunger and middling health |
| `UI.red` | Harm, danger and critical values |
| `UI.green` | Good health, progress |
| `UI.empty` | The empty part of a bar, and the music sign when off |
| `UI.black` | Text on amber or white, and behind the global map |

The greens and zone reds of the global map are in `islandMap.ts` and are used only there.

## Spacing

- Text starts 4 px inside the picture's edges (`LEFT`, `RIGHT`) and is wrapped to `TEXT_WIDTH`, 232 px.
- Lines are 11 px apart (`LINE`), table rows 10 (`ROW`), lines of the announcement 13.
