import {
  clockAt,
  CONFIG,
  encounterChoices,
  encounterView,
  hunger,
  isAlive,
  perception,
  terrainAt,
  tiredness,
  visibleScene,
  type Build,
  type Contestant,
  type Divergence,
  type Playback,
  type Position,
  type Replay,
  type Ticks,
} from '../src/sim/index.ts';
import { distance } from '../src/sim/map.ts';

/** Actions to list, counting back from the moment shown. */
const RECENT_ACTIONS = 10;
/** Tiles within which others are listed, whether or not they and the player know of each other. */
const NEARBY_TILES = 10;

/** Which moment `--at` means: an action number or the name of a flag. Null if there is none. */
export function findMoment(replay: Replay, at: string | undefined): number | null {
  if (at === undefined) return replay.actions.length;
  const flag = replay.flags.find(({ name }) => name === at);
  if (flag) return flag.at;
  return /^\d+$/.test(at) && Number(at) <= replay.actions.length ? Number(at) : null;
}

/** Reasons why this version of the game may not play the replay as it was recorded. */
export function compareBuild(recorded: Build, current: Build): string[] {
  const warnings: string[] = [];
  if (recorded.commit === 'unknown') {
    warnings.push('The replay does not say which commit it was recorded on.');
  } else if (recorded.commit !== current.commit) {
    warnings.push(`Recorded on commit ${recorded.commit}, but this is ${current.commit}.`);
  }
  if (recorded.isDirty) warnings.push('Recorded with uncommitted changes, which are not in its commit.');
  if (current.isDirty) warnings.push('There are uncommitted changes now.');
  return warnings;
}

export type Summary = ReturnType<typeof describe>;

/** Everything worth knowing about a moment, as plain data. */
export function describe(replay: Replay, asked: number, playback: Playback, warnings: string[]) {
  const { state, at, events, lastGood, divergence } = playback;
  const player = state.contestants[state.playerId] as Contestant;
  const firstRecent = Math.max(0, events.length - RECENT_ACTIONS);
  const { active, announced } = state.zones;
  return {
    warnings,
    divergence,
    seed: replay.seed,
    options: replay.options,
    build: replay.build,
    asked,
    at,
    lastGood,
    actions: replay.actions.length,
    time: state.time,
    outcome: state.outcome,
    alive: state.contestants.filter(isAlive).length,
    player: {
      ...player,
      terrain: terrainAt(state.map, player.position),
      hunger: hunger(player, state.time),
      tiredness: tiredness(player),
      perception: perception(player, state.time),
      scene: visibleScene(state, player.id),
    },
    encounter: encounterView(state),
    choices: encounterChoices(state),
    recent: events.slice(firstRecent).map((happened, i) => ({
      action: firstRecent + i + 1,
      did: replay.actions[firstRecent + i],
      events: happened,
    })),
    nearby: state.contestants
      .filter((other) => other.id !== player.id && isAlive(other))
      .map(({ id, name, position, health, activity, location }) => ({
        id,
        name: `${name.given} ${name.family}`,
        distance: distance(position, player.position),
        position,
        health,
        doing: activity?.action ?? null,
        place: location?.place ?? null,
        ties: player.ties.filter((tie) => tie.with === id).map(({ kind }) => kind),
      }))
      .filter((other) => other.distance <= NEARBY_TILES)
      .sort((a, b) => a.distance - b.distance || a.id - b.id),
    zones: { active: active.map(quadrantLabel), announced: announced.map(quadrantLabel) },
    flags: replay.flags,
  };
}

export function describeDivergence({ lastGood, firstBad, rejected }: Divergence): string {
  const good = lastGood === null ? 'Not even the start matched' : `Last match: action ${lastGood}`;
  const how = rejected ? `was rejected (${rejected})` : 'does not match the recording';
  return `DIVERGED: action ${firstBad} ${how}. ${good}.`;
}

/** Lay a summary out for reading. */
export function toText(summary: Summary): string {
  const { player, divergence, zones, options } = summary;
  const size = options.contestants === undefined ? '' : `, ${options.contestants} contestants`;
  const scenario = options.scenario === undefined ? '' : `, scenario ${options.scenario}`;
  const scene = options.scene === undefined ? '' : `, a scene with ${options.scene.people.length} people`;
  const lines = summary.warnings.map((warning) => `WARNING: ${warning}`);
  if (divergence) {
    lines.push(describeDivergence(divergence));
    if (summary.at !== summary.asked) lines.push(`Action ${summary.asked} was not reached.`);
  } else if (summary.lastGood !== summary.at) {
    lines.push(`WARNING: Only checked against the recording up to action ${summary.lastGood}.`);
  }

  const section = (title: string, entries: string[]) =>
    lines.push('', title, ...(entries.length > 0 ? entries : ['none']).map((entry) => `  ${entry}`));
  section(`Action ${summary.at} of ${summary.actions}, ${timeLabel(summary.time)}`, [
    `seed ${summary.seed}${size}${scenario}${scene}, recorded on ${summary.build.commit}`,
    `${summary.alive} alive${summary.outcome ? `, run over: ${show(summary.outcome)}` : ''}`,
  ]);
  section(`Player: ${player.name.given} ${player.name.family}`, [
    `at ${place(player.position)}, ${player.terrain}`,
    `health ${player.health}/${player.maxHealth}, hunger ${percent(player.hunger)}, ` +
      `tiredness ${percent(player.tiredness)}, perception ${player.perception}%`,
    `collar ${player.collar}${player.death ? `, died of ${player.death.cause}, ${timeLabel(player.death.time)}` : ''}`,
    `carries ${player.items.map(({ type }) => type).join(', ') || 'nothing'}`,
    ...(player.scene
      ? [
          `in ${player.scene.placeKind} ${player.scene.place}, room ${player.scene.room} (${player.scene.roomKind})`,
          `things: ${player.scene.things.map((t) => `${t.id} ${t.kind}${t.isOpened ? ' (opened)' : ''}`).join(', ')}`,
        ]
      : []),
  ]);
  if (summary.encounter) {
    section('Encounter', [
      ...Object.entries(summary.encounter).map(([name, detail]) => `${name}: ${show(detail)}`),
      `choices: ${summary.choices.map(phrase).join(', ')}`,
    ]);
  }
  section(
    'Recent actions',
    summary.recent.flatMap(({ action, did, events }) => [
      `${action}. ${phrase(did)}`,
      ...events.map((event) => `   ${phrase(event)}`),
    ]),
  );
  section(
    `Contestants within ${NEARBY_TILES} tiles`,
    summary.nearby.map(
      ({ id, name, distance, position, health, doing, place: inside, ties }) =>
        `${distance} away: #${id} ${name}${ties.length > 0 ? ` (${ties.join(', ')})` : ''} ` +
        `at ${place(position)}, health ${health}, ${doing ? phrase(doing) : 'idle'}` +
        (inside ? `, in ${inside}` : ''),
    ),
  );
  section('Zones', [
    `closed: ${zones.active.join(' ') || 'none'}`,
    `closing at dawn: ${zones.announced.join(' ') || 'none'}`,
  ]);
  section(
    'Flags',
    summary.flags.map(({ at, name, comment }) => `action ${at}: ${name}${comment ? `, "${comment}"` : ''}`),
  );
  return lines.map(printable).join('\n');
}

/** A replay can come from anywhere, and must not be able to send commands to the terminal. */
export const printable = (line: string): string => line.replace(/[\p{Cc}\p{Cf}]/gu, '?');

const show = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value));

const percent = (part: number): string => `${Math.round(100 * part)}%`;

/** An action or event as its type and details. Works for kinds that were added later too. */
export function phrase(value: unknown): string {
  const { type, contestantId: _, ...details } = value as Record<string, unknown>;
  const parts = Object.entries(details).map(([name, detail]) => `${name} ${show(detail)}`);
  return [`${show(type)}${parts.length > 0 ? ':' : ''}`, parts.join(', ')].join(' ').trimEnd();
}

const quadrantLabel = ({ x, y }: Position): string => `${String.fromCharCode(65 + x)}${y + 1}`;

export function place({ x, y }: Position): string {
  const { quadrantTiles } = CONFIG.map;
  const quadrant = { x: Math.floor(x / quadrantTiles), y: Math.floor(y / quadrantTiles) };
  return `(${x}, ${y}) in ${quadrantLabel(quadrant)}`;
}

export function timeLabel(time: Ticks): string {
  const { day, hour, minute } = clockAt(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `day ${day} ${pad(hour)}:${pad(minute)}`;
}
