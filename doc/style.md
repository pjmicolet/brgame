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
  hunger sets in meanwhile, in red if they are too hungry to heal at all. Only that last case asks a question of its own,
  in red. Nothing is promised, as anyone may turn up. Afterwards what hunger cost is told along with what sleep gave.
- **Doors of a room** (`doors.ts`): the same name in lists, in what is told and in the picture. Before the player has
  been through one, it goes by its place among all doors of the room, from left to right: "Door" if it is the only one,
  then "Left", "Middle" and "Right door", and from four on "First door", "Second door" and so on. After that it goes by
  its room ("Ward"). The one they came in by is "Back to the ward", with a turning arrow in amber on the door itself.
  The way outside is always "Way out".
- **Running through a large place**: "Run", "Slip away" or "Leave" asks for a door. The room takes the place of the
  opponent, the doors are listed in the panel from left to right, and the selected one is outlined with its name over it.
  If the list is too long for the panel, it covers the table. Nothing is selected at first, but there is no wait. In the
  next room "Running" is on amber in the bottom left corner of the picture until the player stops for something. The
  panel always says which room it is, whether they hear footsteps (all in amber if so), and that stopping costs time.
  Nothing is pointed at yet, and Tab only goes through the doors. The screen never shows whether someone is following
  unheard: `state.flights` must not be read.
- **Someone runs from the player**: the edge stays red, but the picture is the room, with them in the door that they take.
  How they look is at the end of the strip. Nothing is selected at first, as catching them starts a fight. After that,
  Enter goes on.
- **Peace is offered**: nothing is selected and all choices are white, until the player picks one. The keys blink in amber
  and say to choose. Against a single opponent the strip says "Peace is offered". Enter and pointing with the mouse do nothing
  yet. For half a second after it opens no key or click counts, and a held key never does.
- **News about a companion**: a box in the middle that has to be closed. In an encounter, a page of its own.
- **News about a goal**: the same box. In a conversation or encounter, an amber line among the rest.
- **Goals** (`goalScreen.ts`): one tall panel. The list on top, open ones first, with the status in amber (open), green
  (done), red (failed) or grey (given up). Below it how it ended, what you were told in white and what you found out in
  blue, the latest first. Giving one up asks first.
- **How a conversation ended**, a warning included: their words in the picture, on a page to close before anything else.
  A warning says so in amber under them.
- **Keys**: the bottom line, at `HINT_Y`, by `drawHints`. On the map, J (goals) takes the place of H (help) while a goal is open. The global map lists them under its legend instead.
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
