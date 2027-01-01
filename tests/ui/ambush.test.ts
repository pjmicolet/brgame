import { describe, expect, it } from 'vitest';
import { createGame, step, type Action, type ContestantEvent, type GameState, type ScenarioId } from '../../src/sim/index.ts';
import { ambusherAfter, ambusherAtStart, isAmbushOn } from '../../src/ui/ambush.ts';
import { rememberAction, rememberStart } from '../../src/ui/memory.ts';
import { firstSeed, startWithFew } from '../firstSeed.ts';

const start = (scenario: ScenarioId, seed = 6) => createGame(seed, { scenario });
const otherIn = ({ encounter }: GameState) => encounter?.other as number;

/** Take these actions, and give back where that leads, with whom the player then remembers as ambushing them. */
function play(state: GameState, actions: readonly Action[]) {
  let memory = rememberStart(state);
  for (const action of actions) {
    const result = step(state, action);
    if (!result.ok) throw new Error(result.reason);
    memory = rememberAction(memory, state, action, result);
    state = result.state;
  }
  return { state, ambusher: memory.ambusher };
}

/** A killer the player has gone past, who then attacks them in their sleep. */
function ambush(seed: number) {
  const seen = startWithFew('killer-seen-first', seed);
  if (play(seen, [{ type: 'sneak-past' }]).state.encounter) return null;
  const ambushed = play(seen, [{ type: 'sneak-past' }, { type: 'sleep', hours: 3 }]);
  const { encounter } = ambushed.state;
  return encounter?.stage === 'fight' && encounter.other === otherIn(seen) ? { seen, ambushed } : null;
}

describe('who ambushed the player', () => {
  it('is a killer whose attack began the encounter, until the step after it is over', () => {
    const { seen, ambushed } = firstSeed('a killer who attacks the player that went past them', ambush);
    expect(ambushed.ambusher).toBe(otherIn(seen));
  });

  it('is nobody for a killer whom the player sees first, or attacks', () => {
    const seen = start('killer-seen-first');
    expect(rememberStart(seen).ambusher).toBeNull();
    expect(play(seen, [{ type: 'attack' }]).ambusher).toBeNull();
  });

  it('is found in a run that starts in the fight', () => {
    const met = start('killer-met');
    expect(ambusherAtStart(met)).toBe(otherIn(met));
    expect(rememberStart(met).ambusher).toBe(otherIn(met));
  });

  it('is nobody if the attacker is no killer', () => {
    for (const scenario of ['ambushed', 'attacked-asleep', 'fight-unhurt'] as const) {
      expect(ambusherAtStart(start(scenario)), scenario).toBeNull();
    }
  });

  const met = start('killer-met');
  const id = otherIn(met);
  const calm: GameState = { ...met, encounter: null };
  const begun = (how: 'they-attacked' | 'you-noticed' | 'you-caught-up', otherId = id): ContestantEvent =>
    ({ type: 'encounter', contestantId: met.playerId, otherId, how, asksForFood: false });
  const fight = (by: 'you' | 'them'): ContestantEvent =>
    ({ type: 'fight-started', contestantId: met.playerId, otherId: id, by, isSurprise: true });

  it('takes the attack, whether it is over at once or not', () => {
    expect(ambusherAfter(null, calm, calm, [begun('they-attacked'), fight('them')])).toBe(id);
  });

  it('is not a killer whom a companion turns on', () => {
    expect(ambusherAfter(null, calm, met, [begun('they-attacked'), fight('you')])).toBeNull();
  });

  it('is not one who was seen first, if the attack comes in the same step or later', () => {
    expect(ambusherAfter(null, calm, met, [begun('you-noticed'), begun('they-attacked'), fight('them')])).toBeNull();
    expect(ambusherAfter(null, met, met, [begun('they-attacked'), fight('them')])).toBeNull();
  });

  it('stays through the fight and a chase', () => {
    expect(ambusherAfter(id, met, met, [])).toBe(id);
    expect(ambusherAfter(id, met, met, [begun('you-caught-up')])).toBe(id);
    expect(ambusherAfter(id, met, calm, [])).toBe(id);
    expect(ambusherAfter(id, calm, calm, [])).toBeNull();
  });

  it('gives way to an encounter with someone else', () => {
    expect(ambusherAfter(id, met, met, [begun('you-noticed', id + 1)])).toBeNull();
  });
});

describe('when the ambush music is on', () => {
  const page = { hasPage: true, isUnfinished: true };
  const between = { hasPage: false, isUnfinished: true };
  const over = { hasPage: false, isUnfinished: false };

  it('waits for the page that shows the attack, and then lasts until the last one is closed', () => {
    expect(isAmbushOn(false, 3, between)).toBe(false);
    expect(isAmbushOn(false, 3, page)).toBe(true);
    expect(isAmbushOn(true, 3, between)).toBe(true);
    expect(isAmbushOn(true, 3, { hasPage: true, isUnfinished: false })).toBe(true);
    expect(isAmbushOn(true, 3, over)).toBe(false);
  });

  it('is never on for any other encounter', () => {
    for (const onScreen of [page, between, over]) expect(isAmbushOn(true, null, onScreen)).toBe(false);
  });
});
