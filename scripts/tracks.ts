/** The game's music. After changing this or anything in `music/`, run `npm run music`. */
export interface Track {
  /** The recording to make it from, without `.wav` or `.mp3`. If there are both, the WAV is used. */
  source: string;
  /** What the game plays. */
  asset: string;
  /** Beats per minute. */
  tempo: number;
  beatsPerBar: number;
  /** How long the loop is. What the recording has after that rings on over the start. */
  bars: number;
}

export const TRACKS: readonly Track[] = [
  { source: 'music/world_music', asset: 'src/ui/music/world.flac', tempo: 90, beatsPerBar: 4, bars: 16 },
];
