/** Every tunable number in the sim. Values marked "placeholder" are not in doc/design.md. */
export const CONFIG = {
  time: {
    /** One tick is one second, so a single step (1/8 hour) is a whole number of ticks. */
    ticksPerHour: 3600,
    hoursPerDay: 24,
  },
  actions: {
    restHours: 1,
  },
  contestant: {
    /** Placeholder: same for everyone until stat and age assignment is designed. */
    maxHealth: 100,
    /** Placeholder: neutral value for every stat. */
    stat: 5,
  },
} as const;
