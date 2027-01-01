/** Placeholder: killing a companion in their sleep, and what the others make of it. */
export const betrayal = {
  /** Whether NPCs come to plan it as well. */
  isOn: true,
  /** Chance that someone asleep nearby is woken by it. A gunshot or a fight always wakes them. */
  wakePercent: 25,
  /** How close someone who wakes up has to be to find the body. */
  bodyNearSteps: 3,
  /** How many times over they suspect someone who was there, if that was the only one, one of two, or one of more. */
  suspicionTimes: [3, 2, 1],
  /** Whether an NPC plans it. Feelings, goals, ties and hunger count as in `violence.attack`. */
  plot: {
    reluctance: -110,
    /** What the days running out add, in even steps from no pressure to all of it, for someone ordinary. */
    byPressure: [0, 0, 0, 10, 40, 60, 80],
    /** For each person fewer than this who is still alive. It moves the determined as well, who hardly feel the days running out. */
    fewLeft: { below: 40, each: 8 },
    empathyPercent: -80,
    aggressionPercent: 35,
    determinismPercent: -10,
    temptationPercent: 60,
    /** Those who refuse to kill never plan it. */
    values: { family: -5, fairness: -18, 'own-life': 25 },
  },
  /**
   * They give it up if they have come to like the other this much more since, in points as above. The ruthless
   * take more. Fear of the other counts as well, by as much as they are short of full aggression.
   */
  softened: { by: 3.5, empathyPercent: -4.5, determinismPercent: -1, temptationPercent: 2.5, fearPercent: 60 },
  /** From this much pressure on, they may plan it once more against someone they had given it up for. */
  lastResortFrom: 5 / 6,
  /** How long they give nothing away after the player asked what is wrong. */
  cageyHours: 24,
  /** From the plan to the deed at least, and from a hint to the deed. */
  planHours: 6,
  warningHours: 1,
  hints: { most: 3, everyHours: 3 },
  /** The determined stay afterwards and say nothing. The rest slip away. */
  staysFromDeterminism: 50,
} as const;
