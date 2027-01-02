# Code map of `src/sim`

Find the file you need here, then search in it. Import types from `types.ts` and numbers from `config.ts`, but read only the part you need.

**Entry points**
- `step` in `step.ts`: the player acts, then the NPCs until the player is free again. `takeTurn` is one contestant, `playNpcs` the rest.
- `decide` in `npc.ts`: what an NPC does next, as an ordered list of steps. The first that comes up with something decides.
- `respond` in `encounters.ts`: what the player does about someone they have met.
- `createGame` and `simulateGame` in `game.ts`: start a run, or play a whole one with NPCs only. `index.ts` is all that the UI can use.

**Shared**
- `types/`: `world`, `actions`, `character`, `people`, `memories`, `history`, `revenge`, `mind`, `encounters`, `talk`, `goals`, `fights`, `views`, `state`, `events`, `small-scene`. `types.ts` says what is in each.
- `config/`: `world`, `large-places`, `harbour`, `body`, `characters`, `own-goals`, `people`, `experiences`, `encounters`, `violence`, `betrayal`, `revenge`, `killers`, `threats`, `npc`, `tools`, `locks`. `config.ts` says which has each section of `CONFIG`.
- `rng.ts`: the seeded generator and its streams. `judge.ts`: adding up points and reasons in decisions of NPCs.
- `clock.ts`: hours, days and ticks. `pressure.ts`: how desperate the time that is left makes everyone. `fingerprint.ts`: a short code for equal data.
- `assert.ts`: `assert` for what must never happen, and `required` for a value that can never be missing.

**Running a game**
- `actions.ts`: which actions are allowed, what they cost and what they do when they end. For a new or changed action.
- `run.ts`: dawn, hunger, kill zones, death and the end of the run. `zones.ts`: which quadrants close, when, and what they close in on. `in-zone.ts`: whether a tile is in one.
- `condition.ts`: effects of being hurt, tired or hungry.
- `replay.ts`: recording and playing back. For any new input of the player. `outside-data.ts`: reading data from a file that may be wrong.
- `new-run.ts`: what every run starts with, on an island or in a small scene.
- `small-scene.ts`: starts a run among a few people on a patch of land, from plain data (`types/small-scene.ts`). Not the debug scenarios.
  - `small-scene-check`: what may be in such a file, and errors that name the field. `small-scene-land`: its map. `small-scene-people`: its people. `small-scene-rng`: its random numbers.
- `scenarios.ts`: joins the debug scenarios in the order of the menu, and starts a run in one. The scenarios are in `scenarios/`:
  - `meetings`: face to face with a stranger, or seeing them first. `fights`: being attacked, killers included. `talks`: talking, those who look for someone, and a companion.
  - `places`: rooms, large places, things found and graves. `collars`: the tool for the collars and what is known of the code. `harbour`: its soldiers and the boat, alone or with a group. `hospital-encounters`: other people in the hospital. `revenge`: being hunted, asked and warned. `threats`: threatening someone. `nights`: companions asleep, one who plans to kill, and the dark.
  - `scenario`: what a scenario consists of, and making one of a meeting. `characters`: people for more than one theme. `dispositions`: whether a stranger would attack, talk or join. `player-turns`: what the player has said by then.
- `staging/`: tools to set up scenarios.
  - `basics`: letting the first hours pass, drawing people, and changing, moving and equipping someone. `places`: putting the player outdoors, in a room, in a large place or by an item, and free tiles around them.
  - `meeting`: finding a stranger who suits, and having them meet the player. `companions`: company for the player or a stranger, awake or asleep. `loved-ones`: someone they lost or look for.
  - `grudges`: an attack some hours ago, and a first talk about it. `hunters`: who is out for revenge, near or far, and whom they asked. `threats`: someone worth threatening, and people who threaten the player.
  - `visitors`: others in the hospital. `graves`: graves around the player. `plotters`: a companion who plans to kill the player.

**Island and places**
- `island.ts`: generating the island, radars and ammunition included. `map.ts`: terrain, quadrants and distance. `grid.ts`: tiles as flat indexes. `regions.ts`: pieces of connected land, and the middle of it. `paths.ts`: walking routes.
- `places.ts`: rooms, doors and things of a place. `furniture.ts`: which kinds there are. `spots.ts`: where in a room things stand.
- `large-places.ts`: the list of large places (`LARGE_PLACES`), and what each looks like (`lookOf`). What an entry consists of is in `types/large-place.ts`. `large-building.ts`: rooms, doors and things of a large place, taken from its plan. `large-loot.ts`: how much is left there, and the signs of it. `large-sites.ts`: where on the island they stand. `building.ts`: a building on tiles.
- `hospital.ts`: the entry of the hospital. `hospital-plan.ts`: its plan, drawn by hand. `hospital-texts.ts`: what can be read there.
- `mine.ts`, `power-station.ts`, `lighthouse.ts`: the same for these, each with its `-plan.ts` and `-texts.ts`. Their loot and texts per run are in `config/large-places.ts`. `plan-parts.ts`: what the plans of all large places are written with, and which furniture can hold texts.
- `harbour.ts`, `harbour-plan.ts`: the harbour, which has nothing to read. Its loot and all numbers of its soldiers are in `config/harbour.ts`.
- `soldiers.ts`: where the soldiers of the harbour are at any time, who can see them, and what the screen shows (`harbourView`). `soldier-fire.ts`: noticing the player's group, the alarm, and shooting. `soldier-fight.ts`: the group attacks a soldier. Their state and events are in `types/harbour.ts`.
- `boat.ts`: whether the player can leave by boat and with whom, also for the screen (`boatView`). `boat-trip.ts`: what happens when it leaves. `run.ts` then ends the run.
- `locks.ts`: which rooms are locked, and where the keys and what it takes to escape (`EscapeItemType`) are. `break-in.ts`: opening a locked door, and the odds. `locked-door-view.ts`: the door in front of the player (`lockedDoorView`). `noises.ts`: who hears a break-in, and what they decide.
- `readings.ts`: where the things to read in large places are, reading them, and what the player has read (`readingsView`) and learned from it: parts of the code, and leads to other places (`trailView`). `collar-code.ts`: the code of a run, and which place keeps which digit.
- `open-collar.ts`: whose collar the player can open, and what the screen shows of it (`collarView`). `collar-tries.ts`: what a try does: opening, a warning, or the death of the wearer. The screen for it is `src/ui/collar.ts` (words and keys) and `collarScreen.ts` (drawing).
- `walking.ts`: the player on the tiles of a large place, and what they see of it (`walkView`). `ways.ts`: the turns and steps to a room, a thing or out, for scenarios and tests. `directions.ts`: north, east, south and west.
- `doors.ts`: from room to room in a large place: the way out, or further in.
- `search.ts`: scanning and inspecting. `search-around.ts`: the player searches a whole spot outdoors in one action (`searchAroundView`). `items.ts`: making and drawing items, and which of them shoot. `ammunition.ts`: rounds, loading guns, and what the UI shows of it (`ammunitionView`). `knowledge.ts`: which sites someone knows about, and learning of large places.
- `graves.ts`: the graves the player can see, worked out from who is dead.

**People**
- `cast.ts`: names, ages, ties and stats. `names.ts`: the lists of names. `character.ts`: dealing out the bases, and drawing traits, goals and first impressions. `own-goals.ts`: what people's own goals add to their decisions.
- `qualities.ts`: how much someone has of a trait by now, and whether they refuse to kill. `modifiers.ts`: recording what they gain and lose of what makes them differ from their base, and `endViolence` for when an attack, a chase or a threat is over.
- `pasts.ts`: giving everyone a past. `past-texts.ts`: its words, and what a job has made of them. `modifier-texts.ts`: the words for each modifier from a past.
- `experiences.ts`: adding to someone's history, and how that changes their traits, which way depending on how it ended. `memories.ts`: what they still remember of it, how strongly, and the questions that decisions ask about it (when someone last did something, who is dead, who wronged them). `bystanders.ts`: who sees violence and death among others, and who finds a body later. What each kind of experience does is in `config/experiences.ts`.
- `feelings.ts`: feelings from memories, and what those say of deaths and suspicion. `lives.ts`: what people go through, changing goals and losing hope.

**NPC decisions**
- `npc.ts`: only the order of the steps. The steps are in `npc/`:
  - `context`: what all steps of one decision share. Read it before changing a step. `view`: what they can see. `mind`: a new mind, and what they learn.
  - `needs`: eating, sleeping, recovering, leaving closing areas. `searching`: food, in rooms and outdoors.
  - `company`: following, waiting for and finding companions. `hiding`: avoiding people. `hunting`: searching for someone, for revenge or as a killer. `visiting`: why they go to large places, and what they do there.
  - `break-in`: getting through a locked door. `noises`: acting on a break-in they heard.
  - `errands`: scattering, warning the player, looking for someone, passing the time. `travel`, `tiles`: walking and positions.
- `visits.ts`: notes in the history why they went to a large place and left.
- `factors.ts`: what weighs in more than one kind of decision, and finding an NPC or their kin.
- `social/`: how NPCs deal with each other.
  - `considering`: only the order of what a free NPC does about others, and what companions pass on. `meeting`: two NPCs come across each other: attacking, speaking up, being startled, asking everyone.
  - `joining`: whether to travel with someone or be found by them, making one group, keeping away. `leaving`: whether to stay, and arguing, parting, slipping away or stealing.
  - `food`: sharing, asking for it and robbing sleepers. `impressions`: first impressions, and being spoken to.
- `groups.ts`: who travels with whom, and changes to minds and history.
- `violence.ts`: whether to attack, stop or accept a truce, someone's best weapon, and the weapon others see on them. `talking.ts`: whether to talk and answer.
- `revenge/`: getting even with someone.
  - `taking-up`: who wants revenge, and for what: harm in a fight, a killing, a theft. `grudge`: what they hold against the other, whether they are after them, and letting go of it.
  - `pursuing`: getting ready, setting out, and when to give up. `leads`: which way the other is, seeing them from afar, and finding them.
  - `asking`: asking others and the player, and hearing who did it. `witnessing`: a killing goes on record, with who saw it. `words`: having it out, hearing the player out, peace, and how a second talk ends. `earlier-talks`: what was said about it before.
- `threats.ts`: how threatening one person looks to another, and whether someone gives in, doubts the gun or runs. `demanding.ts`: who threatens whom, and what they demand. `demeanour.ts`: how scared someone who threatens is, whether they hesitate, and what a close look shows. `robbing.ts`: what someone gives up. `gun-looks.ts`: other people's guns seem loaded until they click.
- `killers.ts`: who the killers are, whom they attack, and what the player knows of them. `prowling.ts`: how they learn where people are.
- `plotting.ts`: NPCs who plan to kill a companion in their sleep: why, the hints, giving it up, the player's one chance to talk them out of it, the right moment, and why the player was killed so.
- `suspicion.ts`: finding out that a companion was killed while they slept, and whom they suspect.

**Encounters of the player**
- `encounters.ts`: only `respond`, with one line for each choice, and what other files may use. The rest is in `encounters/`:
  - `basics`: what all of them share. `beginning`: putting someone in front of the player, and their first words.
  - `course`: meeting someone, being attacked, the fight going on, spoils and the end. These lead to one another, so they are together.
  - `facing`: watching, hiding, getting away, sneaking past. `startling`: speaking to someone unaware. `fighting`: the player attacks or takes a turn. `pursuit`: chases in large places. `night-killing`: an NPC carries out such a plan. `betrayal`: turning on a companion, awake or asleep, and striking first out of suspicion. `threatening`: the player demands food or a weapon, and their bluff is called. `threat-opening`: someone threatens the player, and how they speak. `threatened`: the player's answers to that, and what they do about it.
  - `talk`: how a conversation starts and ends. `lines`: what a line does and where it leads. `answers`: names and what they have seen. `sharing`: food and weapons.
- `appearance.ts`: how old, and how hurt, someone looks. `encounter-view.ts`: what the player sees of an encounter and can choose. `threat-view.ts`: the same of someone who threatens them. `mood.ts`: how the person in front of the player feels, for the music.
- `contacts.ts`: who is near and noticed. `awareness.ts`: who is aware of whom, and how they learn that someone they took for dead is alive. `looks.ts`: when people in a large place look up and may notice the player. `noticing.ts`: who can see whom. `sightings.ts`: when someone was last seen.
- `alarm.ts`: how someone reacts who is spoken to while unaware. `sneaking.ts`: whether and where to the player can sneak past.
- `getaway.ts`: getting away, and things that take time. `chase.ts`: running from room to room.
- `companions.ts`: companions as the player knows them. `companion-reach.ts`: whether one is near enough to talk to or attack, and who sleeps nearby. `walking-off.ts`: which sleepers the player would walk away from. `sleeping-companions.ts`: waking them, leaving them on purpose, and how they find out.

**Fights**
- `fight.ts`: fights of two. `melee.ts`: fights with companions. `sides.ts`: who is on which side, and whose turn it is.
- `moves.ts`: possible moves. `blows.ts`: what a strike, burst, run or handover does. `siding.ts`: what companions do. `aftermath.ts`: after a fight: who gave in, peace, the spoils.

**Conversations and goals of the player**
- `conversation.ts`: moving through dialogue, and its effects. `facts.ts`: conditions in dialogue, and words for gaps.
- `goals.ts`: goals taken on for others, and how they move on. `player-goals.ts`: questions about them.
- `warnings.ts`: being told that someone is asking about the player.
- `dialogue/`: the words. `stranger`, `companion`, `hunter` and `hunter-again` (their second talk) are trees, `goals` is shared by trees, `plotter` has what a companion with a plan to kill says, and `remarks`, `warnings`, `threats` and `demands` are outside them. `types.ts` is the format, and `check.ts` finds mistakes. Read `doc/dialogue.md` first.

# Music, in `src/ui`

- `music.ts`: which track plays and how loud. `musicTrack.ts`: one track on the browser's sound, its fades and its layers. `openMusic.ts`: the files.
- `ambush.ts`: when a killer's ambush is on. `encounterMusic.ts`: whom any other encounter's music is for, and in which arrangement.

# Scripts for trying out an event

`npm run event`, described in `doc/events.md`.
- `event.ts`: the command. `event-actions.ts`: how actions are written. `event-run.ts`: playing an event and telling what happened. `event-wait.ts`: `--hours`, the player waiting.
- `event-plug.ts`: puts an event from a file into the game. `src/sim/scenarios/plugged.ts` is where it goes.
- `event-screen.ts`: showing it in the browser, and the steps. `browser.ts`: a muted browser without a window.

# Scripts for playtesting

Tools in `scripts/`, described in `doc/playtesting.md`.
- `playtest.ts`: the command: arguments, uncommitted changes, saving. `playtest-report.ts`: the summary it prints. `test-run.ts`: plays and records one run, and catches crashes.
- `run-flags.ts`: which moments are flagged, with all limits in `LIMITS`. `happenings.ts`: what counts as something happening to the player, and what others said to them.
- `player.ts`: the scripted players.
- `replay.ts`: the command for one replay. `replay-report.ts`: one moment of it. `explain.ts`: what made someone as they are, in numbers. `explain-text.ts`: the same, laid out. `describe-person.ts`: who someone is, also for `npm run event -- --person`. `story.ts`: a stretch of it in order. `told-words.ts`: the words on the player's screens.
- `git.ts`: the commit, and whether tracked files are changed.

# Shared tests

Vitest loads each test file by itself, so what is slow to make is shared within one file. Put a check here if it only reads what it needs.
- `tests/sim/every-seed/`: checks on the starts of 50 games, by subject, called by `every-seed.test.ts`. `games.ts` makes each start once.
- `tests/sim/whole-games/`: checks on 10 finished games of NPCs, by subject, called by `whole-games.test.ts`. `all.ts` joins them. `minds.ts` keeps what people were like when they weighed the reasons in the history.
- `tests/wide/`: the same checks on up to 600 starts and 30 other games, with `npm run test:wide`. `npm test` leaves them out.
- `former-rules.ts`: the rules of before the large places, for comparing with old fingerprints. `lone-way.ts`: the way past the soldiers of the harbour at night.
