# Guns, betrayal and threats

**Done when:** the player can kill a sleeping companion and live with what the others make of it, guns miss a lot and hit terribly, and
people can be made to hand over food or weapons.

Asked for by the user on 29 December 2026. See "Guns", "Turning on companions" and "Threatening" in the design. Rough first, no balancing.

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| G1 (done) | sim | `gun` becomes `pistol`, new `automatic`; chance of a critical hit per weapon; bursts | - | Over many shots by ordinary people most miss and most hits are critical; one turn never kills someone healthy; NPCs value guns by what they really do; a burst uses up three shots |
| B1 (done) | sim | Attacking companions, awake or asleep; who wakes; witnesses and suspicion; debug scenarios | G1 | A sleeping companion can be killed with a blade in one blow, and often is; others may sleep through it; those left become wary, for a recorded reason, and some leave or attack; the player can end a run as sole survivor by it |
| B2 (done) | sim | Companions who kill the player or each other in their sleep, with true hints beforehand; debug scenario | B1 | It happens in some runs and mostly late; it always has a recorded reason and at least one hint that the player could have seen or heard; a loyal companion awake makes it rarer |
| G2 (done) | sim | Ammunition: found in caches, a few houses and on the dead; loading a gun | G1 | It is scarce; an empty gun can be fired again; NPCs load theirs too |
| T1 (done) | sim | Demanding food or a weapon, the hint beforehand, the four reactions, calling the bluff, what is remembered; debug scenarios | B1 | The same person gives in to a gun and not to a pot lid, more often to three people than to one; an empty gun works until someone calls the bluff; firing a round uses it up and convinces most; they never hand over what they don't have |
| K1 (done) | sim | One to three killers per run, known to everyone; debug scenario | G1 | They seek people out and kill several per run between them; they never join and never accept a truce; the player can tell who they are; they can be killed |
| U1a (done) | ui | Attacking a companion with a question first and a choice of weapon, loading guns, bursts, the automatic's drawing, being killed asleep, the full story of all that | the rest | Each can be done with keyboard and mouse, and what happened is told in words |
| U1b (done) | ui | Threatening and the bluff with the hint beforehand; the killers pointed out at the start, their look, and what is known of them | U1a | The same |
| X1 (done) | tuner | Number alive by day, causes of death, kills by the killers, betrayals, runs won | the rest | Figures reported to the Game Designer |

Order: G1, B1, K1, T1, G2, B2, U1a, U1b, X1. All sim tasks touch the same files, so one at a time.
