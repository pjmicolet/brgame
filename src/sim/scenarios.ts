import { createAmmunition } from './ammunition.ts';
import { CONFIG } from './config.ts';
import { canSay, newTalk, weighAsking } from './conversation.ts';
import { STRANGER } from './dialogue/stranger.ts';
import type { Line, Manner, Node } from './dialogue/types.ts';
import { weighAnswering, weighTalking } from './encounters.ts';
import type { Npc } from './factors.ts';
import { ROOMS } from './furniture.ts';
import { weighChasing } from './getaway.ts';
import { HOSPITAL_ROOMS } from './hospital.ts';
import { createItem } from './items.ts';
import { wantsToAsk, wantsWords } from './revenge.ts';
import { deriveRng, RNG_STREAM, type Rng } from './rng.ts';
import { wantsToWarn } from './warnings.ts';
import { weighJoining } from './social.ts';
import {
  buildUntilThereIs,
  hurtWithMedicine,
  letTimePass,
  meetStranger,
  playerIn,
  restockHospital,
  setHunter,
  standAtHospital,
  standByItem,
  standInRoom,
  standOutside,
  type Meeting,
} from './staging.ts';
import { campWithCompanions, outliveAllBut } from './staging-companions.ts';
import { standAmongGraves } from './staging-graves.ts';
import { campWithPlotter } from './staging-plotters.ts';
import { arm, faceDoubter, faceWithWeapon } from './staging-threats.ts';
import { enterAmongVisitors } from './staging-visitors.ts';
import { insistenceWith, mannerOf } from './facts.ts';
import { copyState, step, takeTurn } from './step.ts';
import type { Action, BuildingRoomKind, Contestant, DraftState, GameState, HospitalRoomKind, LootState, Traits } from './types.ts';
import { bestWeapon, weighAttacking } from './violence.ts';
import { walkFor } from './ways.ts';

/**
 * Situations to start in, for trying things out without playing towards them. To add one, add an
 * entry to `ALL`. It may only set up a state that ordinary play could have led to.
 */
interface Scenario {
  /** For a menu. */
  label: string;
  /** Hours that the others have been out by then. Less than a day. */
  hours: number;
  /** Since the player last slept, if not since the start. */
  awakeHours?: number;
  /** Changes to the island before anyone sets out. */
  prepare?: (draft: DraftState, rng: Rng) => void;
  /** Put the player in place. It is their turn when this is done. */
  set: (draft: DraftState, rng: Rng) => DraftState;
  /** What the player has done since. */
  then?: (state: GameState) => GameState;
  /** How many contestants it takes at least, the player included. One if left out. */
  needs?: number;
}

const RULES = CONFIG.scenarios;

const TRUSTING: Traits = { loyal: 70, generous: 85, bold: 50, calm: 75, trusting: 95, honest: 90 };
const FEARFUL: Traits = { loyal: 40, generous: 35, bold: 15, calm: 15, trusting: 5, honest: 40 };
const RUTHLESS: Traits = { loyal: 20, generous: 5, bold: 95, calm: 60, trusting: 5, honest: 10 };

const KILLER = { traits: RUTHLESS, value: 'own-life', goal: { kind: 'survive', target: null } } as const;
/** From someone who would attack almost anyone to someone who only just would. */
const AGGRESSIVE = [5, 30, 60, 90].flatMap((generous) =>
  Array.from({ length: 19 }, (_, i) => ({
    traits: { ...RUTHLESS, generous, bold: 95 - 5 * i },
    value: 'family',
    goal: { kind: 'survive', target: null },
  }) as const),
);

/** Hard, but ready to talk. */
const TOUGH: Meeting['characters'] = [
  { traits: { loyal: 55, generous: 50, bold: 75, calm: 60, trusting: 42, honest: 70 }, value: 'own-life', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 55, generous: 60, bold: 60, calm: 70, trusting: 44, honest: 75 }, value: 'family', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 55, generous: 70, bold: 50, calm: 80, trusting: 44, honest: 80 }, value: 'fairness', goal: { kind: 'company', target: null } },
];
/** Not the kind to fight over a loaf of bread. */
const WEARY = { traits: { loyal: 50, generous: 50, bold: 30, calm: 40, trusting: 50, honest: 60 }, value: 'no-killing', goal: { kind: 'truth', target: null } } as const;
/** They talk to strangers, but would rather go their own way. */
const RESERVED: Meeting['characters'] = [
  { traits: { loyal: 50, generous: 50, bold: 45, calm: 75, trusting: 50, honest: 70 }, value: 'own-life', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 50, generous: 65, bold: 40, calm: 85, trusting: 60, honest: 70 }, value: 'no-killing', goal: { kind: 'truth', target: null } },
];

const attacks = (state: GameState, stranger: Npc, player: Contestant): boolean =>
  weighAttacking(state, stranger, player).isYes;
/** What decides whether someone is hostile, whatever the player happens to carry. */
const unarmed = (state: GameState): Contestant => ({ ...playerIn(state), items: [] });
const isPeaceful = (state: GameState, stranger: Npc): boolean =>
  !attacks(state, stranger, playerIn(state)) && !attacks(state, stranger, unarmed(state));
const talks = (state: GameState, stranger: Npc): boolean =>
  weighTalking(stranger, playerIn(state), state.time).isYes;
const joins = (state: GameState, stranger: Npc): boolean =>
  weighJoining(stranger, [playerIn(state)], state.time).isYes;

/** Both have noticed each other, and nobody has done anything yet. */
const isFaceOff = ({ encounter }: GameState): boolean => encounter?.stage === 'face-off' && !encounter.cameToTalk;

const encounter = (label: string, hours: number, meeting: Meeting, awakeHours?: number): Scenario => ({
  label,
  hours,
  ...(awakeHours !== undefined && { awakeHours }),
  needs: 2,
  set: (draft, rng) => meetStranger(draft, rng, meeting),
});

/** Someone would call out their warning as they meet. Here they keep it for later. */
function unsaid(state: GameState): GameState {
  const { called: _, ...met } = state.encounter as NonNullable<GameState['encounter']>;
  return { ...state, encounter: met, warnings: [], history: state.history.filter(({ type }) => type !== 'warned') };
}

/** They attack, but the player has seen it coming and moves first. */
const fight = (label: string, healthPercent: number): Scenario =>
  encounter(label, RULES.dayHours, {
    healthPercent,
    playerNeeds: 'knife',
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
    characters: [KILLER],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === false,
  });

/** The player comes across someone who has not noticed them. */
const seenFirst = (label: string, hours: number, meeting: Pick<Meeting, 'strangerDoes' | 'room' | 'isKiller'>): Scenario =>
  encounter(label, hours, {
    ...meeting,
    suits: () => true,
    characters: [],
    isRight: ({ encounter }) => encounter?.stage === 'spotted',
  });

/** Someone whom the player attacked and hurt earlier in the day, and who has come after them since. */
const hunted = (label: string, how: 'far' | 'near'): Scenario => ({
  label,
  hours: RULES.grudge.hours,
  needs: 2,
  set: (draft, rng) => setHunter(draft, rng, how, [KILLER]),
});

/** Bold enough to come after someone, and decent enough to talk first. */
const HONOURABLE: Meeting['characters'] = [
  { traits: { loyal: 60, generous: 75, bold: 75, calm: 75, trusting: 65, honest: 85 }, value: 'fairness', goal: { kind: 'truth', target: null } },
  { traits: { loyal: 60, generous: 75, bold: 90, calm: 85, trusting: 65, honest: 85 }, value: 'fairness', goal: { kind: 'truth', target: null } },
];

const LOYAL = { traits: { loyal: 90, generous: 50, bold: 70, calm: 65, trusting: 65, honest: 65 }, value: 'fairness', goal: { kind: 'company', target: null } } as const;
const TIMID = { traits: { loyal: 35, generous: 50, bold: 10, calm: 20, trusting: 55, honest: 50 }, value: 'own-life', goal: { kind: 'home', target: null } } as const;

/** Someone attacks the player deep inside the hospital, in a room with two doors. */
const attackedInHospital = (label: string): Scenario =>
  encounter(label, RULES.dayHours, {
    room: 'basement-corridor',
    healthPercent: 100,
    playerNeeds: 'knife',
    suits: (state, stranger) =>
      attacks(state, stranger, playerIn(state)) && weighChasing(state, stranger, playerIn(state), 1, true).isYes,
    characters: [KILLER, ...AGGRESSIVE],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === false,
  });

/** The player runs for the stairs, and whoever attacked them comes after them. */
function runAndBeChased(state: GameState): GameState {
  for (let i = 0; i < RULES.attempts; i++) {
    let attempt = play({ ...state, rng: deriveRng(state.seed, RNG_STREAM.scenarios, 3, i) }, { type: 'flee' });
    if (attempt.encounter) continue;
    for (const action of walkFor(attempt, { type: 'go', room: HOSPITAL_ROOMS.indexOf('stairs') })) {
      if (attempt.encounter === null) attempt = play(attempt, action);
    }
    const isChased = attempt.flights?.some(({ runner, pursuer }) => runner === state.playerId && pursuer !== null) ?? false;
    if (isChased && attempt.encounter === null) return attempt;
  }
  throw new Error(`Seed ${state.seed}: nobody came after the player`);
}

/** The player does something, and then everyone else has their turn. */
function play(state: GameState, action: Action): GameState {
  const result = step(state, action);
  if (!result.ok) throw new Error(`Seed ${state.seed}: ${JSON.stringify(action)} was rejected: ${result.reason}`);
  return result.state;
}

/** The same with companions. Nobody has done anything yet. */
const groupFight = (label: string, company: NonNullable<Meeting['company']>): Scenario => ({
  ...encounter(label, RULES.dayHours, {
    healthPercent: 100,
    playerNeeds: 'knife',
    company,
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)),
    characters: [KILLER],
    isRight: ({ encounter, playerId }) => encounter?.fight?.isSurprise === false && encounter.fight.between[1] === playerId,
  }),
  needs: 2 + company.player.length + company.stranger.length,
});

/** Someone the player is talking to already, who comes across in a certain way. */
const talk = (label: string, manner: Manner, characters: Meeting['characters'], needs = 2): Scenario => ({
  ...encounter(label, RULES.dayHours, {
    ...(manner === 'grieving' && { isMourning: true }),
    healthPercent: 100,
    suits: (state, stranger) =>
      isPeaceful(state, stranger) && talks(state, stranger) && mannerOf(stranger, state.time) === manner,
    characters,
    isRight: isFaceOff,
  }),
  needs,
  then: (state) => act(state, { type: 'talk' }),
});

/** Someone who is looking for a person they know. */
const seeker = (label: string, meeting: Pick<Meeting, 'seeks'> & Partial<Meeting>): Scenario => ({
  ...encounter(label, RULES.dayHours, {
    healthPercent: 100,
    suits: (state, stranger) => isPeaceful(state, stranger) && talks(state, stranger),
    characters: [
      { traits: { ...TRUSTING, loyal: 90 }, value: 'family', goal: { kind: 'company', target: null } },
      { traits: { ...TRUSTING, loyal: 90 }, value: 'no-killing', goal: { kind: 'company', target: null } },
    ],
    isRight: isFaceOff,
    ...meeting,
  }),
  needs: 3,
});

const act = (state: GameState, action: Action): GameState => {
  const result = takeTurn(state, state.playerId, action);
  if (!result.ok) throw new Error(`Seed ${state.seed}: ${JSON.stringify(action)} was rejected: ${result.reason}`);
  return result.state;
};

/** Ask whoever the player is talking to to come along, with the first line that does. */
function askAlong(state: GameState): GameState {
  const line = STRANGER.nodes[STRANGER.start] as Extract<Node, { lines: unknown }>;
  const ask = line.lines.find(({ id, to }) => typeof to !== 'string' && canSay(state, id)) as Line;
  return act(state, { type: 'say', line: ask.id });
}

const { unhurtFrom, hurtFrom, badlyHurtFrom } = CONFIG.encounters.looks;

const roomScenarios = Object.fromEntries(
  (Object.keys(ROOMS) as BuildingRoomKind[]).map((kind): [string, Scenario] => [
    `room-${kind}`,
    {
      label: `Room: ${kind.replace('-', ' ')}`,
      hours: RULES.dayHours,
      prepare: (draft, rng) => buildUntilThereIs(draft, rng, kind),
      set: (draft, rng) => {
        standInRoom(draft, rng, kind);
        return draft;
      },
    },
  ]),
) as Record<`room-${BuildingRoomKind}`, Scenario>;

const atHospital = (where: string, kind: HospitalRoomKind | null): Scenario => ({
  label: `Hospital: ${where}`,
  hours: RULES.dayHours,
  set: (draft, rng) => {
    standAtHospital(draft, rng, kind);
    return draft;
  },
});
/** Those whose whole name is too long for the menu. */
const SHORT: Partial<Record<HospitalRoomKind, string>> = {
  'operating-theatre': 'theatre',
  'basement-corridor': 'basement',
};
const atHospitalWith = (label: string, loot: LootState): Scenario => ({
  ...atHospital(label, 'entrance-hall'),
  prepare: (draft) => restockHospital(draft, loot),
});
const hospitalScenarios = {
  'hospital-outside': atHospital('outside', null),
  ...(Object.fromEntries(
    HOSPITAL_ROOMS.map((kind) => [`hospital-${kind}`, atHospital(SHORT[kind] ?? kind.replaceAll('-', ' '), kind)]),
  ) as Record<`hospital-${HospitalRoomKind}`, Scenario>),
  'hospital-full': atHospitalWith('full', 'full'),
  'hospital-partly': atHospitalWith('partly emptied', 'partly-emptied'),
  'hospital-stripped': atHospitalWith('stripped', 'stripped'),
};

const outside = (draft: DraftState, rng: Rng): DraftState => {
  standOutside(draft, rng);
  return draft;
};

const ALL = {
  'meet-friendly': encounter('Meet: friendly', RULES.dayHours, {
    suits: (state, stranger) =>
      isPeaceful(state, stranger) &&
      talks(state, stranger) &&
      joins(state, stranger) &&
      weighAnswering(stranger, playerIn(state), 'name', state.time).isYes,
    characters: [{ traits: TRUSTING, value: 'fairness', goal: { kind: 'company', target: null } }],
    isRight: isFaceOff,
  }),
  'meet-wary': encounter('Meet: wary', RULES.dayHours, {
    strangerNeeds: 'tinned-food',
    suits: (state, stranger) =>
      isPeaceful(state, stranger) && !talks(state, stranger) && !joins(state, stranger),
    characters: [{ traits: FEARFUL, value: 'no-killing', goal: { kind: 'survive', target: null } }],
    isRight: isFaceOff,
  }),
  /**
   * Someone hostile attacks as soon as they notice the player, unless they think they would lose.
   * This one would attack the player, if it were not for the pistol.
   */
  'meet-hostile': encounter('Meet: hostile, armed', RULES.dayHours, {
    healthPercent: 100,
    strangerNeeds: 'knife',
    playerNeeds: 'pistol',
    suits: (state, stranger) =>
      bestWeapon(stranger) !== null &&
      attacks(state, stranger, unarmed(state)) &&
      !attacks(state, stranger, playerIn(state)),
    characters: AGGRESSIVE,
    isRight: isFaceOff,
  }),
  'meet-unaware': seenFirst('Meet: has not seen you', RULES.dayHours, { strangerDoes: { type: 'rest' } }),
  'seen-first-outdoors': seenFirst('Seen first: outdoors', RULES.dayHours, { strangerDoes: { type: 'scan' } }),
  'seen-first-hospital': seenFirst('Seen first: hospital', RULES.dayHours, { strangerDoes: { type: 'rest' }, room: 'stairs' }),
  'seen-first-asleep': seenFirst('Seen first: asleep', RULES.asleepHours, { strangerDoes: { type: 'sleep', hours: CONFIG.sleep.collapseHours } }),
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
  'meet-seeker': seeker('Meet: looking for someone', { seeks: RULES.soughtFar }),
  'meet-refused': encounter('Meet: said no a while ago', RULES.dayHours, {
    healthPercent: 100,
    hasRefused: true,
    suits: (state, stranger) =>
      isPeaceful(state, stranger) && talks(state, stranger) && insistenceWith(state, stranger.id).isInsisting,
    characters: [...RESERVED, ...TOUGH],
    isRight: isFaceOff,
  }),
  'meet-with-news': seeker('Meet: with bad news', { seeks: null }),
  'with-seeker': {
    ...seeker('Companion on a search', {
      seeks: RULES.soughtNear,
      suits: (state, stranger) =>
        isPeaceful(state, stranger) &&
        talks(state, stranger) &&
        // Taking an interest in whom they look for makes up for the rest.
        weighAsking(state, stranger, newTalk('stranger')).score >= RULES.nearlyJoins,
    }),
    then: (state) =>
      ['just-talk', 'ask-goal', 'offer-help', 'take-favour', 'look-together'].reduce(
        (now, line) => act(now, { type: 'say', line }),
        act(state, { type: 'talk' }),
      ),
  },
  'talk-frightened': talk('Talk: frightened', 'frightened', [
    { traits: { loyal: 60, generous: 55, bold: 25, calm: 25, trusting: 70, honest: 60 }, value: 'no-killing', goal: { kind: 'home', target: null } },
    { traits: { loyal: 60, generous: 55, bold: 30, calm: 40, trusting: 90, honest: 60 }, value: 'no-killing', goal: { kind: 'company', target: null } },
  ]),
  'talk-friendly': talk('Talk: friendly', 'friendly', [
    { traits: { ...TRUSTING, trusting: 80 }, value: 'fairness', goal: { kind: 'company', target: null } },
  ]),
  // Those further down are less likely to attack, or more likely to talk.
  'talk-hard': talk('Talk: hard', 'hard', TOUGH),
  'talk-grieving': talk(
    'Talk: grieving',
    'grieving',
    [
      { traits: { loyal: 70, generous: 55, bold: 50, calm: 50, trusting: 65, honest: 65 }, value: 'family', goal: { kind: 'home', target: null } },
      { traits: { loyal: 70, generous: 70, bold: 50, calm: 50, trusting: 90, honest: 65 }, value: 'no-killing', goal: { kind: 'truth', target: null } },
    ],
    3,
  ),
  'with-companion': {
    ...encounter('With a companion', RULES.dayHours, {
      suits: (state, stranger) =>
        isPeaceful(state, stranger) && talks(state, stranger) && weighAsking(state, stranger, newTalk('stranger')).isYes,
      characters: [{ traits: { ...TRUSTING, loyal: 90 }, value: 'fairness', goal: { kind: 'company', target: null } }],
      isRight: isFaceOff,
    }),
    then: (state) => askAlong(act(state, { type: 'talk' })),
  },
  ...roomScenarios,
  ...hospitalScenarios,
  medicine: {
    label: 'Hurt, with medicine',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      hurtWithMedicine(draft);
      return outside(draft, rng);
    },
  },
  radar: {
    label: 'Radar',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      standByItem(draft, rng, createItem('radar'));
      return draft;
    },
  },
  'ammunition-found': {
    label: 'Ammunition found',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      arm(draft, { ...createItem('pistol'), shots: 0 });
      standByItem(draft, rng, createAmmunition(CONFIG.sites.ammunition.rounds.max));
      return draft;
    },
  },
  graves: { label: 'Graves', hours: RULES.dayHours, needs: 6, set: standAmongGraves },
  'hospital-attacked': attackedInHospital('Hospital: attacked'),
  'hospital-chased': { ...attackedInHospital('Hospital: chased'), then: runAndBeChased },
  'hospital-companion': {
    ...encounter('Hospital: companion', RULES.dayHours, {
      room: 'entrance-hall',
      suits: (state, stranger) =>
        isPeaceful(state, stranger) && talks(state, stranger) && weighAsking(state, stranger, newTalk('stranger')).isYes,
      characters: [{ traits: { ...TRUSTING, loyal: 90 }, value: 'fairness', goal: { kind: 'company', target: null } }],
      isRight: isFaceOff,
    }),
    then: (state) => askAlong(act(state, { type: 'talk' })),
  },
  /** Someone who will not talk makes off by one of the doors. */
  'hospital-pursuit': {
    ...encounter('Hospital: they run', RULES.dayHours, {
      room: 'stairs',
      strangerNeeds: 'tinned-food',
      suits: (state, stranger) => isPeaceful(state, stranger) && !talks(state, stranger) && !joins(state, stranger),
      characters: [{ traits: FEARFUL, value: 'no-killing', goal: { kind: 'survive', target: null } }],
      isRight: isFaceOff,
    }),
    then: (state) => act(state, { type: 'talk' }),
  },
  'hospital-visitors': {
    label: 'Hospital: others inside',
    hours: RULES.dayHours,
    needs: 3,
    prepare: (draft) => restockHospital(draft, 'full'),
    set: (draft, rng) =>
      enterAmongVisitors(draft, rng, [
        { kind: 'medicine', character: TIMID, room: 'ward', healthPercent: RULES.woundedPercent },
        { kind: 'ambush', character: KILLER, room: 'pharmacy', healthPercent: 100 },
      ]),
  },
  'hunted-far': hunted('Hunted: far away', 'far'),
  'hunted-near': hunted('Hunted: close by', 'near'),
  'hunted-met': encounter('Hunted: face to face', RULES.grudge.hours, {
    hasGrudge: true,
    playerNeeds: 'knife',
    suits: (state, stranger) => attacks(state, stranger, playerIn(state)) && !wantsWords(state, stranger.id),
    characters: [KILLER],
    isRight: ({ encounter }) => encounter?.fight?.isSurprise === false,
  }),
  /** Someone who is after the player hears them out first. */
  'hunter-talks': encounter('Hunted: wants to talk', RULES.grudge.hours, {
    hasGrudge: true,
    suits: (state, stranger) => wantsWords(state, stranger.id),
    characters: HONOURABLE,
    isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.cameToTalk,
  }),
  'hunter-asks': {
    ...encounter('Asked about someone', RULES.grudge.hours, {
      healthPercent: 100,
      isAfterOther: true,
      suits: (state, stranger) => isPeaceful(state, stranger) && talks(state, stranger) && wantsToAsk(state, stranger.id, state.playerId),
      characters: HONOURABLE,
      isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.cameToTalk,
    }),
    needs: 3,
  },
  'warned-stranger': {
    ...encounter('Warned: by a stranger', RULES.grudge.hours, {
      healthPercent: 100,
      wasAsked: true,
      suits: (state, stranger) =>
        isPeaceful(state, stranger) && talks(state, stranger) && mannerOf(stranger, state.time) === 'friendly',
      characters: [{ traits: TRUSTING, value: 'fairness', goal: { kind: 'company', target: null } }],
      isRight: ({ encounter }) => encounter?.stage === 'face-off',
    }),
    needs: 3,
    then: (state) => act(unsaid(state), { type: 'talk' }),
  },
  /** They call out to the player as they meet. */
  'meet-warner': {
    ...encounter('Warned: called out to', RULES.grudge.hours, {
      healthPercent: 100,
      wasAsked: true,
      suits: (state, stranger) => isPeaceful(state, stranger) && wantsToWarn(state, stranger.id) !== null,
      characters: [
        { traits: TRUSTING, value: 'fairness', goal: { kind: 'company', target: null } },
        { traits: { ...TRUSTING, bold: 90, calm: 95, generous: 100, trusting: 100, honest: 100 }, value: 'no-killing', goal: { kind: 'company', target: null } },
      ],
      isRight: ({ encounter }) => encounter?.stage === 'face-off' && encounter.called !== undefined,
    }),
    needs: 3,
  },
  /** They say it as soon as the player has done anything. */
  'warned-companion': {
    ...encounter('Warned: by a companion', RULES.grudge.hours, {
      healthPercent: 100,
      wasAsked: true,
      suits: (state, stranger) =>
        isPeaceful(state, stranger) && talks(state, stranger) && weighAsking(state, stranger, newTalk('stranger')).isYes,
      characters: [{ traits: { ...TRUSTING, loyal: 90 }, value: 'fairness', goal: { kind: 'company', target: null } }],
      isRight: ({ encounter }) => encounter?.stage === 'face-off',
    }),
    needs: 3,
    then: (state) => askAlong(act(unsaid(state), { type: 'talk' })),
  },
  'threat-gun': {
    label: 'Threaten: loaded pistol',
    hours: RULES.dayHours,
    set: (draft, rng) => faceWithWeapon(draft, rng, createItem('pistol'), { characters: [WEARY] }),
    needs: 2,
  },
  'threat-empty-gun': {
    label: 'Threaten: empty pistol',
    hours: RULES.dayHours,
    set: (draft, rng) => faceDoubter(draft, rng, TOUGH),
    needs: 2,
  },
  'threat-group': {
    label: 'Threaten: three of you',
    hours: RULES.dayHours,
    set: (draft, rng) => faceWithWeapon(draft, rng, createItem('knife'), { characters: [WEARY], company: { player: [LOYAL, LOYAL], stranger: [] } }),
    needs: 4,
  },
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

export type ScenarioId = keyof typeof ALL;

/** Every scenario, in the order for a menu. Pass the id to `createGame` as an option. */
export const SCENARIOS: readonly { id: ScenarioId; label: string }[] = Object.entries(ALL).map(
  ([id, { label }]) => ({ id: id as ScenarioId, label }),
);

/** Whether a value that may come from anywhere is the id of a scenario. */
export const isScenario = (value: unknown): value is ScenarioId =>
  typeof value === 'string' && Object.hasOwn(ALL, value);

/** Why a game cannot start in this scenario, or null if it can. */
export function checkScenario(id: ScenarioId, contestants: number = CONFIG.cast.size): string | null {
  if (!isScenario(id)) return `Unknown scenario: ${JSON.stringify(id)}`;
  const { needs = 1 }: Scenario = ALL[id];
  return contestants < needs ? `Scenario "${id}" needs at least ${needs} contestants` : null;
}

/** Turn a run that has yet to start into one that is in the middle of a scenario. */
export function setScene(start: GameState, id: ScenarioId): GameState {
  const { hours, awakeHours = hours, prepare, set, then = (state) => state }: Scenario = ALL[id];
  const rng = deriveRng(start.seed, RNG_STREAM.scenarios, 0);
  const draft = copyState(start);
  prepare?.(draft, rng);
  return then(set(letTimePass(draft, hours, awakeHours), rng));
}
