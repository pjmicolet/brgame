import { companionsView, type GameState, type HarbourEvent } from '../sim/index.ts';
import { theRoom } from './placeText.ts';
import { itemName, listed, shortNameOf } from './text.ts';

const STRUCK = { missed: 'but misses', light: 'and grazes him', solid: 'and hits him', heavy: 'and hurts him badly' } as const;
const STRUCK_BY_YOU = { missed: 'but miss', light: 'and graze him', solid: 'and hit him', heavy: 'and hurt him badly' } as const;

/** What the player goes through with the soldiers of the harbour. `before` still has the companions who die of it. */
export function describeHarbour(event: HarbourEvent, before: GameState): string {
  switch (event.type) {
    case 'watched-soldiers': {
      const moves = event.moves.map(({ from, to }) => `A soldier goes from ${theRoom(from)} to ${theRoom(to)}.`);
      return moves.join(' ') || 'You watch the soldiers. None of them moves.';
    }
    case 'soldier-noticed': {
      const mate = mateIn(before, event.who);
      return mate === null ? 'A soldier has seen you! He raises his rifle.' : `A soldier has seen ${mate}! He raises his rifle.`;
    }
    case 'soldier-shot': {
      const mate = mateIn(before, event.target);
      if (event.damage === null) return `A soldier shoots at ${mate ?? 'you'}, and misses.`;
      return mate === null ? `A soldier shoots you: ${event.damage} health lost.` : `A soldier shoots ${mate}.`;
    }
    case 'soldier-struck': {
      const mate = mateIn(before, event.by);
      const weapon = event.weapon === null ? 'bare hands' : itemName(event.weapon);
      return mate === null
        ? `You attack the soldier with ${weapon} ${STRUCK_BY_YOU[event.result]}.`
        : `${mate} attacks the soldier with ${weapon} ${STRUCK[event.result]}.`;
    }
    case 'soldier-killed':
      return 'The soldier is dead.';
    case 'alarm-over':
      return 'The soldiers have stopped looking for you.';
    case 'left-by-boat': {
      const mates = event.with.map((id) => mateIn(before, id) ?? 'someone');
      return `The boat leaves the quay with ${mates.length > 0 ? listed(['you', ...mates]) : 'you alone'}.`;
    }
  }
}

/** The name of a companion, or null for the player. */
function mateIn(state: GameState, id: number): string | null {
  const mate = companionsView(state).find((one) => one.id === id);
  return mate ? shortNameOf(mate) : null;
}
