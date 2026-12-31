/** The game's music. After changing this or anything in `music/`, run `npm run music`. */
export interface Track {
  /** The recording to make it from, without `.wav` or `.mp3`. If there are both, the WAV is used. */
  source: string;
  /** What the game plays. */
  asset: string;
  /** Beats per minute. */
  tempo: number;
  beatsPerBar: number;
  /** How long it is. What a loop's recording has after that rings on over the start. */
  bars: number;
  /** For one that is played once, and not looped: the asset that follows it. */
  leadsInto?: string;
}

export const TRACKS: readonly Track[] = [
  { source: 'music/starting_sequence', asset: 'src/ui/music/opening.flac', tempo: 120, beatsPerBar: 4, bars: 6 },
  { source: 'music/world_music', asset: 'src/ui/music/world.flac', tempo: 90, beatsPerBar: 4, bars: 16 },
  { source: 'music/hospital_intro', asset: 'src/ui/music/hospital-intro.flac', tempo: 90, beatsPerBar: 4, bars: 4, leadsInto: 'src/ui/music/hospital-main.flac' },
  { source: 'music/hospital_main', asset: 'src/ui/music/hospital-main.flac', tempo: 90, beatsPerBar: 4, bars: 16 },
  { source: 'music/encounter_killer', asset: 'src/ui/music/encounter-killer.flac', tempo: 130, beatsPerBar: 4, bars: 16 },
  // One piece in four arrangements, which are played together: they have to stay the same length.
  ...['normal', 'suspicious', 'aggressive', 'scared'].map((mood) => ({
    source: `music/encounter_${mood}`, asset: `src/ui/music/encounter-${mood}.flac`, tempo: 100, beatsPerBar: 4, bars: 12,
  })),
];
