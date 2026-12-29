# Large places as dungeons, the hospital first

**Done when:** the player finds the hospital by sight, a tip or a radar, walks through it in first person, always knows where they
are, and can meet, be chased by and hide from people in it.

Decided with the user on 29 December 2026, after they played H1 (`1cd65be`, seed 2976653153): 34 trips through doors and 24 empty
searches, and they got lost. Goes before H2 in `hospital.md`, and replaces the floor plan and corridors of H6.

## What the user asked for

- "Model the building as a dungeon crawler, so you are walking through a corridor, similar to how a wolfenstein, or even shin
  megami tensei game looks like in first person." A real space is easier to find your way in than a picture with five doors.
- Corridors need enough unique walls to recognise where you are. It should also make the large places more unique.
- Special buildings must not be obvious on the map at once. A radar that is found on the island reveals them.
- Every special building has its own look in the landscape. Now only the map tells the player that it is the hospital.
- You have to walk out, and running away should be tense: will they come after you?
- Companions stay with the player and don't split off.

## Proposed by the Game Designer, not confirmed by the user

- Step by step on a grid with quarter turns, as in Shin Megami Tensei, not free movement. C1 lets the user judge it.
- A large place also goes on the map once seen from nearby, or when someone tells of it, so that the radar helps but isn't needed.
- In a corridor one tile wide nobody gets past someone who isn't with them. Companions let each other through.
- Ordinary houses stay pictures of a room.

## Tasks

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| C1 (built, the user is to try it) | ui | A rough walkable hospital, without rules | - | The user says whether it feels right |
| C2 | sim | The hospital as a grid: position and facing, time per step, sight lines, searching what one faces, meeting, slipping away and chasing by position, companions close by | C1 approved | What H1 and H1b promised still holds (below); ordinary houses and open ground give the same results as before |
| C3 | ui | The real screens on top of C2: people in the corridors, a map that fills in, fights and talks starting from there | C2 | The player always knows where they are and how to get out; no quick or held key walks them into something |
| C4 | sim, then ui | Not on the map until found, the radar, and a look of its own in the landscape | - | Recognised by sight; nobody, NPCs included, knows of it without having seen it, been told or used a radar |

C4 doesn't depend on the others, so it can run beside C2.

## C1: what is there

Branch `crawler` (`17fbfdc`), worktree `.claude/worktrees/crawler`. To try it, from that folder:
`npx vite preview --outDir .scratch/walk --port 4190 --strictPort`, then `http://localhost:4190/?walk`.
After a change, build first: `npx vite build --outDir .scratch/walk --emptyOutDir`. Screenshots are in its `.scratch/c1/`.

- 12 rooms on two floors, entrance to mortuary in 33 steps. Ten different stretches of corridor. Thin walls between tiles, as in
  Shin Megami Tensei. Doors close behind you and block sight. The map is always on, in the panel under the picture.
- A step takes 170 ms, through a door 270 ms (`PACE` in `walker.ts`). 60 frames per second.
- In `src/ui/crawl/`. To keep: `crawlView.ts` (the renderer, knows nothing of hospitals), `picture.ts`, `floorMap.ts`, `walker.ts`, and the
  hospital's art: `hospitalLook.ts`, `wallArt.ts`, `doorArt.ts`, `furnitureArt.ts`. To throw away: `walkPage.ts`, `stroller.ts`.
- For the sim to take over: `grid.ts` and `hospitalPlan.ts`: rows of letters, a legend, doors, furniture, walking distances, and sight
  lines that are the same from both ends.
- Weak points: people and furniture always face the viewer, there is no side view or walking movement, people more than six tiles
  away in the back corridor are hard to see, and the map (79x81) must shrink or become a toggle once the group table is there.
- Merging: it also changes `index.html` (loads `src/ui/open.ts`) and `shape` in `src/ui/sketch.ts`.

Ask the user: does moving feel right, did they know where they were from the walls alone, what was it like to see somebody at the
end of a corridor, is the size right, and do they agree with the proposals above?

## C2: what to settle and what must survive

**Survives from H1 and H1b** (rules in `doc/design.md`, "The hospital"):
- One hospital per island (`placeHospital`), its area open on days 1 to 3 (`zones.hospitalOpenDays`), and enough time to walk out.
- Leaving only by the entrance or, on some islands, the back door. NPCs walk out in time when the area closes.
- Who gives chase and why (`weighChasing` in `getaway.ts`), its reasons and story entries, and that every chase ends.
- The player never learns of a silent pursuer other than by seeing or hearing them. Footsteps are always true.
- Whoever stops is caught. A pursuer beside the player when another encounter ends comes face to face with them, without a free blow.
- Slipping away works about half the time by day (`hospital.slipAwayOpenPercent`).
- Companions keep close. Slow ones fall behind and catch up.
- Revenge: a hunter goes into the hospital only if a lead points there (`isUnseenBuilding` in `npc/hunting.ts`).

**Replaced:** rooms joined by doors to pick (`src/sim/hospital.ts`, `Scene.floorPlan`), choices with a door (`flee`/`slip-away` with `room`), chances
to be caught per room (`chase.ts`), and on screen `doors.ts`, `doorLayout.ts` and most of `onTheRun.ts`, unless houses use them.

**To settle in the design first:**
- Time per step. Crossing a room takes 1 minute now. The clock counts in ticks: check that a step is a whole number of them.
- Does a turn cost time? Proposed: no.
- Seeing others: by sight lines, light and perception, so that the player can be seen first, from behind as well.
- How others move while the player walks: they act by the same clock, so they really walk through the corridors.
- The chase by position: the faster one gains tiles, corners and doors hide, and the player can look back.
- Whether a fight may start only beside someone, and how guns work along a corridor.
- Differences between islands: wall decorations are tied to tiles, so mirroring or swapping rooms has to move them along. Perhaps
  begin with one fixed plan and vary only contents, locked doors and barricades.
- Recordings: every step and turn that matters to the sim must be recorded. The glide on screen must not.

**Then** H2 to H5 and H7 in `hospital.md` go on top: loot, locked and dark rooms, people who come here, the trail. The user found the empty
hospital to be 24 searches for nothing, so H2 comes right after C3.

## C4: notes

- Now always visible: `ALWAYS_VISIBLE` in `knowledge.ts`. `discovered` already exists for hidden sites and could carry it.
- The trail's first lead (H5) can tell the player that there is a hospital.
- To settle: where radars are found and how many, whether one shows all large places or only the nearest, whether it runs out,
  and whether NPCs use them too (the same rules for everyone).
- In the landscape it is drawn as an ordinary house: `src/ui/scenery.ts`. It should be large enough to spot from a few areas away.
