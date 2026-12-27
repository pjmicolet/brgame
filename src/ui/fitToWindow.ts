import { SCREEN } from './screen.ts';

/** Draw the canvas at a whole number of device pixels per game pixel, centred in the window. */
export function fitToWindow(canvas: HTMLCanvasElement): void {
  const ratio = window.devicePixelRatio || 1;
  const width = window.innerWidth * ratio;
  const height = window.innerHeight * ratio;
  const scale = Math.max(1, Math.floor(Math.min(width / SCREEN.width, height / SCREEN.height)));
  const { style } = canvas;
  style.position = 'absolute';
  style.width = `${(SCREEN.width * scale) / ratio}px`;
  style.height = `${(SCREEN.height * scale) / ratio}px`;
  style.left = `${Math.max(0, Math.floor((width - SCREEN.width * scale) / 2)) / ratio}px`;
  style.top = `${Math.max(0, Math.floor((height - SCREEN.height * scale) / 2)) / ratio}px`;
}
