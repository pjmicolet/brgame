# Basic idea

Develop a game in the vein of battle royal. Not the BR types of games like PUBG or Fortnite but
instead a game that mimics trying to survive BR.

# Design Ideas

## Basics

Fundamentally the game should have two modes: navigating the map and turn based combat.
The map is procedurally generated, with a set of terrains, set of abandonned lots and also
set of weapon caches/food sources etc.
The goal is to survive the preset number of days. Each day a set of tiles on the map are designated
kill zones, stay in there when they're confirmed the game is over.
The zones are redefined each day.
We should assign maybe 50 players, they're all NPCs except the player. We want to keep
the density small enough that encountering someone feels scary, but not empty enough that
it's hard to find people.
If there's more than one person left, everyone dies.

## Navigation

There should be two ways to see the map, one is basically the different zones, think a global map view.
Then we have a more localized view of your quadrant, let's assume for now we have an island.
Finally we should have a POV so you can scan for things in the area. Each tile should be predefined so that we can procedurally recreate them later.

Depending ont he health of the player we should allow for different amount of actions before the day ends, the clock should be defined by number of actions.
Assume that day / night are available to the player to navigate. Assume other NPCs are able to move day or night, you my even find them sleeping.

## Combat

Turn based, old school JRPG style. Can use items, can try to flee, but another aspect is you can try and convince them to join you, similar to Persona.
We can flesh this convincing mechanism later.

Winning the combat can be done in two ways, incapacitate or kill, incapcitate simply allows you to avoid killing (maybe insert some sanity aspect to this), kill lets you loot.
The combat should happen when you're trying to navigate, or between actions (say you're looking for something)

## Player Stats

Characters should be able to assign different stats at the start, I don't think we shouold assign experience during combat.
Stats should be around conversation, fighting, survival (finding / foraging), maybe even some age related htings (younger means healthier but less likely to have stronger skills but maybe stronger in general).
Most of how you survive really should depend on what you've gained and if you've convinced people.

# UI

This should be a 2D game, 16bit pixels. The game should look like a mix of Dragon Quest and Final Fantasy of the time.
Specifically, I want the combat to be in the dragon quest style, where you don't see your character.

# Claude

We need to develop a harness to use claude effectively. There should be a split between who can talk to me and who develops the code.

## Game Designer (Orchestrator)

The only agent who should talk to me is a game designer, it's responsible for working with me on designing the game and delegating to the agents to develop it.
The game designer should then break up tasks to give the different agents who are doing the dev work.

## Coders

This can be defined with the game designer as to how many we need.

## Artists

Discuss this later
