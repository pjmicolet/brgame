# Code map of `src/sim`

Find the file you need here, then search in it. Import types from `types.ts` and numbers from `config.ts`, but read only the part you need.

**Entry points**
- `step` in `step.ts`: the player acts, then the NPCs until the player is free again. `takeTurn` is one contestant, `playNpcs` the rest.
- `decide` in `npc.ts`: what an NPC does next, as an ordered list of steps. The first that comes up with something decides.
- `respond` in `encounters.ts`: what the player does about someone they have met.
- `createGame` and `simulateGame` in `game.ts`: start a run, or play a whole one with NPCs only. `index.ts` is all that the UI can use.

**Shared**
- `types/`: `world`, `actions`, `people`, `memories`, `history`, `revenge`, `mind`, `encounters`, `talk`, `goals`, `fights`, `views`, `state`, `events`. `types.ts` says what is in each.
- `config/`: `world`, `body`, `people`, `encounters`, `violence`, `betrayal`, `revenge`, `killers`, `threats`, `npc`, `tools`. `config.ts` says which has each section of `CONFIG`.
- `rng.ts`: the seeded generator and its streams. `judge.ts`: adding up points and reasons in decisions of NPCs.
- `clock.ts`: hours, days and ticks. `fingerprint.ts`: a short code for equal data.
- `assert.ts`: `assert` for what must never happen, and `required` for a value that can never be missing.

**Running a game**
- `actions.ts`: which actions are allowed, what they cost and what they do when they end. For a new or changed action.
- `run.ts`: dawn, hunger, kill zones, death and the end of the run. `zones.ts`: which quadrants close, and when.
- `condition.ts`: effects of being hurt, tired or hungry.
- `replay.ts`: recording and playing back. For any new input of the player.
- `scenarios.ts`: the debug scenarios. `staging.ts`: tools to set them up. `staging-visitors.ts`: others in the hospital. `staging-graves.ts`: graves around the player. `staging-companions.ts`: companions asleep beside the player. `staging-plotters.ts`: a companion who plans to kill the player. `staging-threats.ts`: someone worth threatening.

**Island and places**
- `island.ts`: generating the island, radars and ammunition included. `map.ts`: terrain, quadrants and distance. `grid.ts`: tiles as flat indexes. `paths.ts`: walking routes.
- `places.ts`: rooms, doors and things of a place. `furniture.ts`: which kinds there are. `spots.ts`: where in a room things stand.
- `hospital.ts`: rooms, doors and things of the hospital, taken from its plan. `hospital-plan.ts`: the plan itself, drawn by hand. `building.ts`: a building on tiles. `hospital-loot.ts`: how much medicine is left there, and the signs of it.
- `walking.ts`: the player on the tiles of a large place, and what they see of it (`walkView`). `ways.ts`: the turns and steps to a room, a thing or out, for scenarios and tests. `directions.ts`: north, east, south and west.
- `doors.ts`: from room to room in a large place: the way out, or further in.
- `search.ts`: scanning and inspecting. `items.ts`: making and drawing items, and which of them shoot. `ammunition.ts`: rounds, loading guns, and what the UI shows of it (`ammunitionView`). `knowledge.ts`: which sites someone knows about, and learning of large places.
- `graves.ts`: the graves the player can see, worked out from who is dead.

**People**
- `cast.ts`: names, ages, ties and stats. `names.ts`: the lists of names. `character.ts`: traits, goals and first impressions.
- `pasts.ts`: giving everyone a past. `past-texts.ts`: its words.
- `feelings.ts`: feelings from memories. `lives.ts`: what people go through, changing goals and losing hope.

**NPC decisions**
- `npc.ts`: only the order of the steps. The steps are in `npc/`:
  - `context`: what all steps of one decision share. Read it before changing a step. `view`: what they can see. `mind`: a new mind, and what they learn.
  - `needs`: eating, sleeping, recovering, leaving closing areas. `searching`: food, in rooms and outdoors.
  - `company`: following, waiting for and finding companions. `hiding`: avoiding people. `hunting`: searching for someone, for revenge or as a killer. `hospital`: why they go to the hospital, and what they do there.
  - `errands`: scattering, warning the player, looking for someone, passing the time. `travel`, `tiles`: walking and positions.
- `visits.ts`: notes in the history why they went to the hospital and left.
- `factors.ts`: what weighs in more than one kind of decision. `social.ts`: joining, staying, sharing, robbing and meeting.
- `groups.ts`: who travels with whom, and changes to minds and history.
- `violence.ts`: whether to attack, stop or accept a truce. `talking.ts`: whether to talk and answer.
- `revenge.ts`: taking up revenge, finding someone, and how it ends.
- `threats.ts`: how threatening the player looks to someone, and whether they give in, doubt the gun or run. `gun-looks.ts`: other people's guns seem loaded until they click.
- `killers.ts`: who the killers are, whom they attack, and what the player knows of them. `prowling.ts`: how they learn where people are.
- `plotting.ts`: NPCs who plan to kill a companion in their sleep: why, the hints, giving it up, the right moment, and why the player was killed so.
- `suspicion.ts`: finding out that a companion was killed while they slept, and whom they suspect.

**Encounters of the player**
- `encounters.ts`: only `respond`, with one line for each choice, and what other files may use. The rest is in `encounters/`:
  - `basics`: what all of them share. `beginning`: putting someone in front of the player, and their first words.
  - `course`: meeting someone, being attacked, the fight going on, spoils and the end. These lead to one another, so they are together.
  - `facing`: watching, hiding, getting away, sneaking past. `startling`: speaking to someone unaware. `fighting`: the player attacks or takes a turn. `pursuit`: chases in large places. `night-killing`: an NPC carries out such a plan. `betrayal`: turning on a companion, awake or asleep, and striking first out of suspicion. `threatening`: demanding food or a weapon, and calling the bluff.
  - `talk`: how a conversation starts and ends. `lines`: what a line does and where it leads. `answers`: names and what they have seen. `sharing`: food and weapons.
- `encounter-view.ts`: what the player sees of an encounter and can choose.
- `contacts.ts`: who is near and noticed. `looks.ts`: when people in a large place look up and may notice the player. `noticing.ts`: who can see whom. `sightings.ts`: when someone was last seen.
- `alarm.ts`: how someone reacts who is spoken to while unaware. `sneaking.ts`: whether and where to the player can sneak past.
- `getaway.ts`: getting away, and things that take time. `chase.ts`: running from room to room.
- `companions.ts`: companions as the player knows them.

**Fights**
- `fight.ts`: fights of two. `melee.ts`: fights with companions. `sides.ts`: who is on which side, and whose turn it is.
- `moves.ts`: possible moves. `blows.ts`: what a strike, burst, run or handover does. `siding.ts`: what companions do. `aftermath.ts`: after a melee.

**Conversations and goals of the player**
- `conversation.ts`: moving through dialogue, and its effects. `facts.ts`: conditions in dialogue, and words for gaps.
- `goals.ts`: goals taken on for others, and how they move on. `player-goals.ts`: questions about them.
- `warnings.ts`: being told that someone is asking about the player.
- `dialogue/`: the words. `stranger`, `companion` and `hunter` are trees, `goals` is shared by trees, and `remarks`, `warnings` and `threats` are outside them. `types.ts` is the format, and `check.ts` finds mistakes. Read `doc/dialogue.md` first.
