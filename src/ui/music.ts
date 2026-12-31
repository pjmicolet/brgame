import type { EncounterMood, LargeLook } from '../sim/index.ts';
import type { Facing } from './encounterMusic.ts';
import { MUSIC_FADE_MS, Track } from './musicTrack.ts';
import type { StorageLike } from './recorder.ts';
import type { SoundContext } from './soundContext.ts';

export { MUSIC_FADE_MS };

/** `quiet` is for searching a place. `silent` keeps the place in the music, to go on from there. */
export type Loudness = 'full' | 'quiet' | 'silent';

/** Whose music it is: the island's, a large place's by its look, that of the pages before a run, of a killer's ambush, or of any other encounter. */
export type Theme = 'world' | LargeLook | 'opening' | 'ambush' | 'encounter';

/** What is played once on the way into a large place, and the loop that follows. */
type PlaceFiles = readonly [intro: ArrayBuffer, main: ArrayBuffer];

/** Time to go from one arrangement of the encounter's music to another. */
export const CROSSFADE_MS = 400;
/** The order of the layers of that music. */
const MOODS: readonly EncounterMood[] = ['normal', 'suspicious', 'aggressive', 'scared'];
/** How much of the recording's own volume each comes out at. */
const GAINS: Readonly<Record<Loudness, number>> = { full: 0.4, quiet: 0.16, silent: 0 };
/** Muting and leaving the tab should feel like a switch, but without a click. */
const SWITCH_FADE_MS = 80;
const MUTED_KEY = 'brgame.music-muted';

/** What this needs from the browser, so that tests can do without one. */
export interface MusicSource {
  load(): Promise<ArrayBuffer>;
  /** The music of the large places, for each look that has tracks of its own or lends them: see `largeArt.ts`. */
  places?: Readonly<Partial<Record<LargeLook, () => Promise<PlaceFiles>>>>;
  /** The loop for the pages before a run. */
  loadOpening?(): Promise<ArrayBuffer>;
  /** The loop for a killer's ambush. */
  loadAmbush?(): Promise<ArrayBuffer>;
  /** The piece for other encounters, in its arrangements: all of one length, so that they stay together. */
  loadEncounter?(): Promise<Readonly<Record<EncounterMood, ArrayBuffer>>>;
  /** Called on a key or click, because browsers allow no sound before that. */
  createContext(): SoundContext;
  storage: Pick<StorageLike, 'getItem' | 'setItem'> | null;
}

/**
 * The world theme, the music of the large places, the opening's, the ambush's and the encounters'. There is one of these for each page.
 * The world theme starts once and is never started again. A large place's starts over on each visit, and the others
 * each time, as is the encounters' for each new person. Each has a context of its own, which is suspended while it cannot be heard, so that it goes on from there.
 * Whatever goes wrong here, the game carries on without music.
 */
export class Music {
  private readonly source: MusicSource;
  private readonly world: Track;
  private readonly places: readonly (readonly [LargeLook, Track])[];
  private readonly opening: Track | null;
  private readonly ambush: Track | null;
  private readonly encounterTrack: Track | null;
  /** Whom the encounter's music was last for. */
  private facing: Facing | null = null;
  private loudness: Loudness = 'silent';
  private theme: Theme = 'world';
  private isNewVisit = false;
  private muted = false;
  private isHidden = false;

  constructor(source: MusicSource) {
    this.source = source;
    const track = (theme: Theme, files: Promise<readonly ArrayBuffer[]>, isSudden: boolean, isLayered = false) =>
      new Track(files, () => source.createContext(), () => (this.theme === theme ? this.volume() : 0), isSudden, isLayered);
    this.world = track('world', source.load().then((file) => [file]), false);
    // The others are not faded in, which would take the edge off their first notes.
    this.places = Object.entries(source.places ?? {}).map(([look, load]) => [look as LargeLook, track(look as LargeLook, load(), true)]);
    const opening = source.loadOpening?.().then((file) => [file]);
    this.opening = opening ? track('opening', opening, true) : null;
    const ambush = source.loadAmbush?.().then((file) => [file]);
    this.ambush = ambush ? track('ambush', ambush, true) : null;
    const encounter = source.loadEncounter?.().then((files) => MOODS.map((mood) => files[mood]));
    this.encounterTrack = encounter ? track('encounter', encounter, true, true) : null;
    try {
      this.muted = source.storage?.getItem(MUTED_KEY) === 'yes';
    } catch {
      // Not remembered, then.
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /**
   * Can be called as often as is convenient. `loudness` is that of the `theme` that goes with what is on screen,
   * and `facing` says whose the encounter's music is and in which arrangement.
   */
  setLoudness(loudness: Loudness, theme: Theme = this.theme, facing: Facing | null = null): void {
    const who = facing ?? this.facing;
    const isOther = who?.otherId !== this.facing?.otherId || who?.since !== this.facing?.since;
    const isChanged = isOther || who?.mood !== this.facing?.mood;
    if (loudness === this.loudness && theme === this.theme && !isChanged && !this.isNewVisit) return;
    this.loudness = loudness;
    this.theme = theme;
    this.facing = who;
    this.isNewVisit = false;
    // Somebody else gets the piece from its beginning.
    if (isOther) this.encounterTrack?.end(MUSIC_FADE_MS);
    if (who) this.encounterTrack?.mix(MOODS.indexOf(who.mood), CROSSFADE_MS);
    this.update(MUSIC_FADE_MS);
  }

  /** Another run is on screen, so what it has is not the same visit, opening or ambush as before. */
  newVisit(): void {
    for (const [, track] of this.places) track.end(MUSIC_FADE_MS);
    this.opening?.end(MUSIC_FADE_MS);
    this.ambush?.end(MUSIC_FADE_MS);
    this.encounterTrack?.end(MUSIC_FADE_MS);
    this.isNewVisit = true;
  }

  toggleMute(): void {
    this.muted = !this.muted;
    try {
      this.source.storage?.setItem(MUTED_KEY, this.muted ? 'yes' : 'no');
    } catch {
      // It still works until the page is closed.
    }
    this.update(SWITCH_FADE_MS);
  }

  /** Nothing is heard from a tab in the background, and all of it goes on from where it was when that is back. */
  setHidden(isHidden: boolean): void {
    if (isHidden === this.isHidden) return;
    this.isHidden = isHidden;
    this.update(SWITCH_FADE_MS);
  }

  /** Call on every key and click. The first starts the music, and later ones bring it back if the browser stopped it. */
  onGesture(): void {
    this.world.onGesture();
    for (const [, track] of this.places) track.onGesture();
    this.opening?.onGesture();
    this.ambush?.onGesture();
    this.encounterTrack?.onGesture();
  }

  private volume(): number {
    return this.muted || this.isHidden ? 0 : GAINS[this.loudness];
  }

  private update(duration: number): void {
    // An encounter only interrupts a visit to a large place, whose music goes on afterwards.
    const isInterruption = this.theme === 'ambush' || this.theme === 'encounter';
    for (const [look, track] of this.places) if (this.theme !== look && !isInterruption) track.end(duration);
    if (this.theme !== 'opening') this.opening?.end(duration);
    if (this.theme !== 'ambush') this.ambush?.end(duration);
    if (this.theme !== 'encounter') this.encounterTrack?.end(duration);
    this.world.head(duration);
    for (const [, track] of this.places) track.head(duration);
    this.opening?.head(duration);
    this.ambush?.head(duration);
    this.encounterTrack?.head(duration);
  }
}
