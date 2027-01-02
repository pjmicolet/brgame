import { goalOf } from '../../src/sim/staging/basics.ts';
import type { ContestantId, DraftState, GameEvent, GameState, Revenge, Wrong, WrongKind } from '../../src/sim/index.ts';
import { newTalk } from '../../src/sim/conversation.ts';
import { meetPlayer } from '../../src/sim/encounters.ts';
import { FOOD, WEAPON } from './helpers.ts';
import { HERE, HOUR, person, scene, talking, type Changes, type Npc } from './people.ts';

/** People who are after the player, for tests of what they say. */

export const wronged = (kind: WrongKind = 'hurt', more: Partial<Wrong> = {}): Wrong =>
  ({ kind, victim: null, harm: 40, wasAttacked: true, time: HOUR, position: HERE, toldBy: null, ...more });
const after = (wrong: Wrong): Revenge => ({
  wrong, since: HOUR, stage: 'hunting', armUntil: null, setOutAt: HOUR, heading: null, cameBy: null, newsAt: HOUR,
  lead: null, areas: [], spots: [], foundAt: null, isConfronting: false,
});
/** Someone who is after the player, or after `target`. */
export const hunter = (id: ContestantId, wrong: Partial<Wrong> & { kind?: WrongKind } = {}, { mind, ...rest }: Changes = {}, target = 0): Npc =>
  person(id, {
    age: 41, sex: 'male', traits: { aggression: 60 }, ...rest,
    mind: { value: 'family', goal: goalOf('kill', target), revenge: after(wronged(wrong.kind, wrong)), ...mind },
  });
export const CALM: Changes = { traits: { empathy: 55, aggression: 35, determinism: 90, temptation: 0 } };
export const PEACEFUL: Changes = { traits: { aggression: 60 }, mind: { base: 'pacifist' } };
export const FURIOUS: Changes = { traits: { empathy: 15, aggression: 100, determinism: 45, temptation: 65 }, mind: { value: 'own-life' } };
/** What to say to have them leave without an answer. */
export const REFUSING = ['nothing-to-say', 'what-do-you-want', 'owe-you-nothing'];

export function meets(me: Npc, player: Changes = {}, aware = [0, 1], more: Npc[] = [], setUp: (draft: DraftState) => void = () => {}) {
  const draft = scene([me, ...more], player as object);
  draft.meetings = [{ between: [0, 1], aware, hasLooked: true }];
  setUp(draft);
  const events = meetPlayer(draft, 1);
  return { draft, events };
}
export const textOf = (events: readonly GameEvent[]) => events.flatMap((event) => ('text' in event && (event.type === 'encounter' || event.type === 'fight-started') ? [event.text] : []));

/** In a conversation with someone who is after the player. */
export const facing = (me: Npc, player: Changes = { items: [FOOD, WEAPON] }, more: Npc[] = [], setUp: (draft: DraftState) => void = () => {}) =>
  talking([me, ...more], player as object, (draft) => {
    draft.encounter = { ...(draft.encounter as NonNullable<GameState['encounter']>), cameToTalk: true, talk: newTalk('hunter') };
    draft.accusations = [{ by: 1, wrong: me.mind.revenge?.wrong.kind as WrongKind, time: draft.time }];
    setUp(draft);
  });
