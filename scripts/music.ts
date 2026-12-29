import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TRACKS, type Track } from './tracks.ts';

/**
 * Turn the recordings in `music/` into loops for the game, and what leads into them: `npm run music`. Needs ffmpeg.
 *
 * They are FLAC, because it keeps every sample and nothing else. MP3 and AAC add silence at
 * both ends, and browsers do not agree on how much of that to take off again.
 */

const ROOT = join(import.meta.dirname, '..');
const RATE = 44_100;
const CHANNELS = 2;
/** Loudest sample allowed, just under full scale. */
const CEILING = 0.98;
/** Samples by which every MP3 decoder is late, on top of the silence that the encoder put first. */
const DECODER_DELAY = 529;
/** Time around the seam that is compared with the rest of the track, in samples. */
const WINDOW = RATE / 100;

const run = (program: string, args: readonly string[], input?: Uint8Array): Buffer =>
  execFileSync(program, args, { cwd: ROOT, maxBuffer: 2 ** 30, stdio: ['pipe', 'pipe', 'inherit'], ...(input && { input }) });

/** A WAV has exactly what was exported, so it is better than an MP3. */
function findRecording({ source }: Track): string {
  const found = ['.wav', '.mp3'].map((ending) => source + ending).find((path) => existsSync(join(ROOT, path)));
  if (!found) throw new Error(`There is no ${source}.wav or ${source}.mp3`);
  return found;
}

/** Every sample of a file, left and right in turn. */
function decode(path: string): Float32Array {
  const raw = ['-f', 'f32le', '-ac', String(CHANNELS), '-ar', String(RATE), '-'];
  const bytes = run('ffmpeg', ['-v', 'error', '-i', path, ...raw]);
  return new Float32Array(new Uint8Array(bytes).buffer);
}

/**
 * An MP3 has silence at both ends, and a WAV does not. GarageBand and iTunes note how much the
 * encoder added in a tag of their own, which ffmpeg ignores. The numbers are hexadecimal: a zero, the silence before, the silence after, the length.
 */
function withoutPadding(samples: Float32Array, path: string): Float32Array {
  if (!path.endsWith('.mp3')) return samples;
  const tags = run('ffprobe', ['-v', 'error', '-show_entries', 'format_tags=iTunSMPB', '-of', 'csv=p=0', path]);
  const [, before, , length] = tags.toString('utf8').trim().split(/\s+/).map((part) => parseInt(part, 16));
  if (!before || !length) return samples;
  const start = before + DECODER_DELAY;
  return samples.subarray(start * CHANNELS, (start + length) * CHANNELS);
}

const lengthOf = ({ tempo, beatsPerBar, bars }: Track): number => Math.round((bars * beatsPerBar * 60 * RATE) / tempo);

/** Cut to length. For a loop, whatever comes after that is mixed into the start. */
function fit(samples: Float32Array, frames: number, isLoop: boolean): Float32Array {
  const size = frames * CHANNELS;
  if (samples.length < size) throw new Error(`Only ${samples.length / CHANNELS} samples long, which is less than ${frames}`);
  const looped = samples.slice(0, size);
  if (!isLoop && samples.length > size) throw new Error(`${samples.length / CHANNELS - frames} samples too long to be played once`);
  for (let i = size; i < samples.length; i++) (looped[i % size] as number) += samples[i] as number;
  const peak = looped.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
  return peak > CEILING ? looped.map((sample) => (sample * CEILING) / peak) : looped;
}

function encode(samples: Float32Array, path: string): void {
  mkdirSync(dirname(join(ROOT, path)), { recursive: true });
  const raw = ['-f', 'f32le', '-ac', String(CHANNELS), '-ar', String(RATE), '-i', '-'];
  const flac = ['-c:a', 'flac', '-sample_fmt', 's16', '-compression_level', '12', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact'];
  run('ffmpeg', ['-v', 'error', '-y', ...raw, ...flac, path], new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength));
}

/** Compare the seam where one recording goes over into another, or into itself, with what goes on elsewhere. */
function checkSeam(before: Float32Array, after: Float32Array): void {
  const frames = after.length / CHANNELS;
  /** Frame 0 is the first after the seam, and those before it are the end of what came first. */
  const at = (frame: number, channel: number) =>
    (frame < 0 ? before[before.length + frame * CHANNELS + channel] : after[(frame % frames) * CHANNELS + channel]) as number;
  const channels = Array.from({ length: CHANNELS }, (_, channel) => channel);
  /** The most that any channel moves from the sample before. */
  const step = (frame: number) => Math.max(...channels.map((c) => Math.abs(at(frame, c) - at(frame - 1, c))));
  /** How sharply the waveform turns, which a click stands out in even among loud, low notes. */
  const bend = (frame: number) =>
    Math.max(...channels.map((c) => Math.abs(at(frame + 1, c) - 2 * at(frame, c) + at(frame - 1, c))));
  const level = (from: number) => {
    let sum = 0;
    for (let i = from; i < from + WINDOW; i++) for (const c of channels) sum += at(i, c) ** 2;
    return 10 * Math.log10(sum / (WINDOW * CHANNELS) + 1e-12);
  };
  const share = (value: number, of: (frame: number) => number) => {
    let below = 0;
    for (let i = 1; i < frames - 1; i++) if (of(i) <= value) below++;
    return `${((100 * below) / (frames - 2)).toFixed(1)}% of the track is at or below this`;
  };
  const seamStep = step(0);
  const seamBend = Math.max(bend(-1), bend(0));
  console.log(`  step at the seam ${seamStep.toFixed(5)}: ${share(seamStep, step)}`);
  console.log(`  bend at the seam ${seamBend.toFixed(5)}: ${share(seamBend, bend)}`);
  console.log(`  level over 10 ms before ${level(-WINDOW).toFixed(1)} dB, after ${level(0).toFixed(1)} dB`);
}

/** Decode a finished asset, make sure of its length and say what is in it. */
function check(path: string, frames: number): Float32Array {
  const samples = decode(path);
  if (samples.length !== frames * CHANNELS) throw new Error(`${path} has ${samples.length / CHANNELS} samples, not ${frames}`);
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  console.log(`${path}: ${frames} samples, ${(frames / RATE).toFixed(4)} s, ${Math.round(statSync(join(ROOT, path)).size / 1024)} kB`);
  console.log(`  peak ${(20 * Math.log10(peak)).toFixed(2)} dB`);
  return samples;
}

const made = new Map<string, Float32Array>();
for (const track of TRACKS) {
  const frames = lengthOf(track);
  const recording = findRecording(track);
  console.log(`From ${recording}`);
  encode(fit(withoutPadding(decode(recording), recording), frames, !track.leadsInto), track.asset);
  made.set(track.asset, check(track.asset, frames));
}
// Once they are all there, since one may lead into another that comes later.
for (const { asset, leadsInto = asset } of TRACKS) {
  console.log(`From the end of ${asset} to the start of ${leadsInto}`);
  checkSeam(made.get(asset) as Float32Array, made.get(leadsInto) as Float32Array);
}
