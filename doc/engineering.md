# Engineering decisions

How the game is built, and why: decisions that outlive one task. What the game does is in `design.md`, what is in which file in `code-map.md`.
Each entry gives the decision, the reason, and what was turned down. Correct an entry when it changes, rather than adding a second one.

## How work is planned

**Design, engineering and building are separate** (the user, 1 January 2027). The designer settles what and why, the engineer how and in which tasks, and building
starts from those tasks. The user approves the engineer's breakdown, and that covers building and merging all of it, up to the points where they play.

**The order of tasks is stored as links between GitHub issues** (sub-issues, and "blocked by"), not in text, so that a program can read it. A point where the user
plays is an issue that blocks what comes after. Turned down: a line `Needs: #n` in the issue, which nothing would check.

## Characters

Agreed with the user on 1 January 2027, for alpha 2. What the parts are is in `design.md`, "How a character is built".

**Decisions read the four traits directly.** The six old traits are not kept as values worked out from the four. Their weights are multiplied out into weights
on the four, and rebalanced where needed. Turned down: keeping the six in between, which needs no rebalancing. But "generous", "honest" and "trusting" would mostly
be three names for empathy, and a change to one formula would shift every decision that reads it, so tuning gets harder each time. A characteristic exists only where
a modifier must change it alone: for now only honesty, for the liar who can be kind. During the change, the old names stay readable until the last decision is converted.

**A modifier is in force or gone.** It is stored with the person, with its cause and its end, and removed when they next think. So reading a trait needs no clock, the
result can be cached by the list, and the history has one moment at which it was lost. Turned down: gradual fading, which needs the time at every place that reads a
trait, and has no such moment.

**One system for what life does to people.** Modifiers replace the permanent shifts of traits and the score for hardening, and breaking replaces hope with its outlooks
(the user: completely). Turned down: keeping them beside it, as two systems would track how badly someone is doing and could contradict each other.
"Takes risks" and "seeks company" as answers to lost hope go without a replacement.

**A scene is plain data, on a map of full size.** For trying out people, a JSON file in the options of the game gives a patch of land, people and things. Everything else is
sea, which the rules know already, and a replay stores it with the options. Turned down: a map of variable size, as its size is built into the grid, the paths and the zones.

**The workshop is a web page beside the game** (the user: a development tool, never shipped, little time on it). It is only served in development, and its default is a grassy
field with one building. Turned down: menus inside the game, where every slider and text field would have to be drawn by hand.
