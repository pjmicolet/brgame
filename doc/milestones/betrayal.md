# Guns, betrayal and threats

**Done when:** the player can kill a sleeping companion and live with what the others make of it, guns miss a lot and hit terribly, and
people can be made to hand over food or weapons.

Asked for by the user on 29 December 2026. See "Guns", "Turning on companions" and "Threatening" in the design. Rough first, no balancing.

| # | Owner | Task | Depends on | Acceptance |
|---|---|---|---|---|
| G1 | sim | `gun` becomes `pistol`, new `automatic`; chance of a critical hit per weapon; bursts | - | Over many shots by ordinary people most miss and most hits are critical; one turn never kills someone healthy; NPCs value guns by what they really do; a burst uses up three shots |
| B1 | sim | Attacking companions, awake or asleep; who wakes; witnesses and suspicion; debug scenarios | G1 | A sleeping companion can be killed with a blade in one blow, and often is; others may sleep through it; those left become wary, for a recorded reason, and some leave or attack; the player can end a run as sole survivor by it |
| T1 | sim | Demanding food or a weapon, the hint beforehand, the four reactions, what is remembered; debug scenarios | B1 | The same person gives in to a gun and not to a pot lid, more often to three people than to one; an empty gun works as well; they never hand over what they don't have |
| U1 | ui | All three on screen: both guns, attacking a companion with a question first, threatening | T1 | Each can be done with keyboard and mouse, and what happened is told in words |
