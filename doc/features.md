# What is in the game now

What `main` can do as of 30 December 2026, and what it can't do yet. `doc/design.md` has the rules, including those not built yet. Numbers live in
`src/sim/config/` and are left out here where they are still being tuned. This page avoids the secrets of the game. The design and the issues don't.

"Built" means that it works and has tests, not that it is balanced: most of it is a first version.

## A run

- 50 people on an island, 7 days, one life. A new island from each seed, and the same seed and actions always give the same run.
- An opening that explains the rules, shows who the killers are, and sends everyone out one at a time with some food and one random item.
- One clock for everyone, with day and night. Being hurt or tired makes everything take longer.
- Hunger, resting, sleep that heals, and collapsing after too long awake.
- Danger zones: more of the island closes each day, announced a day ahead. They close in from the outside, roughly, towards a spot that differs in each run. The loudspeakers also read out the dead at dawn.
- Three endings: you die, you are the last one alive, or you leave by boat. The end screen says how you died, by whose hand if you know, and how long you lasted. If you outlive the collars as the last day ends, you are told how many died at once.
- An unfinished run can be resumed after closing the game, unless the rules changed in between.

## The island

- The local map in tilted perspective, and a green map of the whole island that shows what you have seen, with your own notes and icons.
- Houses, shops, clinics and other buildings to search in first person, thing by thing. Outdoor places and forage in forests and fields.
  Outdoors, one action can search a whole spot until something turns up.
  One search finds all there is, and what you have searched yourself says "already seen" (#132).
  Furniture that has been searched looks searched, from across the room too, in the large places as in houses (#130).
- Hidden caches. Walking over one gives a hint, and searching or looking around on that very spot always finds it.
  Looking around takes no time. Looking again from the same spot shows nothing new (#131).
  A cache is a single crate, and opening it gives everything inside at once.
- Tombstones where people died, with name, time and cause.
- Weapons from a fork to an automatic, bandages and medicine kits, ammunition, and radars that show where the large places are.
- Music for the opening pages, the island, the hospital, a killer's ambush and other encounters, which sound by the other person's mood. One key mutes it, and it pauses while the tab is in the background (#28).

## The hospital

One on each island, not marked on the map until you see it, hear of it or find a radar.

- You walk through it step by step in first person: two floors and 12 rooms, with a floor plan and music of its own.
- It is full of medicine, partly emptied or stripped, a third of runs each. The signs of which are honest.
- Others come for medicine, to lie in wait or to look around. You can sneak past them, and running away means running through the rooms.
- Things to read in most rooms: 7 to 9 of 36 texts in each run. They lie only where someone would leave them, here and in the other large
  places: on or in desks, counters, files, cabinets, shelves, tables and beds (#130). Those you have read can be read again under J (#10).
- Locked rooms: break the door down, pry it open or find the keys. A try can fail, make noise that others hear, and break the tool.

## The mine, the power station and the lighthouse

Rough versions, one of each on each island. They are found and walked through like the hospital, and use its walls, doors, furniture and music for now.

- Six rooms each, with a plan of its own. Food, a torch or an axe in the mine, tools in the power station, binoculars and food in the lighthouse.
- Things to read in most rooms: 6 to 10 of 19 to 23 texts in each run.
- One text in each of the four large places gives a digit of the code of the collars and its position, different every run (#60). The list under J sums up the digits found in their positions, and the places read of (#13).
- The tool for the collars lies in the power station. With it, chosen in the bag, the player enters four digits on their own collar or a companion's: the digits they have read are filled in, a missing one can be guessed, two wrong tries warn and the third detonates.
- Others come to lie in wait or to look around, but only the hospital draws those who are hurt.
- The areas of all four large places stay open on days 1 to 5.

## The harbour

A rough version (#93), without a look of its own. It borrows that of the power station.

- Four soldiers with rifles hold it. By day they stand at their posts, at night they walk rounds that can be watched from the dunes in front.
- Someone alone can slip through the store and the boat shed to the quay. A group can too, at more risk, or attack the soldiers.
- Whoever is spotted is shot at until they are out of sight or out of the harbour. Other contestants only go in as companions.
- A boat lies at the quay. With the battery from the power station and the fuel from the harbour, the player leaves in 10 minutes, with up to two companions
  whose collars are open. That ends the run as an escape. With a live collar of their own it kills them at sea.
- On screen: the soldiers the player sees are blue marks in the plan, with a number if there are several. Those in the same room stand in the
  picture. F watches for 10 minutes, K attacks one, and U at the quay opens the boat, to choose who comes. A live collar is asked about first.
  An alarm turns the top line red.

## Other people

- Everyone is one of nine kinds of people (the bases, such as protector, hothead or pacifist), with four traits, and up to two things from their past
  that make them differ. What they live through changes the traits too: for good in ordinary people, for two days in the others.
  How it ended decides which way: whoever fights off an attack grows bolder, whoever gives in or runs grows timid (#170). They have a value, feelings about others, and one of seven goals, which drives some more
  than others (#171). Killers have no goal. Nobody starts out to recover something yet (#174), and those who want to stop the killing only hide so far (#173). About five per run refuse to kill. Every decision
  reads the four traits, and a few read honesty. They live by the same rules as you, on screen or not.
- About a third know someone else on the island. People look for each other, travel together, share food, argue, steal and part.
- **Meeting someone:** you or they may notice first. Watch, hide, slip away, sneak past, approach, talk or attack. Startling someone has its risks.
- **Talking:** conversations with choices. Ask for names, news or food, ask someone to join you, or promise to find somebody for them.
- **Companions** travel with you, fight beside you as they see fit, and can be talked to at any time.
  You see them beside you, and lying down when they sleep. Walking away from a sleeper asks whether to wake them, wait or leave them, and whoever
  wakes up alone holds it against you (#134).
- **Fights** in turns, up to three against three: strike, change weapon, protect someone, hold back, ask for peace, or run, with better odds after each failed try.
- **Guns** mostly miss and hit terribly. They are loud and need scarce ammunition. Being shot is told in words of its own (#61).
- **Threats:** demand food or a weapon. They may give in, refuse, run, attack, or call your bluff.
  Desperate people threaten you too (#6, #71). Give in, refuse, call the bluff, attack, run, or analyse them first. An empty gun shows in how they
  speak, and giving in is a gamble. Still rarer than intended.
  Whoever fought off an attack or a threat is more aggressive, and so readier to attack without a word (#82, #170).
  So is whoever saw violence with a companion near. Those who gave in, ran or saw it alone are less so (#88, #170).
- **Betrayal:** you can turn on a companion, awake or asleep, and the others may work out who it was. Companions can plan the same against you.
  They hint at it first, and you get one chance to change their mind (#56).
- **Killers:** one to three people whom everyone knows, and who hunt all the others. They sleep half as long as others and recover twice as fast.
- **Revenge:** those you hurt, or whose companion you killed, may come looking for you. Others warn you, and you can try to talk the hunter down. If they leave without an answer, they come back once more and settle it.

## Tools for development

- Every run is recorded, and any moment can be recreated: `doc/replays.md`. `npm run replay -- <file> --explain <name>` says
  what made someone as they are (#87).
- A few people on a patch of land, from a JSON file, to see what they do and why: `npm run event -- <file>.json --hours 12`, in `doc/events.md` (#167).
  It says whether it is the start, the middle or the end of a run (#191).
- `npm run workshop`: a page with a form for the people beside the game, to design them and watch them (#168).
- `?debug` lists 103 situations to start in, sorted by action and location (#63).
- `npm run simulate` plays runs without a player and prints figures. `npm run playtest` plays with scripted players, records the runs and flags odd
  moments (#62): `doc/playtesting.md`.
- `npm run check` finds type errors, lint problems and unused code. GitHub runs it with the tests on pull requests.

## Not there yet

Described in the design or in an issue, but not in the game:

| What | Where |
|---|---|
| Other people threatening each other | #72 |
| Dark rooms in the hospital, and the generator | #79, then #12 |
| Someone coming in while you search a house: hearing them, hiding, leaving | #35 |
| Signs in houses of who was there before | #29 |
| The full story of a run after it ends | #32, #33 |
| Playing recordings back in the game | #34 |
| Music for fights. Sound effects are only an idea | #27, #48 |
| At the harbour: a look of its own, and an icon on the map. A look of their own for the mine, power station and lighthouse, and what they lead to: the view from the lighthouse | design, "The trail and the large places" and "Escape" |
| Getting into the starting building again | design, "The starting building" |
| Lying about a death, and sanity | design, "Lying" and "Combat", #36 |
| Knocking someone out instead of killing them | design, "Combat" |
| Choosing who you are: the player is always the same person | no issue yet |
| A use for the binoculars, torch, rope and whistle | no issue yet |

Known to be off balance: too many people are still alive at the end of day 7, about 15 where the target is 10 (#4).

## Keeping this page true

Whoever builds something that a player or contributor would notice updates this page in the same pull request: add it above, and take it out of the table.
