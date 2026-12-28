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
  (`WINDOW`). On the map it reaches down to the group table (`mapLayout`): 172 px tall for one person, 10 less for each other.
- **One opening for everything** (`PAGE`): the dawn announcement, the crash screen, the debug menu and the global map, which is a green
  monitor inside the frame.
- **Fight**: the edge of the picture is red (`accent`). Nothing else about the frame changes.

## Same spot on every screen

- **Time and place**: a strip 13 px high along the top of the picture, by `drawStrip` in `strip.ts`. The opening and the
  resume screen have none. The announcement shows only the time. A danger zone warning is at the right end, or just under
  the strip if something else is there.
- **Condition**: `drawGroup` in `groupTable.ts`, one row each, for up to three people. The last row is always right above
  the keys. In a fight, condition and weapon replace hunger and tiredness. The global map and story screens have no table.
- **What happened**: `drawLines`, up to 3 lines at the top of the panel. The map shows up to 2 lines on glass at the
  bottom of the picture, for a few seconds.
- **Keys**: the bottom line, at `HINT_Y`, by `drawHints`. The global map lists them under its legend instead.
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
| `UI.blue` | Table headings, tiredness, night |
| `UI.amber` | News, times and costs, the choice arrow, warnings; hunger and middling health |
| `UI.red` | Harm, danger and critical values |
| `UI.green` | Good health, progress |
| `UI.empty` | The empty part of a bar, and the music sign when off |
| `UI.black` | Text on amber or white, and behind the global map |

The greens and zone reds of the global map are in `islandMap.ts` and are used only there.

## Spacing

- Text starts 4 px inside the picture's edges (`LEFT`, `RIGHT`) and is wrapped to `TEXT_WIDTH`, 232 px.
- Lines are 11 px apart (`LINE`), table rows 10 (`ROW`), lines of the announcement 13.
