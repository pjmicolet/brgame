import { HUNTER } from '../dialogue/hunter.ts';
import { targetOf } from '../own-goals.ts';
import type { Facts, OwnAnswer } from '../dialogue/types.ts';
import type { Npc } from '../factors.ts';
import type { ContestantId, GameState, Revenge, TalkRecord } from '../types.ts';

/** What someone who is after a person remembers of having it out with them before, about the same wrong. */

const ANSWERS: ReadonlyMap<string, OwnAnswer> = new Map(
  Object.values(HUNTER.nodes)
    .flatMap((node) => ('lines' in node ? node.lines : []))
    .flatMap(({ id, answers }) => (answers ? [[id, answers] as const] : [])),
);

/** Their talks with the player about what they are after them for. The one going on now is not among them. */
export function earlierTalks({ talks, time, playerId }: GameState, { id, mind }: Npc): readonly TalkRecord[] {
  const { revenge } = mind;
  if (!revenge || targetOf(mind) !== playerId) return [];
  return talks.filter((one) => one.with === id && one.about?.since === revenge.since && one.about.kind === revenge.wrong.kind && one.time < time);
}

/** Whether they have said to the face of the one they are after what they did, on another occasion than this. */
export function hasHadWords(state: GameState, me: Npc): boolean {
  const { revenge } = me.mind;
  const target = targetOf(me.mind);
  if (!revenge || target === null) return false;
  return earlierTalks(state, me).length > 0 || hasConfronted(state, me.id, target, revenge);
}

// The kind of wrong counts too: the clock stands still in an encounter, so a graver wrong can follow at the very time of the talk.
const hasConfronted = ({ history, time: now }: GameState, id: ContestantId, target: ContestantId, { since, wrong: { kind } }: Revenge): boolean =>
  history.some(
    ({ who, type, time, with: others, wrong }) =>
      who === id && type === 'confronted' && wrong === kind && time >= since && time < now && others.includes(target),
  );

/** What the player last said to them about having done it. */
export function earlierAnswer(state: GameState, me: Npc): Facts['answered'] {
  const said = earlierTalks(state, me).flatMap((talk) => talk.said);
  return said.map((line) => ANSWERS.get(line)).findLast((answer) => answer !== undefined) ?? 'nothing';
}
