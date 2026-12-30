# Revenge

**Done when:** someone the player hurt, or whose companion they killed, comes looking for them, and the player can hear of it, meet
them and see it end.

Agreed with the user on 29 December 2026. See "Revenge" in the design. Comes after H1b and before H2 in `hospital.md`. Rough first.

What exists: the goal `score`, taken up by the bold after a theft or a companion's death (`rethinkGoal` in `src/sim/lives.ts`).
They only stop avoiding the person and never search for them. Being hurt doesn't trigger it.

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| V1 (done) | sim | Healing sleep, only for someone who isn't hungry | H1b | Someone badly hurt can recover over some nights; sleeping hungry heals nothing |
| V2 (done) | sim | Taking up revenge after being hurt or losing a companion; recovering and preparing; searching by direction when far and by asking when near; giving up. Debug scenarios for a hunter far away, near, and at the door | V1 | The direction is never more exact than one of four, and is not used within 2 quadrants; only those who know the culprit hunt; every step has a recorded reason; a hunter often finds who they look for |
| V3 (done) | sim | Words: others warn the player, the hunter says what was done to them, talking them down | V2 | Every warning is true; peace is possible but hard |
| V3b (done) | sim | People who were asked about the player call out a warning when they notice them, without a full conversation | V3 | Of the players whose hunter asked someone, a fair share is warned before being found |
| V4 (done) | ui | Show the warnings and the reunion | V3 | The player recognises who it is and why they came |
| V5 | tuner | How often hunts start, find their target and how they end, for the player and between others | V2 | Figures reported to the Game Designer |
