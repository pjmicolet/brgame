import * as Phaser from 'phaser';
import { MapScene } from './mapScene.ts';
import { fitToWindow, SCREEN } from './screen.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: SCREEN.width,
  height: SCREEN.height,
  pixelArt: true,
  // Scaling is done by `fitToWindow`, because Phaser's own modes allow fractions.
  scale: { mode: Phaser.Scale.NONE },
  banner: false,
  scene: MapScene,
});

game.events.once(Phaser.Core.Events.READY, () => {
  const fit = () => fitToWindow(game.canvas);
  fit();
  window.addEventListener('resize', fit);
});
