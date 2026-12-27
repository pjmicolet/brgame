import * as Phaser from 'phaser';
import { fitToWindow } from './fitToWindow.ts';
import { MapScene } from './mapScene.ts';
import { SCREEN } from './screen.ts';
import { prepare } from './startup.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: SCREEN.width,
  height: SCREEN.height,
  pixelArt: true,
  // Scaling is done by `fitToWindow`, because Phaser's own modes allow fractions.
  scale: { mode: Phaser.Scale.NONE },
  banner: false,
  // There is no sound yet, and browsers warn about audio that starts before a key is pressed.
  audio: { noAudio: true },
  scene: new MapScene(await prepare()),
});

game.events.once(Phaser.Core.Events.READY, () => {
  const fit = () => fitToWindow(game.canvas);
  fit();
  window.addEventListener('resize', fit);
});
