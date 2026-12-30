import { clockAt, type Contestant, type GameState } from '../src/sim/index.ts';

/** Figures over many finished runs about the killers. */

export interface KillerStats {
  runs: number;
  killers: number;
  /** Alive as the last day ends, when the collars go off. */
  survived: number;
  /** Of each run. */
  kills: number[];
  /** How often each thing ended a killer, and on which day. */
  ends: Map<string, number>;
  days: Map<number, number>;
  /** Runs in which a killer fought the contestant whom a player would be, and killed them. */
  foughtPlayer: number;
  killedPlayer: number;
}

export const emptyKillerStats = (): KillerStats =>
  ({ runs: 0, killers: 0, survived: 0, kills: [], ends: new Map(), days: new Map(), foughtPlayer: 0, killedPlayer: 0 });

export function addKillers(stats: KillerStats, { contestants, fights, playerId }: GameState): void {
  const killers = contestants.filter(({ isKiller }) => isKiller);
  const isByKiller = ({ death }: Contestant) => killers.some(({ id }) => id === death?.by);
  stats.runs++;
  stats.killers += killers.length;
  stats.kills.push(contestants.filter(isByKiller).length);
  for (const killer of killers) {
    const { death } = killer;
    if (!death || death.cause === 'detonation') {
      stats.survived++;
      continue;
    }
    const fight = fights.find(({ time, between }) => time === death.time && between.includes(killer.id));
    const isAlone = (fight?.sides?.flat().length ?? 2) === 2;
    const inFight = `${isByKiller(killer) ? 'another killer' : isAlone ? 'one person' : 'a group'}${fight?.between[0] === killer.id ? ', attacked by them' : ''}`;
    count(stats.ends, death.by == null ? death.cause : inFight);
    count(stats.days, clockAt(death.time).day);
  }
  const hasFought = fights.some(({ between, sides }) => {
    const all = sides?.flat() ?? between;
    return all.includes(playerId) && killers.some(({ id }) => all.includes(id));
  });
  if (hasFought) stats.foughtPlayer++;
  if (isByKiller(contestants[playerId] as Contestant)) stats.killedPlayer++;
}

function count<Key>(counts: Map<Key, number>, key: Key): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

const listed = (counts: ReadonlyMap<string | number, number>): string =>
  [...counts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, times]) => `${key}: ${times}`).join('; ');

export function reportKillers({ runs, killers, survived, kills, ends, days, foughtPlayer, killedPlayer }: KillerStats): string {
  const total = kills.reduce((sum, one) => sum + one, 0);
  return [
    `Killers: ${killers} in ${runs} runs, of whom ${survived} (${((100 * survived) / Math.max(1, killers)).toFixed(0)}%) were alive as the last day ended`,
    `  killed ${(total / runs).toFixed(1)} a run, ${(total / Math.max(1, killers)).toFixed(1)} each`,
    `  by run: ${kills.join(' ')}`,
    `  died of: ${listed(ends)}`,
    `  died on day: ${listed(days)}`,
    `  fought whoever is in the player's place in ${foughtPlayer} runs, and killed them in ${killedPlayer}`,
  ].join('\n');
}
