/** Naming and sending recordings, agreed between the page and the dev server. */

export const REPLAYS_PATH = '/__replays';

const EARLIEST = Date.UTC(2020, 0);
const LATEST = Date.UTC(2100, 0);

export const isStartTime = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= EARLIEST && (value as number) < LATEST;

/** Such as "2026-12-27_22-57-32_seed-3", in local time, without an extension. */
export function replayName(startedAt: number, seed: number): string {
  const date = new Date(startedAt);
  const two = (value: number) => String(value).padStart(2, '0');
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(two).join('-');
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join('-');
  return `${day}_${time}_seed-${seed}`;
}
