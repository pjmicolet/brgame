import * as Phaser from 'phaser';
import { fitToWindow } from './fitToWindow.ts';
import { MapScene } from './mapScene.ts';
import ambushTheme from './music/encounter-killer.flac';
import encounterAggressive from './music/encounter-aggressive.flac';
import encounterNormal from './music/encounter-normal.flac';
import encounterScared from './music/encounter-scared.flac';
import encounterSuspicious from './music/encounter-suspicious.flac';
import hospitalIntro from './music/hospital-intro.flac';
import hospitalMain from './music/hospital-main.flac';
import openingTheme from './music/opening.flac';
import worldTheme from './music/world.flac';
import { openMusic } from './openMusic.ts';
import { SCREEN } from './screen.ts';
import { prepare } from './startup.ts';
import { Watch } from './watch.ts';

// First, so that nothing goes wrong unseen.
const watch = new Watch();
// The other large places play the hospital's, until they have their own.
const music = openMusic(worldTheme, { hospital: { intro: hospitalIntro, main: hospitalMain } }, openingTheme, ambushTheme, {
  normal: encounterNormal,
  suspicious: encounterSuspicious,
  aggressive: encounterAggressive,
  scared: encounterScared,
});
const scene = new MapScene(await prepare(), music);
watch.witness = scene;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: SCREEN.width,
  height: SCREEN.height,
  pixelArt: true,
  // Scaling is done by `fitToWindow`, because Phaser's own modes allow fractions.
  scale: { mode: Phaser.Scale.NONE },
  banner: false,
  // `Music` does without Phaser, which starts sound before a key is pressed, and browsers warn about that.
  audio: { noAudio: true },
  scene,
});
watch.stop = () => {
  music.setLoudness('silent');
  game.loop.stop();
};

game.events.once(Phaser.Core.Events.READY, () => {
  const fit = () => fitToWindow(game.canvas);
  fit();
  window.addEventListener('resize', fit);
  watch.watchCanvas(game.canvas);
});
