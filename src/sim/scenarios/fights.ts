import { CONFIG } from '../config.ts';
import { playerIn } from '../staging/basics.ts';
import type { Company } from '../staging/companions.ts';
import { KILLER, LOYAL, TIMID, WANTS_NOTHING } from './characters.ts';
import { attacks } from './dispositions.ts';
import { encounter, seenFirst, type Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;
const { unhurtFrom, hurtFrom, badlyHurtFrom } = CONFIG.encounters.looks;

/** They attack, but the player has seen it coming and moves first. */
const fight = (label: string, healthPercent: number): Scenario =>
  encounter(label, RULES.dayHours, {
    healthPercent,
    playerNeeds: 'knife',
    strangerHas: WANTS_NOTHING,
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
    characters: [KILLER],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === false,
  });

/** They attack, and each side has companions. Nobody has done anything yet. */
const groupFight = (label: string, company: Company): Scenario => ({
  ...encounter(label, RULES.dayHours, {
    healthPercent: 100,
    playerNeeds: 'knife',
    strangerHas: WANTS_NOTHING,
    company,
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
    characters: [KILLER],
    isRight: ({ encounter, playerId }) => encounter?.fight?.isSurprise === false && encounter.fight.between[1] === playerId,
  }),
  needs: 2 + company.player.length + company.stranger.length,
});

export const FIGHTS = {
  /** They have struck already, and it was a critical blow. */
  ambushed: encounter('Ambushed', RULES.dayHours, {
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
    characters: [KILLER],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === true && encounter.fight.harm !== undefined,
  }),
  'fight-unhurt': fight('Fight: unhurt', 100),
  'fight-hurt': fight('Fight: hurt', (unhurtFrom + hurtFrom) / 2),
  'fight-badly-hurt': fight('Fight: badly hurt', (hurtFrom + badlyHurtFrom) / 2),
  'fight-barely-standing': fight('Fight: barely standing', badlyHurtFrom / 2),
  'killer-met': encounter('Killer: face to face', RULES.dayHours, {
    isKiller: true,
    playerNeeds: 'pistol',
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
    characters: [],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === false,
  }),
  'killer-seen-first': seenFirst('Killer: has not seen you', RULES.dayHours, { isKiller: true, strangerDoes: { type: 'rest' } }),
  'attacked-asleep': encounter(
    'Attacked in your sleep',
    RULES.asleepHours,
    {
      sleptHours: RULES.sleptHours,
      suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
      characters: [KILLER],
      isRight: ({ encounter }) => encounter?.fight?.isSurprise === true,
    },
    RULES.asleepHours - RULES.sleptHours,
  ),
  'fight-with-companion': groupFight('Fight: two on one', { player: [LOYAL], stranger: [] }),
  'fight-two-each': groupFight('Fight: two on two', { player: [LOYAL], stranger: [KILLER] }),
  'fight-three-each': groupFight('Fight: three on three', { player: [LOYAL, LOYAL], stranger: [KILLER, KILLER] }),
  'fight-timid-companion': groupFight('Fight: timid companion', { player: [TIMID], stranger: [] }),
  /** The companion sees them coming, so the player is awake before the first blow. */
  'attacked-guarded': {
    ...encounter(
      'Attacked asleep, guarded',
      RULES.asleepHours,
      {
        sleptHours: RULES.sleptHours,
        healthPercent: 100,
        playerNeeds: 'knife',
        company: { player: [LOYAL], stranger: [] },
        suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
        characters: [KILLER],
        isRight: ({ encounter, playerId }) => encounter?.fight?.isSurprise === false && encounter.fight.between[1] === playerId,
      },
      RULES.asleepHours - RULES.sleptHours,
    ),
    needs: 3,
  },
} satisfies Record<string, Scenario>;
