import { CONFIG } from '../config.ts';
import type { Rng } from '../rng.ts';
import { campWithCompanions, outliveAllBut } from '../staging/companions.ts';
import { standOutside } from '../staging/places.ts';
import { campWithPlotter } from '../staging/plotters.ts';
import type { DraftState } from '../types.ts';
import type { Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;

const outside = (draft: DraftState, rng: Rng): DraftState => {
  standOutside(draft, rng);
  return draft;
};

export const NIGHTS = {
  'companions-asleep': {
    label: 'Two companions asleep',
    hours: RULES.asleepHours,
    set: (draft, rng) => campWithCompanions(draft, rng, 2),
    needs: 8,
  },
  'companion-plans-it': {
    label: 'A companion plans it',
    hours: RULES.plotter.eveningHours,
    set: (draft, rng) => campWithPlotter(draft, rng, RULES.plotter.plansAgo, 0),
    needs: 2,
  },
  'companion-strikes': {
    label: 'Sleep, and be attacked',
    hours: RULES.asleepHours,
    set: (draft, rng) => campWithPlotter(draft, rng, RULES.plotter.struckPlansAgo, RULES.plotter.struckHintAgo),
    needs: 2,
  },
  'companion-last': {
    label: 'The last one, asleep',
    hours: RULES.asleepHours,
    set: (draft, rng) => outliveAllBut(campWithCompanions(draft, rng, 1)),
    needs: 8,
  },
  night: { label: 'Night, outdoors', hours: RULES.nightHours, set: outside },
  'before-dawn': {
    label: 'Just before dawn',
    hours: CONFIG.time.hoursPerDay - RULES.beforeDawnMinutes / 60,
    awakeHours: RULES.beforeDawnAwakeHours,
    set: outside,
  },
} satisfies Record<string, Scenario>;
