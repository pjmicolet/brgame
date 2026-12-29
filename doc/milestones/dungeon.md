# Large places as dungeons, the hospital first

**Done when:** the player finds the hospital by sight, a tip or a radar, walks through it in first person, always knows where they
are, and runs into people there, sometimes seeing them first.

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

## Decided by the user after walking through C1 (29 December 2026)

- "The overall feel is exactly what I want to see." Step by step with quarter turns stays, and so does the size.
- **People are random encounters**, not figures standing in the corridors.
- **Sometimes you see them first**, as when enemies in Final Fantasy face the wrong way: sneak past, strike for critical damage, or talk,
  which may startle them.
- The critical first blow works for everyone, so the player can be ambushed for as much.
- A few radars are hidden on the island. All they do is show where the hospital and the other important places are.
- **The user draws the final art.** Agents add only what is needed to play, and don't polish it.

## Proposed by the Game Designer, not confirmed by the user

- An encounter is always with a contestant who really is in that part of the hospital. "Random" is when and how you meet, not who.
- One fixed floor plan at first. Only contents, locked doors and barricades differ between islands.
- A large place also goes on the map once seen from nearby, or when someone tells of it, so that the radar helps but isn't needed.
- Ordinary houses stay pictures of a room.

## Tasks

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| C1 (done, approved) | ui | A rough walkable hospital, without rules | - | The user says whether it feels right |
| C2 | sim | The hospital as a grid for the player: position and facing, time per step, searching what one faces, encounters while walking, being chased while walking | C1 | The section on C2 below; ordinary houses and open ground give the same results as before |
| C2b | sim | Seeing them first: sneaking past, a critical first blow, and talking that may startle | C2 | Each choice has a real risk; how someone reacts follows from who they are, with a recorded reason |
| C3a | ui | The real walking screens on top of C2: map that fills in, searching, encounters and chases from the corridor | C2 | The player always knows where they are and how to get out; no quick or held key walks them into something |
| C3b | ui | Someone seen first (from behind, busy, asleep), medicine in the bag and in use, signs of what was taken | C2b, H2, C3a | Every choice of C2b can be made; medicine can be used in a few keys |
| C4 (rules done, its look is left) | sim, then ui | Not on the map until found, the radar, and a look of its own in the landscape | - | Recognised by sight; nobody, NPCs included, knows of it without having seen it, been told or used a radar |

C4 doesn't depend on the others, so it can run beside C2. Its look is being built on branch `hospital-look`.

## C1: what is there

Branch `crawler` (`17fbfdc`), worktree `.claude/worktrees/crawler`. To try it, from that folder:
`npx vite preview --outDir .scratch/walk --port 4200 --strictPort`, then `http://localhost:4200/?walk`.
After a change, build first: `npx vite build --outDir .scratch/walk --emptyOutDir`. Screenshots are in its `.scratch/c1/`.

- 12 rooms on two floors, entrance to mortuary in 33 steps. Ten different stretches of corridor. Thin walls between tiles, as in
  Shin Megami Tensei. Doors close behind you and block sight. The map is always on, in the panel under the picture.
- A step takes 170 ms, through a door 270 ms (`PACE` in `walker.ts`). 60 frames per second.
- In `src/ui/crawl/`. To keep: `crawlView.ts` (the renderer, knows nothing of hospitals), `picture.ts`, `floorMap.ts`, `walker.ts`, and the
  hospital's art: `hospitalLook.ts`, `wallArt.ts`, `doorArt.ts`, `furnitureArt.ts`. To throw away: `walkPage.ts`, `stroller.ts`.
- For the sim to take over: `grid.ts` and `hospitalPlan.ts`: rows of letters, a legend, doors, furniture, walking distances, and sight
  lines that are the same from both ends.
- People in the corridors (`stroller.ts`) go. Weak point: the map (79x81) must shrink or become a toggle once the group table is there.
- For the user's own art, C3 should load walls, doors and furniture from image files. Now they are drawn in code.
- Merging: it also changes `index.html` (loads `src/ui/open.ts`) and `shape` in `src/ui/sketch.ts`.

## C2: the rules

- The plan is the one of C1: `grid.ts` and `hospitalPlan.ts` move into the sim. Its rooms are joined exactly as in H1.
- **Only the player has a tile and a facing.** Everyone else is in a room, and moves from room to room as in H1.
- **A step takes 10 seconds**, longer for the hurt and tired, as with walking outdoors. This is about as long as H1 took. Turning is free.
- The player enters a room, for all the older rules, when they step onto its first tile.
- **Encounters**: a chance on each step, only with someone who is really in the same room. Not at once on the threshold every time,
  but whoever walks all through a room with someone awake in it will probably meet them. Nobody there means no encounter.
- Who notices whom first uses the rules that exist (`contacts.ts`, `noticing.ts`). Nobody is met again straight after slipping away.
- NPCs who are in the room or come in can also find the player, moving or not: standing still or searching is no protection.
- **Searching**: the thing on the tile in front of the player. Everything that can be searched can be reached.
- **Leaving**: by stepping out through the entrance or the back door.
- **Being chased**: whoever flees goes on walking, themselves. The chances of H1b count for each room they run into. Turning back
  into the room of the pursuer, or stopping to do something else, means being caught. Footsteps are heard as before, never seen.
- The player can go after someone who flees, with the rules of H1b.
- Steps, and the facing that a search or a way out depends on, are recorded. The glide on screen is not.

**Must survive from H1 and H1b** (rules in `doc/design.md`, "The hospital"):
- One hospital per island (`placeHospital`), its area open on days 1 to 3 (`zones.hospitalOpenDays`), and enough time to walk out.
- Leaving only by the entrance or, on some islands, the back door. NPCs walk out in time when the area closes.
- Who gives chase and why (`weighChasing` in `getaway.ts`), its reasons and story entries, and that every chase ends.
- The player never learns of a silent pursuer other than by hearing them. Footsteps are always true.
- A pursuer beside the player when another encounter ends comes face to face with them, without a free blow.
- Slipping away works about half the time by day (`hospital.slipAwayOpenPercent`).
- Companions keep close. Slow ones fall behind and catch up.
- Revenge: a hunter goes into the hospital only if a lead points there (`isUnseenBuilding` in `npc/hunting.ts`).

**Replaced:** mirrored and swapped rooms, `Scene.floorPlan`, choices with a door (`flee`/`slip-away` with `room`) in the hospital, and on
screen `doors.ts`, `doorLayout.ts` and most of `onTheRun.ts`, unless houses use them.

## C2b: seeing them first

- The other hasn't noticed the player, and may be turned away, busy or asleep. The choices that exist stay: watch, hide, slip away,
  approach, attack.
- **Sneak past**: go on in the direction one was going, instead of back. Riskier than slipping away the way one came. If noticed: a face-off.
- **Strike**: the free first blow becomes a critical one. One blow still never kills someone healthy.
- **Talk**: may startle them. By character, weapon and fear they calm down, back off, run, or raise a weapon. Keeping one's distance
  startles less than being right behind them. A friend or companion is never startled into a fight.
- Everywhere, not only in the hospital, and the same for NPCs who find someone unaware.

**People have to come here first.** In 200 runs with only NPCs, nobody entered the hospital: they go in only after someone or behind
their leader. Without them there are no encounters, so H2 (medicine, a reason to come) and the part of H4 that brings people here come
straight after C2, before C3 is shown to the user.

**Then** H2 to H5 and H7 in `hospital.md` go on top: loot, locked and dark rooms, people who come here, the trail. The user found the empty
hospital to be 24 searches for nothing, so H2 comes right after C3.

## C4: notes

- Rules built: `noticeLargePlaces` in `knowledge.ts`, seen from 5 tiles. About 19 of 50 learn of the hospital per run: 9 by sight, 7.5
  from companions, 2.4 by radar. Scenario `radar`. Still to do on screen: its look in the landscape, a note on the map, how a radar looks
  in the bag.
- Decided by the user: no note or lead points to the hospital. Finding it is chance, helped by a building that is easy to see.
- Agreed: a few radars, hidden on the island, which only show where the important places are. Detecting people is in `doc/ideas.md`.
- Chosen by the Game Designer, to try: 4 radars (tune). One shows all large places at once and doesn't run out. It works as soon as it is
  picked up. NPCs use them by the same rules, and what they learn spreads as other places do: to companions, and by telling.
- A large place is also learned by coming close enough to see it.
- In the landscape it is drawn as an ordinary house: `src/ui/scenery.ts`. It should be large enough to spot from a few areas away.
