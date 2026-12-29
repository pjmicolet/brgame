/**
 * How often a player hears of someone who is after them before that person finds them:
 * `node scripts/warned.ts --runs 20 --seed 0`. In whole runs, and from the moment that someone sets out.
 */
import { parseArgs } from 'node:util';
import type { GameState, ScenarioId } from '../src/sim/index.ts';
import { carefulPolicy, playRun, talkingPolicy, type Policy } from './player.ts';

const { values } = parseArgs({ options: { runs: { type: 'string', default: '20' }, seed: { type: 'string', default: '0' } } });
const [runs, first] = [Number(values.runs), Number(values.seed)];

const setsOf = ({ history, playerId }: GameState, type: string) =>
  history.filter((entry) => entry.type === type && entry.with[type === 'asked-about' ? 1 : 0] === playerId);

for (const [name, policy] of Object.entries({ talking: talkingPolicy, careful: carefulPolicy }) as [string, Policy][]) {
  for (const scenario of [undefined, 'hunted-near', 'hunted-far'] as (ScenarioId | undefined)[]) {
    const count = { runs: 0, hunters: 0, found: 0, asked: 0, passed: 0, talked: 0, warned: 0, inTime: 0, words: 0, talks: 0, peace: 0, askedPlayer: 0, warnings: 0 };
    for (let seed = first; seed < first + runs; seed++) {
      let last: GameState | null = null;
      for (const { after } of playRun(seed, { policy, ...(scenario && { scenario }) })) last = after;
      if (!last) continue;
      const state = last;
      count.runs++;
      const hunters = new Set(setsOf(state, 'set-out').map(({ who }) => who));
      count.hunters += hunters.size;
      count.warnings += state.warnings.length;
      count.askedPlayer += state.inquiries.filter(({ asked }) => asked === state.playerId).length;
      count.words += new Set(state.accusations.map(({ by }) => by)).size;
      count.talks += setsOf(state, 'confronted').length;
      count.peace += state.talks.filter(({ outcome }) => outcome === 'peace').length;
      for (const id of hunters) {
        const found = setsOf(state, 'found-target').find(({ who }) => who === id);
        const warning = state.warnings.find(({ who }) => who === id);
        if (found) count.found++;
        if (setsOf(state, 'asked-about').some(({ who }) => who === id)) count.asked++;
        const tellers = state.inquiries.filter(({ by, about }) => by === id && about === state.playerId).flatMap(({ asked, heardBy, time }) => [asked, ...heardBy].map((who) => ({ who, time })));
        if (tellers.some(({ who, time }) => state.contacts.some((one) => one.time > time && one.between.includes(who) && one.noticedBy.includes(state.playerId)))) count.passed++;
        if (tellers.some(({ who, time }) => state.talks.some((one) => one.time > time && one.with === who))) count.talked++;
        if (warning) count.warned++;
        if (warning && (!found || warning.toldAt < found.time)) count.inTime++;
      }
    }
    console.log(`${name}, ${scenario ?? 'whole runs'}: ${JSON.stringify(count)}`);
  }
}
