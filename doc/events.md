# The event harness

`npm run event` starts the game right at an event, takes the player's actions, and says what happened. It takes a second, or about ten with the
screen. Use it before anything else to check an event: don't play towards it or search seeds for it.

```
npm run event -- --list                                             every scenario
npm run event -- ambushed                                           the situation, and what the player can do in it
npm run event -- ambushed --do "attack" --expect struck             act, and fail if no such event follows
npm run event -- ambushed --do "attack" --expect struck --seeds 10  the same in ten games, one line each
npm run event -- ambushed --do "attack" --screen "Enter shot:hit"   pictures, right after the attack and after Enter
npm run event -- with-companion --do "rest*3" --person Anton        who Anton is after that, and why
```

- **Actions** are types from `src/sim/types/actions.ts`, with their one detail after a colon: `move:north`, `say:ask-now`, `use-weapon:null` for
  bare hands. `open-collar:0=1234` tries that code on the collar of contestant 0, and `open-collar:0=code` the right one. `leave-by-boat:1,2` takes these two companions along, and
  `leave-by-boat` nobody. `rest*3` is three times. `inspect` alone searches
  the thing the player faces. Anything longer is JSON without spaces. The output ends with what the player has read, and what is possible next.
- **Events** for `--expect` are types from `src/sim/types/events.ts`. The setup itself is not among them, only what follows from the actions.
- **People:** `--person <name or id>` prints someone instead of the situation: base, traits before and after their modifiers, each modifier with
  its cause, goal and history. `--person all` prints everyone but the player, who has no mind. Only for a single seed.
- **Steps on the screen** are keys (`Enter`, `ArrowDown`, `m`, `1`), `click:x,y`, `move:x,y`, `wait:ms`, `shot:name` and
  `snap:name`. A shot waits until the picture is still; a snap is taken at once, for something that moves. `tap:ArrowUp` presses a key without the
  usual pause, so that a snap catches what it starts. Places are in pixels of
  the game (256 × 224). There is always a picture before the first step and after the last, in `.scratch/event/`. The browser is muted, and an
  error in the page makes the command fail.
- **Seeds:** in a few, the island has no room for the event, and they are skipped. If one seed is skipped, take the next.

## An event without a scenario

Write it in a file, such as `.scratch/ambush.ts`, and give the file instead of the name. It works on the screen too, and changes nothing in the
game. `tests/scripts/events/killer-ambush.ts` is a complete example, in ten lines.

- The default export is a `Scenario` (`src/sim/scenarios/scenario.ts`). Look for the closest one in `src/sim/scenarios/` and change it.
  - Someone facing the player: `encounter`, with what the other is like, carries and does. `src/sim/staging/meeting.ts` has every option.
  - Anything else: `set` changes the state directly, with the helpers in `src/sim/staging/`.
- `isRight` or `suits` that nobody meets makes every seed skipped: loosen it, or set up what it asks for.
- `export const actions = 'attack flee'` is used if there is no `--do`.
- `export function check({ start, state, steps })` can throw if something other than an event is wrong. `EventRun` in `scripts/event-run.ts`.

Once the event is part of the game, move it to `src/sim/scenarios/`, so that the user can try it under `?debug`. It then also needs a category in
`src/ui/scenarioCategories.ts` and a check in `tests/sim/scenario-checks.ts`.

## A scene: a few people on a patch of land

To see what certain people do and why, write them in a JSON file and give that file instead of a scenario. All options work, but for
`--contestants`. `tests/scripts/scenes/` has three: `field.json`, `one-pistol.json` with two people and one pistol between them, and `robbed.json` with someone to rob.
With `--do "demand-food"` she is left alone afterwards, with `--do "demand-food talk give-food give-food walk-away"` she is fed.

```
npm run event -- tests/scripts/scenes/field.json --hours 12 --person all         what happened, and everyone with their history
npm run event -- tests/scripts/scenes/field.json --hours 12 --seeds 5            one line each
npm run event -- tests/scripts/scenes/field.json --seed 2 --screen "shot:field"  a picture
```

```json
{ "land": [",,,,", ",TT,", ",,,,"], "stage": "start", "hour": 10,
  "player": { "at": [0, 2], "items": ["bread"] },
  "people": [{ "name": "Mara", "sex": "female", "base": "ordinary", "traits": { "empathy": 60 }, "modifiers": ["nurse"],
    "goal": "find", "target": "player", "items": ["bread"], "at": [2, 1], "feels": { "player": { "trust": 20 } } }],
  "things": [{ "item": "pistol", "at": [3, 0] }, { "site": "lot", "at": [0, 0], "items": ["knife"] }],
  "zones": { "announced": [[0, 0]] } }
```

Only `people` and their `name` are needed. A mistake is an error that names the field and says what is possible there.

| Field | Left out | |
|---|---|---|
| `land` | a field of 40 by 40 with a building at `[20, 20]` | Rows from north to south, in the letters of the map: `,` field, `.` beach, `T` forest, `n` hill, `^` mountain, `~` sea. Around it is sea. |
| `stage` | follows from `day`, or else `start` | How far the run is: `start`, `middle` or `end`. See below. |
| `day`, `hour` | the day of the stage, 6 | Hours before dawn are the end of that day. |
| `player` | no items | |
| `at` | anywhere on the land | Column and row in `land`, from 0. People notice each other within one tile, also right at the start. |
| `base` | `ordinary` | |
| `modifiers` | none | Not those that only come from what happens in a run, such as `betrayal`. |
| `sex`, `traits`, `goal` | drawn from the seed | The goals are `survive`, `leave`, `find`, `kill`, `recover`, `company` and `stop-killing`. `find` and `kill` need a `target`: a name, or `player`. A `killer` has no goal. |
| `strength` | drawn from the seed | How much their goal drives them, from 0 to 100. 50 is usual. |
| `feels` | nothing | `affection` and `trust` from -100 to 100, `fear` from 0 to 100. By name as written, or `player`. |
| `things` | none | An `item` lies in the site at its place, or else in a crate that everyone knows of. A `site` is `lot` (a building), `cache`, `food` or a large place such as `hospital`. Without `items` its contents are drawn. |
| `zones` | none, and none ever close | Areas that are closed (`active`) or close at the next dawn (`announced`), each by a place in it. If there are any, every dawn announces new ones, as in any run. |

- **`--hours 12`:** after the actions of `--do`, the player rests where they are. They get out of every encounter as peacefully as they can: hide, walk
  away, back down, hand over what is asked, take a truce or flee. So they can lose things, or be driven off. The last line says how many encounters there were. If
  the player dies or the run ends, it says `STOPPED EARLY`. It works with scenarios too.
- **The screen** shows other people only while the player faces them, as in the game.
- **The stage** sets the day, and how many count as alive elsewhere when people judge how far the run is. Nobody meets or hears of those others, and they don't
  change who wins. The numbers are `smallScene.stages` in `src/sim/config/tools.ts`.
  - To try the same people at each stage, change only `stage`. At the end, companions plan to kill each other with `few-left` as the reason.
  - On the last day people seldom join anyone. To see what few people left does by itself, give a `day` as well: it wins over that of the stage.

## The workshop: design people and watch them

`npm run workshop` opens a page on port 5190 with a form for the people of a scene on the left, the game on the right, and below why each of them acts
as they do. It starts with `field.json`. **Run** starts the scene anew with the seed and the stage shown, and **Let hours pass** does what `--hours` does.
**Save scene** and **Load scene** use the files above. What the form doesn't show, such as land, things, feelings and positions, is kept as loaded.
Choosing a stage drops the `day` of a loaded scene, which would win over it. Until then the day is kept.
A tool for development only: the build has none of it (`src/workshop`).

## What it is not for

How often something happens, and balance: that takes many whole runs, by the `tuner`. It doesn't replace tests of the rules either: they can start
from the same scenario, with `createGame(seed, { scenario })`.
