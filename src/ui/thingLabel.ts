import { actionCost, beside, type Action, type Contestant, type RoomKind, type WalkView } from '../sim/index.ts';
import { buildingFor } from './crawl/art.ts';
import { theRoom, thingName } from './placeText.ts';
import { formatDuration } from './text.ts';

/** What the label of a thing says. */

/** Said instead of the time for what the player has searched themselves. */
const ALREADY_SEEN = 'already seen';

/** How long using what is pointed at takes, or that there is no point. */
export const choiceNote = (player: Contestant, { action, isSearched }: { action: Action; isSearched?: boolean }): string =>
  isSearched ? ALREADY_SEEN : formatDuration(actionCost(player, action));

/** What is right in front of the player, and what it takes to do something with it. Null for nothing worth a word. */
export function describeAhead(view: WalkView, player: Contestant): { text: string; note: string } | null {
  const building = buildingFor(view.floorPlan);
  const { stance, facedThing } = view;
  const thing = view.things.find(({ id }) => id === facedThing);
  if (thing) {
    const name = thingName(thing.kind);
    if (thing.isSearched) return { text: name, note: ALREADY_SEEN };
    const cost = formatDuration(actionCost(player, { type: 'inspect', thing: thing.id }));
    return { text: `${name}${thing.isOpened ? ', opened' : ''}`, note: cost };
  }
  if (view.isFacingExit) return { text: 'Way out', note: 'Step out to leave' };
  const edge = building.edgeAt(stance, stance.facing);
  if (edge === 'wall' || edge === 'none') return null;
  if (edge.kind === 'stairs') return { text: edge.to && edge.to.level > edge.level ? 'Stairs down' : 'Stairs up', note: '' };
  if (edge.kind !== 'door') return null;
  const beyond = building.roomAt(beside(stance, stance.facing)) as Exclude<RoomKind, 'outdoors'>;
  if (view.lockedDoors.includes(edge)) return { text: `Locked: ${theRoom(beyond)}`, note: 'Enter to get in' };
  return { text: `Door to ${beyond === 'front-corridor' ? 'the front corridor' : theRoom(beyond)}`, note: '' };
}
