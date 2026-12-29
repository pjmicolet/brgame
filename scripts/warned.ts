/**
 * How often a player earns a hunter, hears of them before being found, and how it ends:
 * `node scripts/warned.ts --runs 20 --seed 0 --players talking,aggressive --starts normal,hunted-far`.
 */
import { parseArgs } from 'node:util';
import type { GameState, ScenarioId } from '../src/sim/index.ts';
import { aggressivePolicy, carefulPolicy, playRun, talkingPolicy, type Policy } from './player.ts';

const { values } = parseArgs({
  options: {
    runs: { type: 'string', default: '20' },
    seed: { type: 'string', default: '0' },
    players: { type: 'string', default: 'talking,careful,aggressive' },
    starts: { type: 'string', default: 'normal,hunted-near,hunted-far' },
  },
});
const [runs, first] = [Number(values.runs), Number(values.seed)];
const POLICIES: Record<string, Policy> = { talking: talkingPolicy, careful: carefulPolicy, aggressive: aggressivePolicy };

const aboutPlayer = ({ history, playerId }: GameState, type: string) =>
  history.filter((entry) => entry.type === type && entry.with[type === 'asked-about' ? 1 : 0] === playerId);

function howItEnded(state: GameState, id: number, wasFound: boolean): string {
  const { contestants, playerId, history } = state;
  const [player, hunter] = [contestants[playerId], contestants[id]];
  if (player?.death?.by === id) return 'killed the player';
  if (hunter?.death) return hunter.death.by === playerId ? 'killed by the player' : 'hunter died otherwise';
  if (state.talks.some((one) => one.with === id && one.outcome === 'peace')) return 'talked down';
  if (history.some((one) => one.who === id && one.type === 'made-peace' && one.with[0] === playerId)) return 'made peace';
  if (hunter?.mind?.revenge) return wasFound ? 'player died otherwise, after being found' : 'player died otherwise, never found';
  return wasFound ? 'gave up after finding them' : 'gave up, never found them';
}

for (const name of values.players.split(',')) {
  for (const start of values.starts.split(',')) {
    const policy = POLICIES[name] as Policy;
    const count = {
      runs: 0, days: 0, playerAttacks: 0, wronged: 0, hunted: 0, hunters: 0, found: 0, asked: 0,
      warned: 0, askedAndInTime: 0, calledOut: 0, hearsay: 0, rumours: 0, gaveWeapon: 0,
    };
    const endings: Record<string, number> = {};
    for (let seed = first; seed < first + runs; seed++) {
      let last: GameState | null = null;
      for (const { after } of playRun(seed, { policy, ...(start !== 'normal' && { scenario: start as ScenarioId }) })) last = after;
      if (!last) continue;
      const state = last;
      const { playerId } = state;
      count.runs++;
      count.days += state.time / 86400;
      count.playerAttacks += state.history.filter(({ who, type }) => who === playerId && type === 'attacked').length;
      count.wronged += new Set(aboutPlayer(state, 'took-up-revenge').map(({ who }) => who)).size;
      const hunters = new Set(aboutPlayer(state, 'set-out').map(({ who }) => who));
      if (hunters.size > 0) count.hunted++;
      count.hunters += hunters.size;
      count.calledOut += state.history.filter(({ type }) => type === 'warned').length;
      count.hearsay += state.warnings.filter(({ isHearsay }) => isHearsay).length;
      count.rumours += state.rumours.length;
      count.gaveWeapon += state.history.filter(({ type }) => type === 'gave-weapon').length;
      for (const id of hunters) {
        const found = aboutPlayer(state, 'found-target').find(({ who }) => who === id);
        const asked = aboutPlayer(state, 'asked-about').some(({ who, time }) => who === id && (!found || time < found.time));
        const warning = state.warnings.find(({ who }) => who === id);
        if (found) count.found++;
        if (asked) count.asked++;
        if (warning) count.warned++;
        if (asked && warning && (!found || warning.toldAt < found.time)) count.askedAndInTime++;
        const ending = howItEnded(state, id, found !== undefined);
        endings[ending] = (endings[ending] ?? 0) + 1;
      }
    }
    count.days = Math.round((10 * count.days) / count.runs) / 10;
    console.log(`${name}, ${start}: ${JSON.stringify(count)}\n  ${JSON.stringify(endings)}`);
  }
}
