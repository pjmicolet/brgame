/** Placeholder: the killers, who seek people out from the start. */
export const killers = {
  /** Off, everyone is as they would be without killers. */
  isOn: true,
  /** How many there are, as weights that add up to 100. */
  number: [
    { type: 1, weight: 35 },
    { type: 2, weight: 45 },
    { type: 3, weight: 20 },
  ],
  weapons: [
    { type: 'pistol', weight: 25 },
    { type: 'automatic', weight: 10 },
    { type: 'axe', weight: 20 },
    { type: 'sickle', weight: 25 },
    { type: 'crossbow', weight: 20 },
  ],
  fighting: 9,
  maxHealth: { min: 150, max: 160 },
  bold: 90,
  /** For so long after the start they keep away from everyone and look for food. */
  cautiousHours: 6,
  /** They want to seem stronger by this many doublings. Each companion of the other who is awake calls for so many more. */
  leastEdge: 0.6,
  /** Someone asleep calls for so many fewer. */
  asleep: 2,
  perCompanion: 1.2,
  /** Below this share of full health they break off a fight, start none, and rest. */
  breakOffPercent: 75,
  /** Placeholder: what an hour of sleep or rest does for them, as a multiple of what it does for others. They sleep that much shorter. */
  recovery: 2,
  /** Towards running after someone, on top of `fighting.chase.weigh`. */
  chase: 60,
  /** Towards taking alarm, for whoever is spoken to by one. */
  alarm: 60,
} as const;
