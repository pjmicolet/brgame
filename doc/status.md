# Status

Where work stopped, so a new session can pick it up. The Game Designer updates this at every pause.

**Last updated:** 30 December 2026. The user agreed to a local commit for each finished task.

**Milestone 1 goes to `main`** by pull request from branch `m1-release`: `milestone-1` as of `e4b8886`, the build the user last played, plus notes.
- Checked: build, all 1568 tests, 180 runs without a player (about 16 live as day 7 ends, target 10), a short look in a browser.
- Not built, carried over: 6e, 6d, 10c, R3. See `doc/milestones/m1.md`.
- Left out on purpose: `worktree-hospital-music` (guns, betrayal, threats, killers), which the user has not played yet. It comes next, on top of `main`.

**Newest, 29 December:** the user's review "music works well", then companions, guns, threats and killers: `doc/milestones/betrayal.md`, all tasks done
up to X1. On branch `worktree-hospital-music` (on top of `615cbe2` of `milestone-1`), not merged. Playable commit: `5b69d7a`. **Rough first version: the user
has to play it before any balancing.**
- Things to try, by scenario (`?debug`): `companions-asleep`, `companion-last` (win by killing the last one), `companion-plans-it`, `companion-strikes`,
  `threat-gun`, `threat-empty-gun`, `threat-group`, `killer-met`, `killer-seen-first`, `ammunition-found`.
- **Ask:** are killers pointed out at the start right (my assumption)? Do guns turn up too often (about 12 per island, 8 lying about and 5 in bags)? Is losing to
  a killer in 39 of 60 stand-up pistol fights right? Can the player tell that a companion is planning something?
- **Figures** (300 runs without a player, 200 with the talking player): alive at the end of days 1 to 7: 45.2 42.4 38.8 32.9 25.2 18.9 15.1 (6 to 26). Killers make 6.5
  kills a run, half of them live. Deaths: others 69%, killers 19%, hunger 10%, asleep 1%, zones 1%. The player: median death on day 4, 60% by others, 21.5% by
  killers, 3 of 200 asleep by a companion, 30 alive when the collars went off, no wins, but this player never turns on anyone.
- **Open: still 15 alive, target 10.** Stronger killers don't help: most of their victims would have died anyway. 28% of those alive at the end never fought anyone.
  Ideas to put to the user: fewer places to stay at the end, or the last days driving people together.
- Not seen in a browser: a burst, interrupted loading, a round that proves the gun is loaded, a killer's cold refusal, someone telling of a killer, the
  "B: bag" hint indoors, the ending with reasons.
- NPCs don't threaten anyone yet. There are no sound effects at all. The full story of a run (6d/10c) still has no screen.
- `social.ts`, `staging.ts`, `scenarios.ts`, `revenge.ts` are far too long: split them before the next rules task.

**First, the code for cheaper reading:** types, config, `npc.ts` and `encounters.ts` are split, with a map in `doc/code-map.md`. What comes
next is under "Next in the code" in `doc/usage.md`. The next `ui-coder` task is the trial on Sonnet: tell the user how it compares.

**Then:** two lines of work that don't depend on each other.
1. **Revenge**, `doc/milestones/revenge.md`. V1 to V4 are committed. Ask the user whether they ever felt hunted, then V5 (figures, `tuner`).
   With a player who attacks often, 24 of 150 runs earn a hunter. 13 of 44 talking players are warned before being found.
2. **The hospital as a dungeon**, `doc/milestones/dungeon.md` and `hospital.md`. **A first version is ready for the user to play:** C2, C2b, C3a,
   C3b, C4, H2, H4a. Walking in first person, seen from 8 tiles, medicine, signs, visitors, seeing someone first, critical ambushes.
   - Ask after they played: is it too empty (someone inside in 54% of runs, 1 to 1.7 visitors per run)? Is walking up ever worth it? May
     sleepers wake when someone sneaks past (never now)? People join up 12% less often since they startle each other.
   - **Next:** H3 (locked and dark rooms), H5 (the trail, starting inside the hospital), H5b (the last of the medical staff, the user's idea).
     Asked, no answer yet: do they hide what they did, are they a 51st person outside the list, can they join the player?
   - Small things left: the entrance hall looks the same in all three states, only the text differs. Two debug scenarios wanted: hurt with
     medicine inside the hospital, and someone seen first who is busy. Not seen in a browser: medicine used indoors, the shake of a critical blow.
     Nothing reads image files yet: `src/ui/crawl/art.ts` is the one place for the user's own art.
   - H4a: 48 of 115 who set out for medicine have no recorded end of the trip, not looked into.
   - Test browsers must be muted: the user makes music meanwhile.
   - **Hospital and introduction music** are in, on branch `worktree-hospital-music`. The user says the music works well.
     Still to ask: is there a click where the hospital's intro goes over into the main part, or each time the introduction's loop comes round
     (every 12 s, the largest jump in that track)? Hospital intro on every entry, or once per run? Leaving the hospital and
     encounters in it were tested with a fake sound context, not in a browser.

**Built on 29 December:** H1 and H1b (hospital, running and being chased), nothing selected when peace is offered, healing sleep, revenge.
Scenarios (`?scenario=`): `hospital-attacked`, `hospital-chased`, `hospital-pursuit`, `hospital-companion`, `hunted-far`, `hunted-near`, `hunted-met`,
`hunter-talks`, `hunter-asks`, `warned-stranger`, `warned-companion`, `radar`, `medicine`, `hospital-full`, `hospital-partly`, `hospital-stripped`,
`hospital-visitors`, `seen-first-hospital`, `seen-first-outdoors`, `seen-first-asleep`, `ambushed`.

**Figures to keep in mind**
- Revenge, per run: 7 take it up, 2.5 set out, 42% of those find the person. A player who stays put is found within 2 days by 17 of 40
  hunters from far away and 31 of 40 from nearby. If the user finds it too rare: help more of them recover and set out, not know more.
- At 40 health about 8 in 10 die before they get out of a fight. By day 5, 93% of attackers give chase (55% on day 1).
- About 14 live as day 7 ends, target 10. Balance only after revenge has been played.
- Word of who killed someone hardly spreads, so killing unseen is nearly safe. The user was asked whether rumours should travel.

**Other**
- Recordings from before H1 only play back up to `933b753`, and any rule change since breaks older ones.
- In ordinary buildings companions still mostly wait outside. The user was told, and has not asked to change it.
- Not seen in a browser: slipping away by a door, being woken from a healing sleep, a reunion with a hunter in a group fight or asleep,
  peace with a hunter.

## From the user's seventh game (29 December, `43cdd78`, seed 1936301839, two runs)

- Always starving in the end: 56 of 120 hours in the first run (1 food found in 5 days), the last 43 hours in the second.
  Done in `0e87657`: an item of food lasts 14 hours, not 10. The amount of food is unchanged.
- Over 160 runs hunger deaths fell from 8.2 to 4.2 per run, and 16.3 instead of 13.6 live as day 7 ends (target 10).
  Ask whether food feels right first, then bring the number alive down some other way than hunger.
- Wanted tombstones where people died. Done in `0e87657`, scenario `graves`, "Graves" in the design. The user has not seen them yet.
  Ask: should graves hold what the dead carried, and should people react to the grave of someone they knew?
- `ui-coder` on Sonnet did the tombstones in one round, without fixes: about 156k tokens, 6 minutes.

## From the user's sixth game (29 December, `1cd65be`, seed 2976653153)

- Explored the hospital. Doors in a picture are confusing: make it a dungeon crawler to walk through, with recognisable walls.
- Special buildings must not be obvious on the map at once. Finding a radar reveals them. They need a look of their own.
- Plan and everything known about it: `doc/milestones/dungeon.md`. C1 is approved.

## Ways of working, learned on 29 December

- The user finds the cycle slow. Run two lines at once: rules, and screens or art. Each in a worktree of its own, unless their files don't
  touch: `git worktree add .claude/worktrees/<name> -b <name>`, then link `node_modules` into it. There is no remote, so branch from here.
  Never add that link to git, and use `vite build` with `vite preview` there: the dev server would share its cache with the main folder.
- Three agents at once worked. Only the Game Designer runs the full suite (about 1.5 minutes on a quiet machine, one at a time).
- Usage: on 29 December one agent that was kept for five tasks used about a third of the session. Rules for this are in `CLAUDE.md`.
- After each batch, give the user two or three things to try, with the scenario to start from, and the questions with it.

## Playable now

`play/` holds `43cdd78`, the first playable hospital (tombstones and longer-lasting food are in `0e87657`, not in it yet): conversations, companions, goals, group fights, debug rooms (`?debug`). To refresh it, the user stops
`npm run play`, then runs `npm run play:update -- <commit> && npm run play`, at `http://127.0.0.1:4188/`. Only the user stops
their game. Runs are saved to `replays/`; P flags a moment, V mutes. Rule changes stop unfinished runs from resuming: say so.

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
- Sleep healed nothing, so one bad fight nearly decided a run. Fixed: V1.
- Being attacked in their sleep felt fine: keep surprise attacks as they are.
- Wants to be able to chase someone who flees: in `doc/ideas.md`.
- The user is making a short transition clip into battle, then battle music.
- `npm run play:update` looks stuck during the tests. It should say they are running and take about a minute.

## From the user's fourth game and design notes (28 December, `c3f59c4`, seed 2420891070)

Said by the user. Still being discussed unless `doc/design.md` or `CLAUDE.md` says otherwise:

- **Look**: borders change between the map and interiors. Make it consistent, and have an agent watch over it.
- **Rooms** look messy. Put rules on the objects themselves, such as no two shelves side by side.
- **People**: rework them in the direction of Persona 1 and 2 (`doc/references/characters*`).
- **Hurt people** should look hurt: palette swap, blood, torn clothes. Combat is otherwise fine.
- **Ways of working**: show the user a rough version before perfecting it, define roles and feedback better, decide when
  cheaper models will do, and build debug rooms (meeting a person, being in a room, and so on).
- **To do later: names.** They read oddly. Decide how names are chosen.

The bare-handed fight in that run was the user trying things out, not a fault.

## From the user's fifth game (28 December, `239fc70`, seed 3221424486)

- Good: the conversation, and being turned down because the other already had too many people with them.
- Died on day 3 by walking into a danger zone. The game asked first, but Enter meant "do it anyway" and only Esc turned back:
  the user saw no way to stop. Fixed: "Turn back" is selected first.
- Two of the three people met walked off without a word (`refused-talk`). Fixed: they say why, in their own manner.
- Aimless: 271 of 348 actions were steps, and three people were met in two and a half days.
- Wants next: interesting places to explore, dungeon-like, with clues and tools for escaping, which guide a playthrough.
  Design the story and what is found there with the user before any rooms.

## Next, in order

The user chose to get a playable version first and tighten it after playing.

1. Done: E1 `eb2b9fa`, F1 `8422a32`, E2 `061f2ed`, F2 `02cc31d`.
2. **Now:** the tasks in `doc/milestones/people.md`. Done: P1, P2 (`?debug`), P3, P5, P5b, P6, P7. P8 (companions in fights,
   rules only) is done too. P9, its screen, is done too. P10 waits for the user to say which rooms look messiest. P4 waits for the first sprite: the user is learning Pixelorama and draws the
   people at 64x64 (`art/people/`).
   The hospital and revenge: see the top.
   Run full test suites one at a time: two at once make tests time out. Recordings from before P5 (`80916d3`) and P6
   (`eeef839`) only play back on the commit they were made with.
3. Music, once the user has exported `music/battle_start.wav` (a 1-2 s transition) and `music/battle_music.wav`: get the
   BPM, bars and loop start from them. Fit the flash and wipe to the clip, start the battle music right after it without
   waiting for Enter, and pause all music when the tab is in the background. Add tracks through `scripts/tracks.ts`.
   To judge by ear: the loop, the volumes and the 0.7 s fades.
4. Ask about: quiet last days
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
- Joining by talking is agreed: see "Conversations" and "Local stories" in the design.
