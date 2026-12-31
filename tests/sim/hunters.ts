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
    age: 41, sex: 'male', traits: { bold: 60 }, ...rest,
    mind: { value: 'family', goal: { kind: 'score', target }, revenge: after(wronged(wrong.kind, wrong)), ...mind },
  });
export const CALM: Changes = { traits: { bold: 50, calm: 90, honest: 90, trusting: 60, generous: 70 } };
export const PEACEFUL: Changes = { traits: { bold: 60 }, mind: { value: 'no-killing' } };
export const FURIOUS: Changes = { traits: { bold: 95, calm: 20, honest: 20, trusting: 10, generous: 10 }, mind: { value: 'own-life' } };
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
