import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { separate } from '../groups.ts';
import { nextInt, type Rng } from '../rng.ts';
import { exchangeNews } from '../revenge/asking.ts';
import { bearingTo } from '../revenge/leads.ts';
import { impress } from '../social/impressions.ts';
import { copyState } from '../step.ts';
import type { Contestant, ContestantId, DraftState, Position } from '../types.ts';
import { warningFrom } from '../warnings.ts';
import { bring, drawPeople, giveCharacter, playerIn, type Persona } from './basics.ts';
import { holdGrudge } from './grudges.ts';
import { groundWithin, isClear, standOutside } from './places.ts';

const RULES = CONFIG.scenarios;

const BOLD = { base: 'hothead', traits: { empathy: 30, aggression: 85, determinism: 65, temptation: 65 }, value: 'own-life', goal: { kind: 'survive', target: null } } as const;

/** Put the player outdoors, with someone out for revenge so many steps away. */
export function setHunter(draft: DraftState, rng: Rng, how: 'far' | 'near', characters: readonly Persona[]): DraftState {
  const people = drawPeople(draft, rng);
  for (let i = 0; i < RULES.attempts; i++) {
    const attempt = copyState(draft);
    standOutside(attempt, rng);
    const tiles = hidingTiles(attempt, how);
    if (tiles.length === 0) continue;
    const there = tiles[nextInt(rng, tiles.length)] as Position;
    for (const character of [null, ...characters]) {
      for (const id of people) {
        const staged = copyState(attempt);
        if (character) giveCharacter(staged, id, character);
        separate(staged, id);
        bring(staged, id, there);
        if (holdGrudge(staged, id, playerIn(staged).position)) return staged;
      }
    }
  }
  throw new Error(`Seed ${draft.seed}: nobody can be ${how} from contestant ${draft.playerId} and after them`);
}

/** Where someone could be unseen by the player and everyone else. Of those far away, the player could tell the direction. */
function hidingTiles(draft: DraftState, how: 'far' | 'near', forWhom?: ContestantId): Position[] {
  const { position } = playerIn(draft);
  const { min, max } = how === 'far' ? RULES.huntedFar : RULES.huntedNear;
  return groundWithin(draft, max)
    .filter(({ steps }) => steps >= min)
    .map(({ tile }) => tile)
    .filter((tile) => (bearingTo(tile, position) !== null) === (how === 'far') && isClear(draft, tile, CONFIG.contact.endDistance, forWhom));
}

/** Put someone out of sight of the player, but close by. False if there is no such tile. */
function sendAway(draft: DraftState, id: ContestantId, rng: Rng): boolean {
  const tiles = hidingTiles(draft, 'near', id);
  if (tiles.length === 0) return false;
  bring(draft, id, tiles[nextInt(rng, tiles.length)] as Position);
  return true;
}

/** People whom neither the player nor the stranger knows. */
const others = (draft: DraftState, id: ContestantId, people: readonly ContestantId[]): ContestantId[] =>
  people.filter((one) => one !== id && !draft.contestants[one]?.ties.some((tie) => tie.with === id || tie.with === draft.playerId));

/** Someone noticed another person here, some time ago. */
function haveSeen(draft: DraftState, id: ContestantId, other: ContestantId, position: Position): void {
  const time = draft.time - hoursToTicks(RULES.sightingHoursAgo);
  const next = draft.contacts.findIndex((one) => one.time > time);
  const contact = { between: [Math.min(id, other), Math.max(id, other)] as const, noticedBy: [id], position, time };
  draft.contacts.splice(next < 0 ? draft.contacts.length : next, 0, contact);
}

/** Have someone be after a third person, who is close by. */
export function hunt(draft: DraftState, id: ContestantId, people: readonly ContestantId[], rng: Rng): boolean {
  const { position } = draft.contestants[id] as Contestant;
  const [prey] = others(draft, id, people);
  if (prey === undefined) return false;
  separate(draft, prey);
  if (!sendAway(draft, prey, rng) || !holdGrudge(draft, id, position, prey)) return false;
  haveSeen(draft, draft.playerId, prey, position);
  return true;
}

/** Have someone who is after the player ask this person about them, and go on. */
export function beAsked(draft: DraftState, id: ContestantId, people: readonly ContestantId[], rng: Rng): boolean {
  const { position } = draft.contestants[id] as Contestant;
  const candidates = others(draft, id, people);
  if (candidates.length === 0) return false;
  const hunter = candidates[nextInt(rng, candidates.length)] as ContestantId;
  giveCharacter(draft, hunter, BOLD);
  separate(draft, hunter);
  bring(draft, hunter, position);
  if (!holdGrudge(draft, hunter, position)) return false;
  haveSeen(draft, id, draft.playerId, position);
  impress(draft, id, hunter);
  exchangeNews(draft, hunter, id);
  return warningFrom(draft, id) !== null && sendAway(draft, hunter, rng);
}
