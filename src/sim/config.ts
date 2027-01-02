import { betrayal } from './config/betrayal.ts';
import { actions, contestant, forage, hunger, injury, medicine, perception, rest, sleep } from './config/body.ts';
import { bases, formulas, modifiers } from './config/characters.ts';
import { contact, encounters, goals } from './config/encounters.ts';
import { experiences } from './config/experiences.ts';
import { harbour } from './config/harbour.ts';
import { killers } from './config/killers.ts';
import { lighthouse, mine, powerStation } from './config/large-places.ts';
import { locks } from './config/locks.ts';
import { npc, social, visits } from './config/npc.ts';
import { cast, character, lives } from './config/people.ts';
import { ownGoals } from './config/own-goals.ts';
import { revenge } from './config/revenge.ts';
import { replay, scenarios, smallScene } from './config/tools.ts';
import { threats } from './config/threats.ts';
import { fighting, violence } from './config/violence.ts';
import { collar, graves, hospital, items, locations, map, run, scan, sites, start, time, zones } from './config/world.ts';

/** Every tunable number in the sim. Values marked "placeholder" are not in doc/design.md. */
export const CONFIG = {
  time, // world.ts: ticks, and the hours of dawn and dusk
  run, // world.ts: how many days a run lasts
  start, // world.ts: leaving the base, and what everyone leaves with
  items, // world.ts: chances of each item
  zones, // world.ts: how much closes on each day
  actions, // body.ts: walking speed, and how long actions take
  injury, // body.ts: how being hurt slows people down
  locations, // world.ts: searching places
  hospital, // world.ts: the hospital, and chases through it
  mine, // large-places.ts: what is in the mine
  powerStation, // large-places.ts: what is in the power station
  lighthouse, // large-places.ts: what is in the lighthouse
  harbour, // harbour.ts: what is in the harbour, and its soldiers
  locks, // locks.ts: locked rooms of large places, breaking in, and who hears it
  scan, // world.ts: finding hidden sites from a distance
  forage, // body.ts: food in the wild
  rest, // body.ts: health from resting
  medicine, // body.ts: what bandages and medicine kits do
  sleep, // body.ts: sleep, tiredness and collapsing
  hunger, // body.ts: how long food lasts, and starving
  perception, // body.ts: how well people notice things
  map, // world.ts: size and shape of the island
  sites, // world.ts: how many sites there are, and what is in them
  collar, // world.ts: opening a collar with the code
  graves, // world.ts: seeing where people died
  cast, // people.ts: who takes part, with ages and ties
  contact, // encounters.ts: noticing people nearby
  encounters, // encounters.ts: encounters of the player, and conversations
  goals, // encounters.ts: what the player takes on for others
  fighting, // violence.ts: the rules of a fight
  betrayal, // betrayal.ts: planning to kill a sleeping companion, doing it, and being suspected of it
  violence, // violence.ts: how NPCs decide to attack, stop or accept a truce
  bases, // characters.ts: the kinds of people there are, with their traits and goals
  modifiers, // characters.ts: what makes people differ from their base
  formulas, // characters.ts: what follows from the traits
  ownGoals, // own-goals.ts: what each goal of an NPC does to their decisions
  character, // people.ts: values, first impressions and goals of NPCs
  experiences, // experiences.ts: what each kind does to feelings, hope and character, and how it fades
  lives, // people.ts: what people go through by themselves
  revenge, // revenge.ts: taking up revenge, hunting, and how it ends
  killers, // killers.ts: how many there are, their weapons, and when they back down
  threats, // threats.ts: demanding things, who gives in, and calling the bluff
  social, // npc.ts: how NPCs decide about each other
  npc, // npc.ts: how NPCs behave otherwise
  visits, // npc.ts: why NPCs go to large places, and how long they stay
  contestant, // body.ts: the player, and stats and health to start with
  scenarios, // tools.ts: the debug scenarios
  smallScene, // tools.ts: the land of a scene that has none of its own, and the stages of a run
  replay, // tools.ts: limits on replay files
} as const;
