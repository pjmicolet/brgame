# Game Design

Source vision: `doc/init.md`. This file is the working spec. Where they differ, this file wins.
Numbers marked (tune) are starting values, to be adjusted from simulation results.

## Pillars

1. **Dread**: meeting someone is rare and frightening.
2. **Trust with an expiry date**: allies keep you alive, but officially only one person lives.
3. **The island doesn't revolve around you**: NPCs follow the same rules, on-screen or off.

## The alpha

Agreed with the user on 30 December 2026. The tasks are in the milestone "Alpha" on GitHub.

- **The full cycle first, rough but complete**: from the opening to each of the three endings, playable by someone who has never seen the game.
- The mine, power station and lighthouse reuse the hospital's walls, doors, furniture and music. Better art comes once the cycle is complete.
- Opening a collar doesn't raise an alert yet. The guards who hunt whoever did it come in alpha 3.
- **The party is visible** (the user, 1 January 2027): companions close by are drawn with the player, and whoever sleeps clearly lies asleep.
  - The first step away from a sleeping companion asks once: wake them, wait, or leave them. Never while running from danger.
  - Waking takes a minute and wakes everyone asleep close by. Waiting is an hour's rest, and the question comes again if they still sleep.
  - Whoever is woken stays up and comes along for 3 hours (tune), however tired, unless they collapse or the player lies down to sleep.
  - Someone who was left on purpose remembers it, and trusts the player less (tune). They only find out if they wake before the player is back.

## Run structure

- 50 contestants: the player and 49 NPCs. 7 days, 1-2 hours of play, permadeath.
- Everyone wears an explosive collar.
- At the end of day 7, if more than one collared contestant is alive, all collars detonate.

### Endings

| Ending | Condition |
|---|---|
| Death | Killed, caught in a kill zone, or time runs out |
| Sole survivor | Last contestant alive |
| Escape (hidden) | Collar disarmed and away by boat, alone or with allies |

**Outliving the collars** (agreed with the user on 1 January 2027): whoever has an open collar when the last day ends hears what happens to
the others, and is told how many died at once. Roughly: "Time is up. Screams and explosions all around you, then silence. 13 people died at once. You are the
only one left."

The game never states that escape is possible. It is only hinted at in the world.

### The full story

- When a run ends, the player can read a narrative history of everything that happened on the island.
- If the player dies early, the rest of the run is played out without them, so every story has an ending.
- It covers the whole run day by day, and each contestant's own story: who they were, their goal, who they were tied to,
  the choices they made and why, and how it ended.
- It reveals what was hidden during play: true feelings, lies, thefts, who killed whom, and near misses with the player.
- It leads with the most dramatic stories and those that touched the player. The rest can be browsed by person or day.
- Written by the game from recorded events and reasons, so it is always true to what happened and the same for the
  same run. Varied, restrained prose, not a log.
- Nothing from it is available before the run is over.

## Map

- Global view: 8x8 quadrants, an island surrounded by sea.
- Local view: 16x16 tiles per quadrant.
- POV view: scan the surroundings from the current tile.
- Fully reproducible from a seed. Terrain, abandoned lots, weapon caches, food and escape items are placed at generation.

## Clock

- 24 hours per day, starting at dawn (06:00). Night falls at 20:00. One clock shared by everyone. Day and night are both playable.
- Walking covers 8 tiles per hour (tune). Searching, scanning and resting cost whole hours.
- Injury makes actions slower, up to double the time at very low health. This is how health limits actions per day.
- Sleep is needed. Sleeping contestants can be found and surprised.
- A night's sleep restores up to 40 health (tune), as fast as resting does, but stops once someone is starving. It never
  saves anyone from starving to death in their sleep, and the player is warned beforehand.
- Going without sleep lowers perception (noticing people, scanning, searching) and makes actions slower, so
  fewer fit in a day. It gets steadily worse until the contestant collapses asleep where they stand.
- A dawn announcement that names the quadrant someone is sleeping in wakes them, a full day before it closes.
  Anyone who sleeps or collapses there after that is not woken again.

## Start of the run

- Everyone starts in the same building and is sent out one at a time, in random order, a few minutes apart (tune).
- Each person leaves with a little food and one random item, from a gun to a pot lid.
- People scatter in random directions. Some are caught early by those who left before them and waited nearby.
- Tied contestants leave separately. Some wait at the door for each other, at the risk of being the first to be killed.

## Map notes

- The global map records what the player has seen: buildings visited, supplies found and what was left behind.
- Entries show what was true when last seen, with the day and time. They don't update if someone else takes things.
- The player can also place their own markers, with an icon and a short note, and remove them.
- Later, people encountered are noted at the place they were last seen.
- Reading the map and making notes costs no time.

## Food, searching and visibility

- Resting heals a little and stops tiredness building up while it lasts. It doesn't heal someone who is starving. The
  player is always told what a rest did, or why it did nothing, and warned before spending an hour for no gain.
- Hunger builds over time and slowly drains health. Eating stops it and helps healing.
- Buildings are always visible on the map. Caches and food stay hidden until found by scanning or searching nearby.
- Walking onto a hidden cache gives the player a small hint, not the cache itself (agreed on 30 December 2026). Searching or
  scanning on that very tile then always finds it.
- Scanning reveals more, and from further away, with higher Survival. Tiredness and night reduce it.
- **Looking around (F) takes no time** (the user, 1 January 2027). It only shows what the eyes see already.
  Every hidden place has its own distance from which it is noticed (1 to 10 tiles with full sight, tune). Looking again from the same spot finds
  nothing new, but going nearer does, and so can coming back rested or by day.
  Other people look once and then rest for an hour, so that they don't look around forever.
- Forests and fields can be foraged for small amounts of food, with odds based on Survival. A spot runs out for a while.
- Finding food is a matter of judgement, not of clicking everything. Places show honest signs of whether they are worth
  the time, and higher Survival reads them better. Target: about 10 clicks per food found, indoors or out.
- Hunger is a constant pressure that drives people into houses and into each other's path. Other people should be the main
  threat. After the seventh game the user found food a bit too scarce, always starving in the end: one item now lasts
  14 hours instead of 10 (tune). How much food there is, and how hard it is to find, stays the same.
- Starving to death should feel like the result of choices. The player is warned early enough to change plans.

## Graves

- A tombstone stands where someone died, so that the island changes and shows where people have been. It is a sign for the
  player, not something anyone builds. For a death inside a building it stands at that building.
- The player sees it from 8 tiles away (tune), by day or night. Once seen it stays on the map, local and global.
- Standing on it, the player reads the name, the day and time of death, and how they died, but never who killed them. This can
  come before the dawn announcement. Several people on one tile share one stone, which lists them all.
- Looking costs no time. Graves hold nothing. Someone who comes upon a person who was killed is changed by it ("Threatening"), but
  other people don't react to graves in any other way yet.

## Kill zones

- The game always calls these **danger zones** in text the player sees. Code and docs may say zone or kill zone.
- Whole quadrants. More close every dawn, announced one full day ahead. None on day 1.
- Being inside an active zone with a live collar is fatal.
- Share of land quadrants closed grows daily: 0, 6, 12, 22, 31, 44, 56% (tune). All-sea quadrants don't count.
- The starting building's quadrant is always closed from day 2 and counts towards the share.
- The areas of the four large places stay open on days 1 to 5 (tune), so that all of them can be visited in one run. With 4 hours for each
  and 12 hours of walking a day, someone who always walks to the nearest one left visits all four on 200 of 200 islands.
- From anywhere safe today, tomorrow's safe land must be reachable without crossing an active zone.
- Each dawn announcement also reads out the names of the dead.
- **They close in** (agreed with the user on 1 January 2027): somewhat random, but pushing people closer together, like the circle in PUBG or Fortnite.
  - Each run has its own last area, drawn from the nine nearest to the middle of the island. It never closes. The player isn't told where it is, and
    can only read it from what closes.
  - Areas far from it are the likeliest to close, but not certain to. Now and then one nearer by closes early, or one far out stays open for a while.
  - What has closed stays closed, and what is still open holds together as one piece on every day. A piece that was cut off could never close
    without trapping whoever is on it.
  - The strength of the pull and of chance are in `zones.pull` in the config. The shares above may still need to rise towards the end.
- **The large places lie nearer the middle** (agreed at the same time), so that they don't close too early, and still apart from each other, and
  out of sight of the base unless an island has no other room: nobody should know of one from the start. The lighthouse needs a beach, so it lies further out. The harbour stays on the coast: whoever leaves from there has an open collar, and the zones don't touch them.

## Searching a place (milestone 1)

- **Searching always leaves the map.** The player goes into the location and sees it in first person. This applies to
  buildings and to outdoor places such as a forest clearing, a field or a cache.
- Searching switches to a framed first-person view of a room, as in the Shin Megami Tensei
  references. A small cursor, moved by mouse or keys, is used to point and click.
- Buildings have one or more rooms, generated from the seed: a house, a shop, a clinic and so on, each with
  fitting furniture and contents. The same building always has the same layout.
- Things to click: drawers, cupboards, beds, notes, doors, windows. Each takes a few minutes, and supplies are in
  specific places. This replaces the one-hour search everywhere.
- Outdoor places have things to click too: bushes, fallen logs, tracks, disturbed earth.
- **A hidden cache is one crate and nothing else** (agreed on 30 December 2026). It holds everything that was hidden there, one thing or
  more. Opening it once gives all of it, and nothing in it can be missed. Finding a cache is the reward: no searching around it.
- **Searching around** (issue 30): outdoors, one action searches everything that nobody has opened, thing by thing, with the same
  time, odds and finds as one at a time. It stops as soon as anything turns up or happens, such as food, a hidden place, ground picked
  clean, dawn or someone coming, and before staying would be deadly in a closing area. It also stops once the player loses health,
  is starving or gets tired enough for a warning, so while starving it searches one thing at a time. Single things can still be searched.
- **Once is enough** (agreed with the user on 1 January 2027): where the game says how long a search takes, it says "already seen" for
  whatever the player has searched themselves, and it can't be searched again.
  - So that this is true, one search finds all there is, not one item at a time, and nothing is missed. Foraging in forests and fields keeps its odds.
  - Things that only others have opened are not "already seen": a text may still be there. Ground that has recovered can be searched again.
- NPCs search by the same rules and costs, without the view.
- Opened drawers and taken items stay that way. The player can notice that someone was here before, and so can others.
- People rarely search a place completely. They often leave once they have found something, depending on their character
  and need, so a ransacked place may still be worth a look.
- A ransacked place tells the player something: roughly how recently someone was there, and sometimes who. Clues are
  honest, can be incomplete, and are read better with higher Survival. An empty house can be a warning.

### Someone is coming (milestone 2)

- A real contestant may arrive while the player is inside. With good enough perception the player hears them first:
  footsteps, then the door. Tiredness shortens or removes the warning.
- The player then has a limited number of clicks to act:
  - **Hide**: click a hiding place. Success depends on the spot, the other's perception and the traces left behind.
    While hidden, the player can watch and listen, which also counts as inspecting.
  - **Confront**: wait for them, with the advantage of being ready to talk or attack.
  - **Leave**: by a back door or window, if the building has one.
- It works both ways: someone may already be hiding inside when the player enters.

## Encounters (first part in milestone 1)

- Encounters feel random, but the other person is real: they happen when a contestant is actually nearby.
  Chance depends on distance, terrain, day or night, and both sides' Survival.
- Being close is not enough: each side separately notices the other or doesn't, rolled once per approach. Many people
  pass by without ever knowing. Target: about one new person met per contestant per day after day 1.
- Unnoticed near misses are recorded for the end-of-run story, and never shown during play.
- In a building, people meet in the same room. In different rooms they may only hear each other.
- **You notice first**: a prompt, "You see someone. What do you do?" Options: talk, attack, watch (inspect),
  hide or slip away. This is most likely while exploring.
- **They notice first**: they choose, using the same options. They may ambush, call out, hide or leave.
- **Both notice**: straight to a face-off where the player can talk, fight or flee.
- Walking carelessly makes being noticed first more likely; exploring makes noticing first more likely.

### First playable version (milestone 1)

Deliberately simple. The user plays it before anything is tightened. Where this differs from the sections around it, this
applies for now. All numbers (tune).

- **Noticing**: awake, rested and in daylight, the player notices about 40% of those who come close, and 1-2 people a day
  after leaving the base. Tiredness, night and cover still lower it. One encounter per approach, not one per step.
- **At the base door** sightings are only reported, with no choice to make, unless the other person acts.
- **You notice first**: watch, hide, slip away, approach or attack. Watching costs a few minutes and can be noticed.
- **They notice first**: they choose from the same options by character. If they come to you or attack, you are told.
- **Both notice**: a face-off with talk, attack or flee.
- **What the player sees**: apparent age and sex, condition, visible weapon, what they are doing, who is with them, and
  whether they have met before. No name until it is given. Never stats, feelings or intentions.
- **Talking**: a short exchange. The player can ask who they are, ask what they have seen, give food, ask for food, or
  leave. Answers follow from character and from what that person really knows. No recruiting and no lying yet.
- **Fighting** is one against one, in turns: attack, item, talk, flee.
  - Item: change weapon, or hand over food to try to end the fight. Talk: try to end it with words.
  - Hits and damage depend on Fighting, weapon, condition and tiredness. A typical fight lasts 3-6 rounds.
  - An attacker who was not noticed, or whose victim was asleep, strikes first. One blow never kills someone healthy.
  - Guns are deadly but have few shots, and are heard from far away.
  - Either side may flee or stop when losing. Nobody is knocked out yet: it ends in death, flight or a truce.
  - The winner of a fight to the death can take anything the other carried.
- **Other people fight each other** by the same rules, on or off screen. Whether someone attacks follows from their goal,
  traits, values, need, days left, and how the two compare. Someone who values not killing only defends themselves.
  Every attack has a recorded reason. Companions who are near take part, see "Combat".
- **Pace**: few killings on day 1, rising as the days run out. About 10 people alive as day 7 ends.
- **Desperation** (agreed on 30 December 2026): everyone knows that the end is coming. As the days run out people grow more desperate, allies
  are harder to make, and more is risked for food and weapons. This should also bring the number alive down in the last days.
- Nobody can turn away a companion's partner or family on their behalf. That companion decides.

## Combat (milestone 2)

- Companions fight beside the player and choose what they do by character. The player gives no orders. The same goes for
  the other side, so a fight can be up to three against three.
- They may attack, shield someone, stand back, ask to stop or run, and think again as the fight goes on. Nobody attacks
  someone they are fond of. Who stood by whom, and who didn't, is remembered.
- **Dying quickly is fine**, also to someone the player never saw: they start a new run and move on, as in PUBG or Fortnite.
- **Running from a fight** starts with a low chance, lower still for someone hurt or tired, and each failed try in that fight raises it.
  So running late is dangerous but not hopeless. The same goes for everyone. First numbers: 30% for someone unhurt, never under 10%,
  15 points more for each failed try. It starts afresh in the next fight.
- One person can stop or run while the others fight on. Whoever started the fight, or the player, can offer peace for their side.
- When peace is offered, nothing is selected until the player picks, so a quick key press never turns it down.
- After a win the player takes what they want first. Companions who fought take something too, or mind getting nothing.
- Fights keep their abstract background, in the spirit of EarthBound, wherever they take place.
- Turn-based and first-person, framed like Shin Megami Tensei: the enemy is visible, the player is not.
- Attack, item, flee, talk. Encounters can interrupt navigation or a longer action such as searching.
- **Incapacitate**: take one item. They wake later and remember you.
- **Kill**: take everything, lose sanity.

### Guns

Asked for by the user on 29 December 2026. Numbers to tune.

- A **pistol** and an **automatic**. Nobody here has learned to shoot: they mostly miss, but a hit is usually critical.
- The automatic fires a burst of three each turn, each bullet with a chance of its own, and is soon empty.
- One shot or burst still never kills someone healthy, but it can come close. A second one does.
- Being killed quickly is part of the game (the user, 30 December 2026): sometimes you have to accept bad luck. An ambush with a gun
  may kill in two shots, with no promised chance to react. Don't soften this when tuning.
- Being shot is unmistakable: shots have words of their own, not those of a blow, and who is shot dead is told so.
- Shots are heard from far away and wake everyone near.
- Ammunition can be found (agreed on 29 December 2026), but is scarce. Pistol and automatic use the same.
- They are the answer to the soldiers of the harbour later on.
- An empty gun looks like a loaded one. That makes guns as useful for threatening as for shooting.

- **Being killed quickly is part of the game** (decided by the user on 30 December 2026): an ambush with a gun may kill in two shots, with no
  guaranteed chance to react. Sometimes it is bad luck. Don't soften this when tuning.

### Turning on companions

Asked for by the user on 29 December 2026: only one can live, so the player must be able to kill their own companions.

- The player can attack a companion who is close by, awake or asleep, after a question that names them.
- **Awake**: an ordinary fight. The player has left the group by it, and the others take sides by who they are.
- **Asleep**: the first blow is far worse than any other, and may kill outright. This is the one exception to the rule that a blow
  never kills someone healthy. The weapon decides: a blade most likely kills, bare hands don't. If they live, they wake and it is a fight.
- Others asleep nearby may wake from it, each by chance, and always from a shot. Whoever is awake sees it.
- **Unseen** is not unsuspected: those left find the body, and grow wary of whoever was there. The fewer were there, the
  surer they are. They may say so, stop sleeping near the player, leave, or strike first, by character.
- **Companions can do it to the player too**, and to each other (agreed on 29 December 2026), by the same rules. The player may die of it
  without waking. It always follows from who they are and what happened, and mostly comes late in the week.
  - What they say and do beforehand hints at it, so that remarks about only one surviving are a real threat. Every hint is true.
  - Anyone else awake nearby keeps it from happening.
  - **One chance to change their mind** (agreed on 30 December 2026). After a hint the player can ask what is wrong, once for each plan. What the
    player says or gives in that talk settles it as the talk ends: they give the plan up, or go through with it whatever is said later.
    Food and an appeal to what they have been through together mostly work, by character. A threat mostly does not.
  - **The player is never told whether it worked.** No warning, no confession, no all-clear. What they say afterwards is true but fits both,
    and is not the dark talk from before. Someone who gave it up shows it only in small things, such as a warmer word now and then.
    The first hint comes before the talk as ever. After a talk that failed there are no more hints.
  - **Giving it up lasts.** They don't plan against the same person again unless that person does them a new grave wrong. The exception is
    from day 6 on, when people grow desperate: they may start once more, with a new hint and a new chance.
  - They don't repeat themselves: several answers for each moment, and more desperate ones in the last days.
  - First version, over 300 runs each: where the player sleeps in company on day 5 or later, someone plans it in about 28% and tries in about 9%.
    Among the others it happens in a third of the runs. More for the player would need companions of the player to be treated differently, which we don't want.

### Threatening

Asked for by the user on 29 December 2026.

- Face to face with someone, the player can demand food or their weapon.
- **How threatening** the player is comes from the look of their weapon and how many are with them, against the same on the other side. Being visibly
  hurt takes away from it, being known to have killed adds to it. A gun counts for most, loaded or not.
- **What they do** follows from that and from who they are: hand it over, refuse, run, or attack. Someone starving clings to food.
- The player can tell beforehand how the other looks at them, in words and never in numbers.
- It is remembered: they are afraid, don't trust the player, and may come for revenge. Companions who care about fairness mind too.
- **Calling the bluff** (the user's idea, 29 December 2026): some, mostly the determined, and the aggressive, say that the gun isn't loaded. Then the player can:
  - fire a round to prove it, which costs a shot, is heard from far away, and makes most people give in;
  - back down, which loses all respect;
  - or attack. With an empty gun there is nothing to prove it with, and the other may well strike.
- **Others threaten too**, the player and each other, by the same rules (agreed on 30 December 2026):
  - **It follows from how destitute they are** (agreed on 30 December 2026): hungry, without food, badly armed, and more so as the days run out.
    Who they are decides how far down they must be. Killers never do it, as they just attack. Companions don't threaten their own group for now.
  - **Nobody tries it when clearly outmatched**, by weapon or by numbers: not a bat against a gun, nor one knife against three or four people.
  - **Threaten or attack: what they have lived through decides** (the user's idea, 30 December 2026), not the day. Someone desperate without a grudge
    threatens first. Violence makes people more aggressive ("What events do to people"), and the most aggressive attack without a word.
    - It holds towards everyone, not only towards whoever did it, from the next meeting on: a timid witness still runs in the moment itself.
    - **Seeing violence changes people too** (agreed on 30 December 2026), less than suffering it: watching someone be attacked or killed, or finding
      a body.
      - A fight counts once for whoever watches it, even if it ends in a killing. Those who take part don't count as watching.
      - A body is found from a few steps away (3, tune), and counts once for each person. Only people who were killed count, not those who died of
        hunger or in a zone, and it is nothing new to whoever was there.
      - Losing a companion to violence, seen or found (also if they come upon the body later), counts as a loss, once, and not as watching too.
    - Killers, and people out for revenge, attack as before. Those who refuse to kill still do.
  - The player should meet it once or twice in a full game. That is a target for tuning, not a quota: it depends on their weapon and company.
  - Proposed: they demand only what they see or have good reason to expect.
  - **Their way of speaking gives a bluff away** (the user's idea). Whoever threatens with an empty gun hesitates or stammers
    ("H... hold it right there"). Whoever says it straight ("Stay where you are") is not bluffing. Hesitation makes a bluff more likely
    but doesn't prove it: someone frightened may stammer with a loaded gun.
  - **Giving in is always a gamble** (agreed on 30 December 2026). Most take it and go, but by who they are some hurt the player first and then
    leave, so that they can't be chased. That is one blow or shot and never turns into a full fight. Analysing them may show it coming.
    Proposed: it doesn't kill, and the wound slows the player as any wound does. The same goes between other people.
- **Analyse** (the user's idea): the player looks at the person in front of them, and learns whether they are wounded and scared, and how they
  behave. True, in words, never in numbers, and never outright whether the gun is loaded.
  - It counts as an action. Once is mostly safe, but whoever keeps looking instead of answering may be shot.
  - Later: how much it shows may depend on the player's perception, and a companion who sees more may warn them. Waits for the talk about stats.

### The killers

Asked for by the user on 29 December 2026: too few people die without the player, and there should be a threat that is known.

- One to three of the 50 (1 to 5%) are out to kill everyone, as in the film. They search for people instead of avoiding them, start well armed, and never
  tire of it. They are dangerous but not invincible: they need food and sleep, and can be shot.
- **They sleep less and recover faster** (agreed on 31 December 2026): an hour of sleep does twice as much for a killer (tune), in making up for being
  awake and in healing, so a usual night is 4 hours instead of 8. An hour of rest heals twice as much too. They still need food, and starving still
  stops all healing.
- They can't be won over, or hardly ever. Nor do they accept a truce. Threats don't impress them.
- **Everyone knows who they are.** Proposed: they are pointed out at the base before anyone leaves, and have a look of their own, so that the player knows
  them on sight. People talk about them and where they were seen, truthfully.
- They kill other people as well as the player, and that is meant to bring down the number alive by day 7 (about 16 now, target 10).
- First version: they leave everyone alone for the first 6 hours and at the base, go for whoever is easiest (alone, asleep, hurt), and keep away to rest
  when below 75% health. Over 40 runs they kill about 7 a run, and half of them live until day 7 ends. Even so about 15 people are alive then: many
  of those they kill would have died anyway. Stronger killers hardly changed that, so reaching 10 needs something else. Open.

## Persuasion (milestone 3)

- Persona-style conversation to recruit someone or talk them down.
- People join because of what is said, not because they are paid. Giving food stays possible as a kindness, never as the price.
- Conversations are dialogue trees, kept as data apart from the code, so that they are easy to extend and rewrite.
- Allies have their own trust and fear. Strain rises as the number of survivors falls.

### Conversations (first version)

- Three to five exchanges. The player picks one of two to four lines, the other reacts, and that changes what comes next.
- **Opening**: how they greet the player follows from character, day, condition and whether they have met.
- **Getting to know them**: their goal, who they look for, what they have seen. They ask the player things too.
- **Asking them to join** is possible at any point. What was said so far, and who they are, decides.
- Lines have conditions, so one tree plays differently with different people. What the player has really seen or heard opens
  up lines of its own. The player cannot lie yet, because nobody could catch them at it.
- It ends with them joining, saying "not yet", refusing, walking away or attacking. They remember how it went.
- A refusal is never final, but insisting has a price. Asking again too soon, with nothing changed, wears on them: they warn
  the player first, and then get aggressive, leave or run, by character. Time, help or real news makes it a fair question again.
- The player sees words, face and posture, never numbers. Higher Conversation gives clearer hints.
- Someone who joins stays without a time limit, under the same rules as any group. The player can go on talking to them.
- Tone (approved by the user from samples): short, plain and tense. People say what they would say with a collar around their neck.
- How to write and change the lines: `doc/dialogue.md`.

### Local stories

- Talking gives the player small goals inside the large one of surviving: find a brother, bring news of a death, get someone
  to the coast. They come from who people are and what really happened, never from a fixed list of quests.
- A goal can be taken on, fulfilled, failed or dropped. Nobody forces it, and there is no reward beyond what people do about it.
- The person sought is real and has a life of their own. They may be dead, far away or unwilling to be found.
- These threads are part of the full story at the end.
- First version: finding someone for someone.

## The trail and the large places

Agreed with the user on 28 December 2026. It gives a playthrough something to steer by, for those who want it.

- **Somebody got out.** The game was held here before, and one person's body was never found. Their traces are spread over
  the island. Following them is following the way out, but the game never says so. Who runs it all, and what became of the
  islanders, is background.
- The trail differs every run. Each important fact can be found in a place, worked out by skill, or learned from someone.
- Five large places. Each is worth going to for its own sake, adds to the trail, and leads to another.
- **Finding them** (agreed on 29 December 2026): they are not marked on the map from the start. A few radars are hidden on the
  island, and all they do is show where these places are. Proposed: one also goes on the map once the player has seen it from nearby or been told about it.
- **Each has a look of its own** in the landscape, so that the player knows it by sight and not from the map.
- **Finding the first one is down to chance** (decided by the user on 29 December 2026): no note or clue points to the hospital. It
  is somewhat larger than other buildings, so that whoever looks around is likely to spot it.

| Place | Why anyone goes | What it adds to the trail |
|---|---|---|
| Old hospital | Medicine | How the collar works |
| Mine | Shelter, a way under the island | Their camp and notes |
| Power station | Tools | What opens a collar's casing, a battery |
| Lighthouse | A view of who is moving where | Guard times, the coast |
| Harbour | The boat, fuel, food | The way out |

- Each of the first four also holds one part of the code that opens the collars. See "The story of the island" and "Escape".
- The organisers' base stays apart, as the hardest place of all.
- Other contestants are drawn to these places for the same reasons.
- **They are explored as a dungeon crawler** (agreed): the player walks through real corridors and rooms in first person, as in
  Shin Megami Tensei, rather than picking doors in a picture. Walls differ enough to know where one is. This replaces the
  room-by-room version of H1. Step by step on a grid with quarter turns (agreed). Ordinary houses stay as they are.
- **People there are random encounters** (agreed): they aren't seen standing in the corridors. Proposed: always someone who really
  is in that part of the building.
- **Seeing someone first** (agreed) lets the player sneak past, strike for critical damage, or talk, which may startle them.
  The same for everyone, so the player can be ambushed too (agreed). Details: C2 and C2b in `doc/dungeon.md`.
- They are explored in first person. The rooms of each are designed with the user before they are built.

### The story of the island

Agreed with the user on 30 December 2026, for now. The user may write a full page about it later, which then replaces this. The player is
never told it as a whole, only finds pieces of it.

- **The islanders** were a small mining community. They were told that the mine was poisoning the water, and were shipped out "for two
  weeks". Nobody came back.
- **The organisers** used the large places to prepare the game. Collars were fitted at the hospital, and powered and tested at the power
  station. The lighthouse kept watch, the mine held stores.
- **The code** opens a collar. After a guard tried to free someone it was split up: each post holds one part, so that nobody can open a
  collar alone.
- **The one who got out**, a contestant of the last game, worked this out and went from post to post. Their notes are the trail.
- **The last of the medical staff** know the hospital's part, and that there are others.

**Things to read** (the user's wish: outside the pharmacy there is often nothing to find in the hospital). Logs, diaries and notes in most rooms.
- **Written things lie where someone would leave them** (the user, 1 January 2027), in every large place: on desks and counters, in files,
  drawers and cabinets, on shelves, a diary by a bed. Never on an operating table or in a crate, nor on a slab, in a sink, among sacks or
  behind a curtain. Whoever looks where it makes sense then misses nothing.
- Three voices: islanders (sad, ordinary), staff (cold, then doubting), the one who got out (hurried, practical).
- About a third are useful (tune): a part of the code, how the collar works, or where another large place is. The rest is there for its own sake.
- What the player has read of the code and of other places is kept for the list of goals. A text only counts as a lead to a place that is on the
  island. Two texts lead to the harbour, which holds no part of the code.
- Each place points to one or two others. Still nothing points to the hospital from outside.
- Everything is true for that run, and nothing says that escape is possible.

### The harbour

- Armed soldiers hold it from the start. They are not contestants, and they shoot.
- Going in should feel too frightening without preparation. It is possible alone or with others.
- The player can tell how dangerous it is well before being in danger.
- The soldiers never leave the harbour, so it is a danger the player chooses to go to.
- **The way in** (agreed on 30 December 2026, for now): sneaking in at night.
  - The soldiers walk fixed rounds, which can be watched from a safe distance. Slipping past them follows the rules of seeing
    someone first (C2 and C2b in `doc/dungeon.md`), and darkness helps.
  - They don't talk. Whoever they spot is shot at, and runs or most likely dies.
  - A group can take the same way, with more risk the larger it is, or fight its way in. Either can fail.
- **The rooms** (built, all numbers to tune): a hollow in the dunes behind the fence is the first, and no soldier ever goes there. One way leads over the
  store and the boat shed to the quay, which suits someone alone. The other leads through the gate and the yard, with the barracks beside it.
- **Four soldiers**. By day each stands at his post, and crossing is close to hopeless. By night each walks a round of his own, the same every night, so that
  watching pays off. Every night there are stretches in which someone alone can cross without sharing a room with any of them.
- **Seeing the danger**: whoever finds the harbour sees from outside that soldiers with rifles hold it. So does whoever
  knew of it already, by radar or from others, on first coming near. From the dunes the player sees where every soldier is, and can watch for 10 minutes to
  learn who goes where. Elsewhere they only see the soldiers in their own room.
- **Spotted**: an alarm. Soldiers who share a room with the group shoot at each step or action, also at those running out of the room, and the others come
  to where it was last seen. It ends 10 minutes after they last saw anyone, or when the player leaves. Running at once is usually survived, staying is not.
- **Fighting**: the player and each companion strike or shoot once, then the soldiers shoot back. A dead soldier stays dead and drops nothing for now.
- Other contestants never go there of their own accord, only as companions of the player. Death by a soldier is nobody's murder.

### The hospital (first to be built)

- One on each island, large. Corridors join the rooms, on a ground floor and in a basement.
- A gamble: really good loot, or nothing at all. The signs are honest for whoever looks closely.
  - In a third of runs each (agreed on 29 December 2026) it is full, partly emptied, or stripped of all medicine.
- **Medicine** (agreed on 29 December 2026, numbers to tune). It is used up, takes time, and can't be used during a fight:
  - Bandages: common here, a few in houses. 15 health, 10 minutes.
  - Medicine kit: rare, only here, most likely in the pharmacy. 40 health, 30 minutes.
- NPCs who are hurt and know of the hospital come for medicine if they dare. A few others come to lie in wait, or to look around.
- People are more likely to be met here than elsewhere, above all those who are hurt.
- Its rooms are laid out by hand, with small differences between runs, so that they look right.
- Someone who only wants medicine can take it and leave without noticing the trail.
- Layout of the first version, chosen by the Game Designer for the user to try:
  - Entrance hall, then a front corridor (waiting room, ward, pharmacy), then a back corridor (X-ray, operating theatre,
    records, stairs). The stairs lead down to a basement corridor and the mortuary.
  - Differences between runs: the plan can be mirrored, rooms along the same corridor swap places, furniture varies a
    little, and some runs have a back door in the back corridor.
  - You walk out the way you came in, or by the back door, never straight from a room deep inside. Agreed with the user.
- Companions stay in the same room as whoever leads them, the player included. They come in, move on, run and leave together,
  and don't split off to search other rooms.
- If a pursuer is in the room when the player is done with someone else, the two come face to face, without a free blow.
- (The next rules were made for rooms with doors to pick. C2 in `doc/dungeon.md` turns them into rules by position.)
- **Running away inside it** means running through its rooms, not appearing outside. The tension the user wants: will they
  come after me before I reach the door? Agreed rules:
  - Whoever flees picks a door, towards the way out or deeper in. The other decides by character and condition whether to
    follow. The player isn't told, but may hear footsteps.
  - Each room is a chance to be caught. Injury and tiredness slow both. Whoever catches up strikes first.
  - It always ends: caught, lost, given up, or out of the building. The player can chase others by the same rules.
  - Hiding from someone who is chasing comes later.

#### The last of the medical staff

The user's idea, 29 December 2026. Agreed:
- One person in the hospital helped to sedate everyone so that the collars could be put on. They are the last of the medical staff
  left alive, and were given a collar too.
- They are furious, and convinced that there is a way off the island, because they know how they got onto it. This is the clue to
  what else can be done: a belief of theirs, not a promise by the game.
- The player should be torn between pitying them and wanting to kill them, as they are part of the reason for the collar.

- They hide what they did (agreed on 30 December 2026). The things to read in the hospital let the player work it out.
- **They know who the player is** (the user's idea, 30 December 2026). They let it show, and don't explain it.
- They can join the player. If they do, and the player talks with them enough, they may open up. How much they then say about knowing the
  player is still open.

Proposed by the Game Designer, not confirmed:
- They are a 51st person, not a contestant: not in the count, and their name is never read out.
- They came by boat, which points to the harbour. They know that the collars can be opened, but not how to do it alone.
- Killing them never closes the trail: what they know can also be found, with more effort, in the rooms.
- Other contestants can find them, and judge them by character. They leave when the area closes, so later they may be elsewhere or dead.
- The person who got out of the last game stays a separate, older trace.

| Room | What is there |
|---|---|
| Entrance hall | A barricade, built from the inside |
| Waiting room | Signs of who came through lately |
| Ward | Beds with names from the last game. Perhaps someone hurt who needs help |
| Pharmacy (locked) | The best medicine on the island, if nobody was first |
| X-ray room | A picture that shows the inside of a collar |
| Operating theatre (dark) | Fine tools, and signs that someone worked on a collar here |
| Records (locked) | The dead of the last game, with one name missing |
| Mortuary (basement, dark) | Numbered drawers. One is empty but for an opened collar and a miner's lamp tag, which leads to the mine |

**Locked rooms** (#8). Agreed with the user on 30 December 2026:
- Breaking in can fail, and each try with a tool or weapon risks breaking it.
- Someone with empty hands can try too. It makes them tired, and doesn't hurt them.

Proposed by the Game Designer, not confirmed:
- Ways in: break the door down (quick, very loud), pry it open with a tool (slower, quieter), or find the key elsewhere in the
  hospital (silent, takes searching). Sometimes somebody was there first, and the door hangs open.
- A failed try costs its time and noise all the same, and can be repeated. The key always lies in a room that isn't locked,
  so bad luck never closes the trail for good.
- The same rules for everyone, so the player can hear others breaking in.
- The weapons people carry are the tools: an axe is good at doors, a knife pries quietly but snaps easily. No new tools. Guns don't help.
- One bunch of keys opens every locked room of the hospital. It never lies in a dark room either.
- The pharmacy's door already hangs open when others took medicine before the player came (partly emptied or stripped).
- A door that was opened stays open for everyone.

**Dark rooms** (after the locked ones). Agreed with the user on 30 December 2026:
- What must be read or looked at closely needs a light, such as the X-ray picture or the tag that leads to the mine.
- A room holds a generator. Once started, it works for only about 12 hours.

Proposed by the Game Designer, not confirmed:
- Nobody is kept out of a dark room. Without light, searching takes longer and can miss things, which stay there, and one is harder
  to notice but may walk into somebody.
- A torch lights the room for whoever carries it, and gives them away. A light in a dark room tells others that someone is there.
- The generator stands in a small room of its own off the basement corridor, in every hospital, never locked or dark. So there is
  always a way to get light, torch or not.
- It lights the whole hospital for 12 hours (tune), for everyone. It runs once, and everyone inside hears it start.

## Escape (alpha)

Two halves, each solvable by exploring, by skill, or by recruiting the right person.

- **Collar** (agreed on 30 December 2026, replaces the schematic and the component per collar): a code in four parts, and a tool to open the casing.
  - One part each in the hospital, the mine, the power station and the lighthouse. The player is meant to visit all four.
  - The code is different every run, and the same for every collar, so the player can free others too.
  - A missing part can be guessed. A collar takes three wrong tries: the first two give a warning, the third detonates it.
  - A part is one digit from 0 to 9, and digits may repeat. One missing part then gives three chances in ten, two missing parts three in a hundred.
  - Which of the four positions a place keeps is drawn for each run too. The text with the part says both.
  - Every run has exactly one text with the part in each place. It is never in a room that can be locked or is dark, so it takes no key, tool or torch.
  - A collar dies with its wearer and takes no more codes. Otherwise the code could be guessed safely on the dead.
  - The tool is a narrow steel key. Exactly one lies in the power station in every run, never in a room that can be locked or is dark. Others leave
    it where it is, so every run stays solvable. It is not used up, and is no weapon.
  - A try takes 10 minutes (tune). Wrong tries count for each collar on its own.
  - The player can try their own collar, and those of companions who are awake and near. A companion always lets them.
  - If the third wrong try kills a companion, those who are there take it as a death they saw. It is not a murder: nobody takes revenge for it.
  - Open: whether other people can know a part.
- **Disarming raises an alert** (alpha 3, not in the alpha). The collar goes silent, so guards are sent to collect the body. If there is none, they know,
  and hunt whoever did it. That leaves a short head start. These are not the soldiers of the harbour. How they find people,
  and how to shake them off, is still to be designed.
- The organisers never admit it: the name is read out among the dead all the same, at the next dawn and only once. If that person really dies later,
  they are not read out again.
- **Disarmed collar**: kill zones no longer affect you, and the system records you as dead. Your name is read out at dawn, and people who knew you react.
  Your companions and those who saw the collar opened know better. Whoever took you for dead and then notices you alive no longer does.
  Those who are aware of you at that dawn know better too. Hearsay does not change what they know, and the player can tell someone who mourns that the wearer is alive.
  Being the last one alive still wins, whoever has an open collar.
- **Boat**: at the guarded harbour. Needs fuel and a battery. A repair as well may come after the alpha.
- Leaving with a live collar is fatal. The boat has 3 seats (tune), so a larger group must choose.
  - In every run there is exactly one battery, in the power station, and one can of fuel, in the harbour. They are never in a room that can be locked or is
    dark. As with the tool for the collars, others leave them where they are. Their names don't say what they are for.
  - The player chooses who comes. Only companions who are near, awake and have an open collar do. The others stay behind, without a quarrel for now.
  - Leaving takes 10 minutes (tune). A soldier who notices the group then interrupts it once. After that they shoot, but the player goes on. Whoever dies
    stays behind.
  - The player's own live collar goes off at sea. The player is told beforehand, but may do it. Nobody who came along gets away then either.
  - Away: the run ends as an escape, and the ending names who came along. Others never leave by boat.
- Since all four places must be visited, their areas stay open on days 1 to 5. See "Kill zones".
- Generation must guarantee that every seed is escapable, with key items spread out and never all locked behind early kill zones.

## The starting building (milestone 4)

- The organisers' base. Once everyone has been sent out it is locked, but it can be broken into later.
- Holds the best loot on the island: plenty of food, medical supplies and stronger weapons.
- Breaking in takes knowledge found in the world, such as a floor plan, a guard rota, a keycard or a service entrance.
  Some contestants may know part of it.
- Dangerous to be in: armed guards patrol it, and staying longer or making noise raises the risk.
- It may hold escape items, but escape must always be possible without it.
- Its quadrant is a permanent kill zone from day 2, so getting in also needs a disarmed collar. Revisit after
  playtesting if too few players ever see inside.

## Characters

- Stats are assigned at the start: Conversation, Fighting, Survival. No experience from combat.
- Age trades health against skill: younger is healthier, older is more skilled.
- Power during a run comes from items, knowledge and allies.

### Cast and relations

- Contestants are adults (18+) of mixed age and sex. Most are strangers.
- About a third have a tie to someone else on the island (tune): family, partner, ex, friend, coworker or rival.
- Ties are mostly pairs, sometimes a group of three. The player starts with none.
- Tied contestants who like each other look for one another, travel together and fight together, so an
  encounter can be against 2-3 people. Exes and rivals may do the opposite.

### Individuals

Every contestant is a person with their own reasons, in the spirit of Dwarf Fortress. Nobody is just "a friend".

- **Personality**: four traits on a scale: empathy, aggression, determinism and temptation. See "How a character is built".
- **Values**: what they won't easily betray, such as family, fairness, refusing to kill, or their own life.
- **A goal**: one main thing they want. Examples: get home to a child, protect a particular person, survive at any
  cost, refuse to play, find out who runs this, get off the island, settle a score, spend the last days with someone.
- **Memories**: what others did for or to them, such as sharing food, leaving them behind, lying, killing someone.
- **Feelings are one-way**: each person has their own affection, trust and fear towards another. A may love B while B
  is planning to leave.

### Characters in alpha 2

Alpha 2 is about characters and how they deal with each other (the user, 1 January 2027): people are too predictable, and don't seem to want
anything for themselves. Everything listed here is agreed, unless it says "proposed". **None of it is built yet**: until then the sections around
this one apply.

- **Everyone has a goal that they act on**, with or without the player. Goals come from a short list that people share, such as survive, leave
  the island, kill someone, find someone or recover something. Most are plain. Nobody needs a goal or a story that is theirs alone.
- How strongly the goal drives them differs from person to person.
- **Hidden triggers.** Some people seem to be with the player, but there is something that would make them turn: a gun turns up, the collar comes
  off, and so on. They then take it and go, or worse. If it never comes up, they may stay until the end.
  - The player is never told the trigger, but must be able to understand the betrayal afterwards. Over several runs they learn what sets people
    off, and prepare for it. Nobody leaves with the player's things for no reason.
- **The joker**: one person on the island is the exception, and does things for no reason at all. They can help, rob, follow or attack, and the next
  time do the opposite.
  - **They stay secret** (the user, 1 January 2027). Nobody points them out or mentions that there is one. The player never really knows that it was them, only
    begins to wonder once something happens that makes no sense.
  - Examples: they join the player, then leave them with nothing but the tin can that they gave them. Or they tell lies about the other
    companions, and never act on them.
  - **It has to feel like them.** What they do is chaotic in a way that nobody else is, so that the player comes to suspect it over time. Everyone else
    always has a reason that can be found, and the joker's deeds have an odd detail instead, such as the tin can.
  - Proposed: the game doesn't name them after the run either. The full story tells what they did, without a reason.

- **Only characters.** The guards who hunt whoever opened a collar wait for alpha 3. How people deal with the player decides much of the
  escape, and companions who are no use make it less fun.
- **Order**: first the foundation below, with goals and histories. Then deeper ways of dealing with people, which draw on it.
- What has to change in dealing with people (the user, 1 January 2027; how is still open):
  - Talks are flat and repeat themselves.
  - Talking costs no time, so a few words and a request to join that is refused are a free way out of any encounter.
  - The start throws far too many encounters at the player. It should feel like a battle royale, not a convention.

- **Deals short of joining** (agreed on 1 January 2027): trading what one knows, swapping items, walking together until nightfall, agreeing to
  meet. Joining is something the player builds up to, and companions are fewer but worth having.
- **What the player knows is worth something** (the user, 1 January 2027): a cache they saw and didn't open, or food they left behind, can be traded
  for information or other things. So it pays not to take everything.
  - The other person really goes there. If someone else was first, they come away with nothing and can be upset with the player.
  - Proposed: how upset depends on the person and on what was said. "It was there yesterday" is safer than a promise. If the player emptied the
    place themselves, it was a lie. It works the other way round too: what others tell the player can be out of date, or a lie.

#### How a character is built

Agreed on 1 January 2027: in alpha 2 four base traits replace the six of before (loyal, generous, bold, calm, trusting, honest), with named modifiers on
top, and the code is laid out so that characters are easy to define, tune and extend. The model is Dwarf Fortress: simple shared parts, and a
story that comes from what happened to someone and is remembered with its cause. The parts below are agreed, unless they say "proposed".

1. **Base traits**, from 0 to 100: **empathy**, **aggression**, **determinism** (how much it takes to change them) and **temptation** (how easily
   something turns them).
2. **Bases**: recognisable kinds of people, such as protector, hothead, opportunist or obsessive. A base gives a range for each trait, and how
   likely each goal and trigger is. Killers and the joker are bases too.
3. **Modifiers**: everything that makes someone differ from their base. Each has a name, a cause, what it changes and by how much, and how long it
   lasts. They come from the past ("nurse"), from a state ("starving") or from what happened ("saw a friend killed").
   - The base values are never overwritten. What counts is the base plus the modifiers in force, so it is always clear why someone is as they are.
   - Determinism weakens the modifiers that come from what happened. When they add up to more than someone can take, they **break**: a large
     modifier of its own.
4. **Characteristics**: finer qualities worked out from the base traits, such as honesty or courage. Each is defined once. New ones can be added
   without touching the people or the base traits. A modifier can change one directly: "liar" lowers honesty alone, so someone can be kind and lie.
   Decisions read the four traits themselves (the user, 1 January 2027). To start with, honesty is the only characteristic.
5. **Goal and trigger**, from the shared lists.
6. **History**: each modifier gained or lost, each change of goal and each trigger that went off is recorded with its cause. What people say, the
   full story and debugging all read from it.
7. **Pressure, not days left** (agreed on 1 January 2027): whatever makes people more desperate as the end comes closer reads one value, the
   pressure on everyone, and never counts the days to the end of day 7 itself.
   - The pressure is worked out in one place, with its numbers in the config. In a run of 7 days it rises as the days run out, as desperation does now.
   - What people say may still name the days that are left.
   - Why: a much longer run is being considered (#45, parked), and the same people should work in it without being rebuilt.
8. **A small scene says how far the run is** (the user, 1 January 2027): start, middle or end. It is a choice in the scene file and in the
   workshop, and sets the day and how many others count as alive elsewhere, so that the same people can be tried at each stage.
   Areas close only in a scene that names zones.

##### The bases

Agreed on 1 January 2027: nine bases, for the 49 NPCs. The numbers are to be tuned, and vary a little from run to run, so that the player can't count who is
left. With more or fewer killers than two, there are fewer or more ordinary people. The ranges of the traits overlap, and the player is never told someone's base.

| Base | How many, about | Empathy | Aggression | Determinism | Temptation | In play |
|---|---|---|---|---|---|---|
| Ordinary | 13 | middle | low to middle | middle | middle | The most adaptable: what they go through decides who they become |
| Protector | 7 | high | middle | high | low | Good company, dangerous to whoever hurts someone they care for |
| Opportunist | 7 | low | low to middle | middle | high | Pleasant and useful until something better turns up |
| Hothead | 6 | middle | high | low | middle | Quick to fight, and quick to calm down or be won over |
| Frightened | 6 | middle | low | low | middle to high | Runs, hides and promises anything. Breaks first |
| Obsessive | 4 | low to middle | middle | very high | low | Only their goal counts. Hardly anything changes their mind |
| Pacifist | 3 | high | very low | high | low | Won't kill, unless they break |
| Killer | 1 to 3 | very low | very high | very high | low | See "The killers" |
| Joker | 1 | any | any | any | any | Ignores the traits |

- "Refuses to kill" is no longer a value that anyone can have. It comes with the pacifist, or as a modifier from someone's past.
- **Ordinary people have no fixed end** (the user, 1 January 2027): who they are at the end follows from the random events they meet during the run. Events are
  sorted into categories, and each category changes the traits in its own way.

##### What events do to people

Agreed on 1 January 2027, as a start. Every event belongs to one of seven categories. Each + or - is a modifier; the amounts are to be tuned.

| Category | Examples | Empathy | Aggression | Determinism | Temptation |
|---|---|---|---|---|---|
| Violence against them | attacked, threatened, robbed | - | + or - | + or - | |
| Violence seen | a killing, a body | - | + or - | - | |
| Loss | someone dear dies | + or - | + or - | + or - | |
| Betrayal | a companion steals, lies or slips away | -- | + | | + |
| Kindness | fed, defended, spared | ++ | - | + | - |
| Hardship | hunger, wounds, no sleep, loneliness | - | | -- | ++ |
| Their own deeds | killed, stole, shared, spared someone | as the deed | as the deed | + | as the deed |

- **How it ended decides the direction** where the table says "or", so that the player can understand why two people came out differently.
  - Violence against them: whoever fought it off grows more aggressive and determined. Whoever ran, gave in or asked for peace grows timid. It changes
    them once the fight, the chase or the threat is over, not at the first blow. A robbery always counts as giving in.
  - Violence seen: with a companion awake and in sight they get ready to fight, alone they become afraid.
  - Loss: whoever knows who did it, because they saw it or were told, hardens and wants revenge. A suspicion is not enough. Otherwise they grow softer
    and cling to those who are left. Hearing later who did it turns grief into blame. A talk that ends well or food turns blame into grief, unless it
    comes from whoever did it.
  - Their own deeds: attacking, killing and stealing make them colder, more aggressive and easier to tempt. Sharing food, fighting beside
    someone and agreeing to let someone live do the opposite. All of it makes them a little more determined.
  - The directions of one category share its most, so that nobody is changed twice as much by being changed both ways.
- **Each category has a most** (tune) that it can change someone in all, and each kind of event gives a part of that, less the more determined they are. The
  same kind again strengthens what is there and makes it last anew. So however often someone is fed, a theft still shows.
- For others than ordinary people it ends after two days (tune), in one step. Hunger and loneliness last exactly as long as the state, for everyone.
- Someone's death is a loss only to those who were fond of them, or travelled with them when they were killed. Each death counts once.
- **It sticks only for ordinary people.** They keep each change, and it makes the next of its kind easier, so they can end up much like a protector, an
  opportunist or nearly a killer. For the other bases most changes fade, and they drift back to who they were.

##### The goals

Agreed on 1 January 2027: seven goals. Each shows in what people do, with or without the player.

| Goal | What they do about it | Mostly |
|---|---|---|
| Survive | Find food and a safe place, avoid people, take what they need when desperate | ordinary, frightened, opportunist |
| Leave the island | Visit the large places, collect parts of the code and tools, look for a boat | opportunist, obsessive, ordinary |
| Find someone | Ask around, follow leads, then stay with them and protect them | protector, ordinary |
| Kill someone | Arm themselves, ask where the person is, hunt them. See "Revenge" | hothead, obsessive |
| Recover something | Go after an object that was taken from them or that they need: trade, steal or fight for it | obsessive, opportunist |
| Not be alone | Seek company, share, keep a group together | frightened, ordinary, protector |
| Stop the killing | Warn people, make peace, tend the hurt, hide those in danger | pacifist, protector |

- **How strongly a goal drives someone** is drawn once from a range for their base, and stays with them when the goal changes (tune). Obsessive people are the
  most driven, frightened people the least. It scales all that the goal adds to their decisions.
- Getting home is now a reason to survive or to leave, and finding out who is behind this a reason to visit the large places. Whoever refused to play now
  tries to stop the killing, instead of only hiding.
- Events can change a goal: if the person someone was looking for is murdered, "find someone" can become "kill someone".
- Killers hunt everyone, and the joker has no goal.
- **Stepping in between strangers** (the user, 1 January 2027): some of the encounters with more than one person are other people fighting each other. With a pacifist
  along, the player is forced to intervene, which puts everyone at risk.
  - Proposed: the pacifist steps in by themselves, without asking, and that puts the player in the encounter too. What the player does then is up to them:
    help to calm it, take a side, or get away and leave the pacifist there, who remembers it if they live.

##### The hidden triggers

Agreed on 1 January 2027: six to start with.

| Trigger | What sets it off | Mostly |
|---|---|---|
| A gun | One turns up in the group | hothead, opportunist, frightened |
| The collar | Their own collar comes off, so they no longer need the player | opportunist, obsessive |
| The way out | The player has the full code, or finds a boat | opportunist, obsessive |
| Supplies | The player has plenty while they are hungry | opportunist, frightened, ordinary |
| Weakness | The player is badly hurt or asleep, with nobody else around | opportunist, hothead |
| Time running out | Day 6 begins and they are still on the island | frightened, ordinary |

- About a third of people have one (tune), never more than one each: most opportunists, hardly any protectors or pacifists. An ordinary person starts
  without one, but hardship or betrayal can give them one.
- **What they do follows from their traits.** Low aggression: wait until night, take it and slip away. High aggression: threaten or attack. High empathy:
  hesitate, take only half, or admit what they almost did. Temptation decides how likely they are to give in, and kindness lowers it, so treating
  someone well can prevent it.
- **There is one small sign beforehand**, such as "Mara keeps looking at the gun." Afterwards something shows the reason: a note, what they say when they
  meet the player again, or what others tell.

##### Breaking

Agreed on 1 January 2027. Someone breaks when the modifiers from what happened add up to more than their determinism can take.

| They | What the player sees | Who and when | What the player can do |
|---|---|---|---|
| Rage | They attack whoever caused it, or whoever is closest | high aggression, after violence or betrayal | Confront them. Kind words don't end it |
| Flee | They run from everyone, even friends, and leave things behind | low aggression, after violence | Proposed: let them go, and look for them once it is over |
| Give up | They sit down, stop eating and won't come along | high empathy, after a loss or long hardship | Calm them and talk them round |
| Turn cold | They go quiet, and think only of themselves | low empathy or high temptation, after betrayal or hardship | Calm them and get through to them |
| Cling | A breakdown: they can't cope alone and won't leave one person's side | low determinism, after a loss | Nothing ends it: carry on with them, or abandon them |

- What the player can do differs for each (the user, 1 January 2027). Calming works by the bond they have with the person.
- Proposed for rage: stand up to them, hold them down, threaten or fight. It ends when they are stopped, worn out or have hurt someone.
- Proposed for clinging: they slow the player down, make noise and are no help in a fight. Whoever is abandoned remembers it if they live, and companions
  judge the player for it.
- The break lasts a few hours (tune). A permanent mark stays, for every base. Calming someone shortens the break and softens the mark.
- It can be seen coming: they sleep badly, snap or stop talking. Talking, food and rest lower the pressure, so it can be prevented.
- At most once for each person, and about one in four people over a run (tune). Killers and the joker don't break.
- **Breaking replaces hope completely**, and the changes by events have replaced hardening (the user, 1 January 2027). Losing hope no longer makes anyone take risks or seek
  company. Until this is built, the sections on hope apply.
- A pacifist who breaks can kill, usually whoever murdered the person they were protecting.

##### Companions among themselves

Agreed on 1 January 2027, to be built after the foundation. It extends "Turning on companions" and "Lying". Once it is built, someone awake nearby no longer
simply prevents a killing.

- **Knowing your companions is the defence** (the user, 1 January 2027). The player should feel compelled to talk to them. If someone empathetic is killed, and the
  killer claims that they were planning to kill the player, that should not make sense to a player who knew them. Whoever never talks to their companions
  is bound to be fooled, and that is their own doing. So it is never obvious from the outside, and depends on the bonds the player made.
  - The game doesn't point out that the player knows too little, or that a story doesn't fit what they know of someone.
  - So what people say and do beforehand must really show who they are, or there is nothing to know.
- **Companions come to the player** (the user, 1 January 2027). They stop the player to talk, not too often, but enough that the player feels they have to talk
  to them.
  - **Setting up camp** replaces simply going to sleep when in company: first the talk, then sleep.
  - **On the way** they speak up about where they are, such as "Hey, I think I see something here."
  - It should matter: what they say is useful, or shows who they are.
  - Proposed: at camp the player chooses whom to sit with, so they can't get to know everyone in one night. Each talk shows something of that person's
    past, goal or view of the others. This is also where the signs of a trigger or a break show.
  - Proposed: on the way about two or three times a day (tune), never in danger, and never the same thing twice. What they see can be food, a trail,
    a person or a mistake, and following it or not is remembered. Talks can be cut short, but that has a price with that person.
- **Stepping in within the group.** Whoever notices the sign or the act responds by character: a pacifist talks the other down or stands between, a protector fights, a
  frightened person wakes the player or keeps quiet, an opportunist may want a share. It can succeed, become a fight, or cost them their life. A player who is
  down still sees or hears some of it. One who is asleep may wake up to the result.
- **Covering it up.** The killer may hide the body, which takes time and can wake someone. In a hurry they leave it. Someone with high empathy may confess.
- **The lie is a story with a hole in it**: "she left in the night", "someone attacked us", "I found him like that", "she was going to kill you".
  - The player can ask when, where, who, and why they weren't woken. The liar remembers their answers and sticks to them.
  - Every lie has at least one thing that the player can find out: the body or signs that it was moved, a wound that fits the weapon, the
    victim's things in a bag, a witness, the names read at dawn, or who the victim was.
  - **The game never says that something is a lie.** It shows facts, and the player concludes. Innocent people can be confused or look guilty too, so an
    accusation is a risk.
  - Companions judge the same story by the facts they know and by how well they knew the victim, and may work it out first.

##### Rules for the code

- Bases, modifiers, characteristics, goals and triggers are tables of data in the config. A new one is a new entry, not a new branch in the rules.
- Decisions ask for a trait or characteristic through one function, and never read the stored values themselves.
- A command prints any person in a run: base, each modifier with its cause, the resulting values, goal, trigger and history.

### Staying together

- Finding each other is only the beginning. Each member keeps weighing the bond against their goal, their needs and
  how many days are left. Only one can officially live, and everyone knows it.
- Strain comes from hunger, unequal sharing, injury slowing the group, clashing goals, deaths and suspicion.
  Kept promises, shared food and being protected ease it.
- Possible outcomes: stay loyal, argue, part openly, slip away at night, steal food and leave, sacrifice something for
  the other, or betray them (violence from milestone 2).
- Someone who looks for a person may join and leave again at the very next step to go and find them. That is odd, and meant to stay: the user likes it
  (1 January 2027).
- Decisions must follow from who they are and what happened, so the player can understand them afterwards.
- The player never sees these values. They learn them by talking, watching, inspecting and from what people do.
- The same model drives the player's own allies.
- Being together helps in practical ways, such as searching more ground and keeping watch, so splitting up costs something.
- Trust between strangers is easiest early and gets harder as the days run out.

### A life of one's own

- People who stay alone need stories too. Everyone has a past: a job, someone waiting for them, a reason for their goal.
- Alone, they still go through things: close calls, finds, hunger, hearing a loved one's name at dawn, spotting someone
  and choosing to stay hidden, giving up hope or finding it again.
- These change their goal, traits in small ways, and what they do next.

### Inspect

- Ties are never shown automatically. The player must inspect someone, from a distance or in an encounter.
- Inspecting takes time and can be noticed. It shows apparent age, condition and visible gear, plus
  clues to a tie (matching rings, a shared surname, the way two people stand together).
- Clues can be incomplete. Survival helps at a distance, Conversation when talking. Belongings can also reveal ties.

### Consequences of a death

- Someone tied to the victim may grieve, leave, refuse to fight or turn on the killer, depending on the tie.
  Allies without a tie react more mildly, through trust and fear.
- They only blame the player if they saw it or find evidence. Otherwise they learn of the death, but not
  the killer, from the dawn announcement.
- Recruiting one half of a pair makes the other easier to recruit. Harming one makes the other an enemy.

### Revenge

- Someone who was hurt and got away may come looking for whoever did it once they have recovered: a personal nemesis.
- Someone whose companion was killed may seek revenge on the killer.
- It holds for everyone, not only towards the player, and always follows from what happened and who they are.
- **Who**: the bold. The timid grow afraid instead, and those who refuse to kill may confront the culprit without attacking.
- **When**: someone hurt recovers first, which needs healing sleep. Someone whose companion was killed may come at once, but
  only if they saw it or learned who did it.
- **Prepared**: they look for a better weapon or allies first.
- **Finding them**: it must be a real risk, not a rare event, so the hunter gets some help.
  - More than 2 quadrants away (tune), they know which way to go: north, east, south or west, and nothing more exact.
  - Within 2 quadrants that sense stops. They ask the people they meet, follow what they hear, and search the area.
  - If the other gets further away again, the sense of direction comes back.
- **Signs for the player**: people say that someone was asking about them. The hunter remembers what was done and says so.
- **How it ends**: a death, peace, giving up, or something that matters more. They can be talked down, but it is hard.
- **A second talk** picks up from the first: they remember what was admitted or denied, open with that, and don't ask or say the same again.
  It settles the matter: peace, giving up or a fight. They don't leave it open a second time.
  - Only someone who left the first talk comes back with words, and only once. If it ended in a fight, or the player attacked them since, they
    attack on sight. Someone who refuses to kill gives up if the player flees from the second talk.
  - Peace is weighed as in the first talk, so an admission helps and a denial or an insult hurts. Without peace, the bold and hard attack; the calm,
    generous, badly hurt and tired give up. Those who refuse to kill never attack.
  - A demand for food or a weapon during the second talk is the player's last answer, as if they had walked away: they attack at once, or give up
    the revenge for good and then answer the demand as anyone would. Being robbed can be a new wrong.
  - A demand during the first talk is no answer, but the talk is over and counts as the first. Someone who refuses to kill comes back once for the
    second. Someone who would kill doesn't come back with words, and attacks on sight.
  - Only talks about the same wrong count. An ordinary chat, or a talk about an older and lesser wrong, is not a first talk.
  - Giving up is for good. Only a new wrong starts it again.
  - The player can deny it ("It wasn't me."), but only to someone who was told. Whoever saw it knows better.
  - Two others settle it at the second meeting too, even if it comes to blows.

### Lying

- The player can lie when asked about a death. Conversation, current trust and how plausible the lie is
  decide whether it is believed.
- Evidence can expose a lie later: a witness, or the victim's belongings in the player's bag.
- Being caught costs more trust than admitting it would have.

### Reputation for killing

- Each character judges the player only on kills they saw, were told about or worked out.
- Repeated killing causes **doubt** or **fear**, depending on the character's temperament.
  - Doubt: questions the player, refuses requests, may leave or warn others.
  - Fear: obeys, but hides things, and may flee or strike first when the player is weak or asleep.
- Killing in self-defence counts for less than killing someone helpless or fleeing.
- Strangers who know of the kills are harder to recruit, but more likely to surrender or run.

## Presentation

2D, 16-bit pixel style, between Dragon Quest and Final Fantasy. Placeholder art until artists are discussed.

### Art direction (from the user's references)

- One steel and navy frame on every screen, as described in `doc/style.md`.
- Native resolution 256x224 with 16x16 pixel ground tiles, scaled by whole numbers.
- **Navigating the map** (Final Fantasy VI overworld): Mode 7 look, with the ground tilted towards a horizon and
  upright sprites for characters, buildings and trees. The camera follows the player and always faces north.
- **Global map**: an old-school green grid map, like a monochrome monitor: green lines and land on near-black, with
  areas labelled A-H and 1-8. Red is kept for kill zones.
- **Exploring** (Shin Megami Tensei): framed first-person view, used to scan outdoors and to
  search inside buildings with a point-and-click cursor.
  Time and place in a strip along the top, group status table underneath.
- **Combat** (Shin Megami Tensei): its own first-person screen, separate from exploring and entered by a transition, with enemies in front, commands at the side and
  the group table underneath. The player is never shown.
- Other contestants are not drawn on the map or in the exploring view. They appear through encounters.
- Bright, readable colours by day; the colder palette takes over at night and in encounters.
- References set direction only. All art is original.
- The user draws the people, on 64x64 pixels with very few colours. The game recolours and combines the layers.

### Music

- The user composes it, in `music/`. SNES character: few voices, short samples, a little echo.
- **World theme** (`world_music.mp3`, 90 BPM, 16 bars): plays on the local and global map, quieter while searching a place.
- **Introduction** (`starting_sequence.wav`, 120 BPM, 6 bars): loops while the pages before a run are up, from its beginning each time.
  It fades out as the player is let into the world, and the world theme begins.
- **Hospital** (`hospital_intro.wav`, 4 bars, then `hospital_main.wav`, 16 bars, both 90 BPM): replaces the world theme from the moment the
  player walks in until they leave. The intro plays once on each entry, and the main part follows without a gap and loops.
  The world theme goes on from where it stopped once the player is outside.
- **Ambush** (`encounter_killer.wav`, 130 BPM, 16 bars): a killer attacks first, and the encounter begins with that attack. It starts at full
  volume with the page that shows it, loops through the fight and any chase, and fades out once the encounter is over. Each ambush starts
  it from the beginning. A killer whom the player sees first or attacks brings no music, and nothing is heard before the attack.
- **Other encounters** (`encounter_normal.wav`, `_suspicious`, `_aggressive`, `_scared`, each 100 BPM, 12 bars): one piece in four arrangements,
  by the mood of whoever the player faces. When that changes, one goes over into the other at the same point in the tune, with the page that
  shows why. It plays through talk, threats, fights and chases, fades out once the encounter is over, and starts from the beginning in the next.
  - **Aggressive**: they fight or threaten the player, raise their weapon, or are about to turn on them.
  - **Scared**: they run, back off, ask for the fight to stop, are more afraid of the player than anything else, or come across as
    frightened by nature. That last one counts only if they don't distrust the player, and not for a
    companion of the player.
  - **Suspicious**: they don't trust the player, or hold something against them.
  - **Normal**: anything else, and anyone who has not noticed the player.
  - What they do counts before what they feel. It may tell more than their words do, and that is meant: the music is a hint.
    How they took being startled counts only until they talk: from then on it is how they feel.
  - In a fight of several, those who have made peace with the player or stay out of it go by what they feel too, and are never aggressive.
  - A killer has none of these, whoever begins. In a fight it stands in until there is music for fights (#27).
- After any encounter the music before it resumes where it stopped, a large place's without a new intro.
- One key mutes everything, and the choice is remembered.
- The world theme uses a Final Fantasy VI soundfont for now. The game is for fun, so that is fine. The user replaces
  those samples eventually, and in any case before selling it.

## Open questions

- What does sanity do at low levels?
- Overall tone: how dark, and how much humour?
- Can NPCs lie to the player, and how would the player find out?
