import * as Phaser from 'phaser';
import {
  clockAt,
  CONFIG,
  createGame,
  hasDeparted,
  isAlive,
  isStarving,
  actionCost,
  isWalkable,
  step,
  terrainAt,
  visibleSites,
  type Action,
  type Contestant,
  type Direction,
  type GameState,
  type Position,
  type StepResult,
} from '../sim/index.ts';
import { directionOf, letterOf, WalkKeys } from './controls.ts';
import { activeQuadrants, riskOf } from './danger.ts';
import { DIRECTIONS, facingTowards, moveCursor, nextTile, turned } from './directions.ts';
import { drawFirstPerson } from './firstPerson.ts';
import { paintGround } from './ground.ts';
import { wrapText } from './glyphs.ts';
import { drawHud, MESSAGE_LINES, MESSAGE_WIDTH, type MapMenu, type Menu } from './hud.ts';
import { remember } from './memory.ts';
import { describeRejection, describeStart, describeStep, playerEvents } from './messages.ts';
import { draftFor, editDraft, saveDraft } from './noteEditor.ts';
import { NO_NOTES, removeNote, type MapNotes } from './notes.ts';
import { createPalette, CYCLE_FRAMES, type Palette } from './palette.ts';
import { placeScenery } from './scenery.ts';
import { SCREEN, TILE, VIEW_HEIGHT } from './screen.ts';
import { chooseContestants, chooseSeed } from './seed.ts';

import { drawWorld, type Walker, type World } from './worldView.ts';

/** Real time to walk one tile. */
const WALK_MS = 170;
/** Pause after walking into something, so a held key does not hammer at it. */
const BLOCKED_MS = 200;
/** Time to fade out, and again to fade in, around an action that takes hours. */
const FADE_MS = 260;
const SLEEP_FADE_MS = 600;
const MESSAGE_MS = 5000;
const NIGHTFALL_MS = 1200;
const NIGHTFALL_STEPS = 8;
const WATER_FRAME_MS = 320;
/** Time that anything flashing on a menu stays in one colour. */
const BLINK_MS = 400;
const USUAL_SLEEP_HOURS = 8;

/** Where on a tile someone stands, in ground pixels from its north-west corner. */
const FOOTING = { x: TILE / 2, y: 12 };

const ACTION_KEYS: Readonly<Record<string, Action>> = {
  E: { type: 'search' },
  F: { type: 'scan' },
  R: { type: 'rest' },
  C: { type: 'eat' },
};

/** The key that opened a menu also closes it. */
const MENU_KEYS: Readonly<Record<Menu['type'], string | null>> = {
  help: 'H',
  sleep: 'T',
  map: 'M',
  bag: 'B',
  danger: null,
  note: null,
  look: 'F',
};

/** Quarter turns to the right for each direction key while looking around. */
const TURNS: Readonly<Record<Direction, number>> = { north: 0, east: 1, south: 2, west: -1 };

interface Walk {
  from: Position;
  to: Position;
  /** From 0 to 1. */
  progress: number;
}

/** Walking around the island. The sim decides what happens; this shows it. */
export class MapScene extends Phaser.Scene {
  private state!: GameState;
  private notes: MapNotes = NO_NOTES;
  private world!: World;

  private view!: Phaser.Textures.CanvasTexture;
  private viewImage!: ImageData;
  private viewPixels!: Uint32Array;
  private hud!: Phaser.Textures.CanvasTexture;
  private curtain!: Phaser.GameObjects.Rectangle;

  private readonly walkKeys = new WalkKeys();
  private facing: Direction = 'south';
  private walk: Walk | null = null;
  private strides = 0;
  private blockedFor = 0;
  /** An action key pressed in the middle of a step. */
  private waitingKey: string | null = null;
  private busy = false;
  private menu: Menu | null = null;

  /** Lines still to show, a screenful at a time. */
  private message: string[] = [];
  private messageFor = 0;
  private hudIsStale = true;
  private blink = false;

  private night = 0;
  private palette!: Palette;
  private paletteKey = '';
  /** What the first-person view last showed. Empty when it is not open. */
  private lookKey = '';

  constructor() {
    super('map');
  }

  create(): void {
    const { search } = window.location;
    const contestants = chooseContestants(search);
    this.state = createGame(chooseSeed(search), contestants ? { contestants } : {});
    this.notes = NO_NOTES;
    const { map } = this.state;
    this.world = {
      ground: paintGround(map),
      scenery: placeScenery(map, visibleSites(this.state, this.state.playerId)),
      closed: activeQuadrants(this.state),
    };
    this.night = this.isNight() ? 1 : 0;

    this.view = this.addCanvas('view', SCREEN.width, VIEW_HEIGHT);
    this.viewImage = this.view.context.createImageData(SCREEN.width, VIEW_HEIGHT);
    this.viewPixels = new Uint32Array(this.viewImage.data.buffer);
    this.curtain = this.add
      .rectangle(0, 0, SCREEN.width, VIEW_HEIGHT, 0x000000)
      .setOrigin(0)
      .setAlpha(0);
    this.hud = this.addCanvas('hud', SCREEN.width, SCREEN.height);

    const keyboard = this.input.keyboard;
    keyboard?.on('keydown', (event: KeyboardEvent) => this.onKeyDown(event));
    keyboard?.on('keyup', (event: KeyboardEvent) => this.walkKeys.release(event.code));
    this.game.events.on(Phaser.Core.Events.BLUR, () => this.walkKeys.clear());

    this.say(describeStart(this.state));
  }

  override update(time: number, delta: number): void {
    this.updateMessage(delta);
    this.updateWalk(delta);
    this.updatePalette(time, delta);

    this.drawView();

    const blink = Math.floor(time / BLINK_MS) % 2 === 0;
    if (this.hudIsStale || (this.isFlashing() && blink !== this.blink)) {
      this.blink = blink;
      const { state, player, message, menu, notes } = this;
      const { ground } = this.world;
      drawHud(this.hud.context, {
        state,
        player,
        message: message.slice(0, MESSAGE_LINES),
        menu,
        ground,
        notes,
        blink,
      });
      this.hud.refresh();
      this.hudIsStale = false;
    }
  }

  private drawView(): void {
    if (this.menu?.type === 'look') {
      const { facing } = this.menu;
      // Nothing moves in this view but the water, so it only needs drawing now and then.
      const key = `${this.paletteKey}/${facing}`;
      if (key === this.lookKey) return;
      this.lookKey = key;
      drawFirstPerson(this.viewPixels, this.world, this.player.position, facing, this.palette);
    } else {
      this.lookKey = '';
      drawWorld(this.viewPixels, this.world, this.walker(), this.palette);
    }
    this.view.context.putImageData(this.viewImage, 0, 0);
    this.view.refresh();
  }

  private isFlashing(): boolean {
    const type = this.menu?.type;
    const flashes = type === 'map' || type === 'note' || type === 'look';
    return flashes || isStarving(this.player, this.state.time);
  }

  private addCanvas(key: string, width: number, height: number): Phaser.Textures.CanvasTexture {
    const texture = this.textures.createCanvas(key, width, height);
    if (!texture) throw new Error(`Could not create the "${key}" texture`);
    this.add.image(0, 0, key).setOrigin(0);
    return texture;
  }

  private get player(): Contestant {
    return this.state.contestants[this.state.playerId] as Contestant;
  }

  private isNight(): boolean {
    return clockAt(this.state.time).isNight;
  }

  // Input

  private onKeyDown(event: KeyboardEvent): void {
    const { code } = event;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.menu?.type === 'note' || directionOf(code) || code === 'Space') event.preventDefault();
    if (this.menu) {
      this.onMenuKey(this.menu, event);
    } else if (!event.repeat) {
      if (directionOf(code)) this.walkKeys.press(code);
      else if (this.walk) this.waitingKey = letterOf(event);
      else this.onActionKey(letterOf(event));
    }
  }

  private onActionKey(key: string): void {
    if (this.busy) return;
    const action = ACTION_KEYS[key];
    if (action) this.attempt(action);
    else if (key === 'H') this.openMenu({ type: 'help' });
    else if (key === 'B') this.openMenu({ type: 'bag' });
    else if (key === 'M') this.openMenu({ type: 'map', cursor: this.player.position });
    else if (key === 'N') this.writeNote(this.player.position, null);
    else if (key === 'T') {
      const hours = Math.min(USUAL_SLEEP_HOURS, CONFIG.actions.maxSleepHours);
      this.openMenu({ type: 'sleep', hours });
    }
  }

  private onMenuKey(menu: Menu, event: KeyboardEvent): void {
    const { code, repeat: isRepeat } = event;
    const key = letterOf(event);
    if (menu.type === 'note') {
      this.onNoteKey(menu, event);
      return;
    }
    const direction = directionOf(code);
    const isConfirm = code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
    if (menu.type === 'map' && direction) {
      this.openMenu({ type: 'map', cursor: moveCursor(menu.cursor, direction, event.shiftKey) });
    } else if (menu.type === 'sleep' && direction) {
      const change = direction === 'north' || direction === 'east' ? 1 : -1;
      const hours = Math.min(CONFIG.actions.maxSleepHours, Math.max(1, menu.hours + change));
      this.openMenu({ type: 'sleep', hours });
    } else if (isRepeat) {
      return;
    } else if (menu.type === 'look' && direction) {
      this.openMenu({ ...menu, facing: turned(menu.facing, TURNS[direction]) });
    } else if (menu.type === 'look' && (isConfirm || code === 'Escape' || key === MENU_KEYS.look)) {
      this.facing = menu.facing;
      this.openMenu(null);
      this.messageFor = MESSAGE_MS;
    } else if (menu.type === 'sleep' && isConfirm) {
      this.openMenu(null);
      this.attempt({ type: 'sleep', hours: menu.hours });
    } else if (menu.type === 'map' && isConfirm) {
      this.writeNote(menu.cursor, menu);
    } else if (menu.type === 'map' && key === 'N') {
      const cursor = this.player.position;
      this.writeNote(cursor, { type: 'map', cursor });
    } else if (menu.type === 'map' && (code === 'Backspace' || code === 'Delete')) {
      this.notes = removeNote(this.notes, menu.cursor, 'player');
      this.hudIsStale = true;
    } else if (menu.type === 'danger' && isConfirm) {
      this.openMenu(null);
      this.perform(menu.action);
    } else if (code === 'Escape' || key === MENU_KEYS[menu.type]) {
      this.openMenu(null);
    }
  }

  private writeNote(place: Position, back: MapMenu | null): void {
    this.openMenu({ type: 'note', draft: draftFor(this.notes, place), back });
  }

  /** While a note is being typed, every other key is part of the text. */
  private onNoteKey(menu: Extract<Menu, { type: 'note' }>, { key, repeat }: KeyboardEvent): void {
    if (key === 'Escape') {
      this.openMenu(menu.back);
    } else if (key === 'Enter') {
      if (repeat) return;
      this.notes = saveDraft(this.notes, menu.draft, this.state.time);
      this.openMenu(menu.back);
      if (!menu.back) this.say('You note this place on your map.');
    } else {
      this.openMenu({ ...menu, draft: editDraft(menu.draft, key) });
    }
  }

  private openMenu(menu: Menu | null): void {
    this.menu = menu;
    this.walkKeys.clear();
    this.hudIsStale = true;
  }

  // Actions

  /** Take an action, asking first if it would get the player killed by a danger zone. */
  private attempt(action: Action, progress = 0): void {
    const { state, player } = this;
    const canAct = isAlive(player) && hasDeparted(player, state.time);
    const risk = canAct ? riskOf(state, player, action) : null;
    if (!risk) {
      this.perform(action, progress);
      return;
    }
    if (action.type === 'move') this.facing = action.direction;
    this.openMenu({ type: 'danger', action, risk });
  }

  private perform(action: Action, progress = 0): void {
    if (action.type === 'move') this.startWalk(action, progress);
    else this.spendTime(action);
  }

  /** Take an action that lasts hours, hiding the jump in time behind a fade. */
  private spendTime(action: Action): void {
    const result = step(this.state, action);
    if (!result.ok) {
      this.say(describeRejection(isAlive(this.player) ? result.reason : 'dead'));
      return;
    }
    this.busy = true;
    this.tweens.add({
      targets: this.curtain,
      alpha: 1,
      duration: action.type === 'sleep' ? SLEEP_FADE_MS : FADE_MS,
      ease: 'Stepped',
      easeParams: [5],
      yoyo: true,
      onYoyo: () => {
        // Do not leave an old result on screen if there is nothing to say about this one.
        this.say('');
        this.accept(action, result);
        this.lookAround(result);
        this.night = this.isNight() ? 1 : 0;
      },
      onComplete: () => {
        this.busy = false;
      },
    });
  }

  private startWalk(action: Extract<Action, { type: 'move' }>, progress: number): void {
    this.facing = action.direction;
    const from = this.player.position;
    const result = step(this.state, action);
    if (!result.ok) {
      this.blockedFor = BLOCKED_MS;
      this.say(describeRejection(isAlive(this.player) ? result.reason : 'dead'));
      return;
    }
    this.accept(action, result);
    this.walk = { from, to: this.player.position, progress };
    this.strides++;
  }

  private accept(action: Action, { state, events }: Extract<StepResult, { ok: true }>): void {
    const before = this.state;
    const place = this.player.position;
    // Anything after the action itself, such as a collapse, comes later than what was seen.
    const time = before.time + actionCost(this.player, action);
    const known = this.player.discovered.length;

    this.state = state;
    this.world.closed = activeQuadrants(state);
    const sites = visibleSites(state, state.playerId);
    if (this.player.discovered.length !== known) {
      this.world.scenery = placeScenery(state.map, sites);
    }
    this.notes = remember(this.notes, playerEvents(state, events), { place, time, sites });
    this.hudIsStale = true;
    const message = describeStep(before, state, events);
    if (message) this.say(message);
  }

  /** Show what a scan saw, unless something came of it that the player should see from outside. */
  private lookAround({ state, events }: Extract<StepResult, { ok: true }>): void {
    const own = playerEvents(state, events);
    const [scan] = own;
    if (scan?.type !== 'scanned' || own.length > 1 || state.outcome !== null) return;
    const found = scan.discovered;
    const first = visibleSites(state, state.playerId).find(({ id }) => found.includes(id));
    const { position } = this.player;
    const facing = first ? facingTowards(position, first.position) : this.facing;
    this.openMenu({ type: 'look', facing, found });
  }

  private say(message: string): void {
    this.message = wrapText(message, MESSAGE_WIDTH);
    this.messageFor = MESSAGE_MS;
    this.hudIsStale = true;
  }

  // Animation

  private updateMessage(delta: number): void {
    // While looking around, what was seen stays up for as long as the player looks.
    if (this.message.length === 0 || this.menu?.type === 'look') return;
    this.messageFor -= delta;
    if (this.messageFor > 0) return;
    this.message = this.message.slice(MESSAGE_LINES);
    this.messageFor = MESSAGE_MS;
    this.hudIsStale = true;
  }

  private updateWalk(delta: number): void {
    this.blockedFor = Math.max(0, this.blockedFor - delta);
    let spare = 0;
    if (this.walk) {
      this.walk.progress += delta / WALK_MS;
      if (this.walk.progress < 1) return;
      // Carry what is left into the next step, so walking on stays perfectly even.
      spare = Math.min(0.9, this.walk.progress - 1);
      this.walk = null;
    }
    if (this.waitingKey) {
      const code = this.waitingKey;
      this.waitingKey = null;
      this.onActionKey(code);
    }
    if (this.busy || this.menu || this.blockedFor > 0) return;
    const direction = this.walkKeys.next();
    if (direction) this.attempt({ type: 'move', direction }, spare);
  }

  private walker(): Walker {
    const { walk, facing } = this;
    const { from, to, progress } = walk ?? {
      from: this.player.position,
      to: this.player.position,
      progress: 1,
    };
    const foot = this.strides % 2 === 0 ? 1 : 2;
    return {
      x: (from.x + (to.x - from.x) * progress) * TILE + FOOTING.x,
      y: (from.y + (to.y - from.y) * progress) * TILE + FOOTING.y,
      facing,
      isInside: !hasDeparted(this.player, this.state.time),
      frame: walk && progress < 0.6 ? foot : 0,
      standing: walk ? null : { tile: to, blocked: this.blockedSides(to) },
    };
  }

  private blockedSides(tile: Position): Direction[] {
    const { map } = this.state;
    return DIRECTIONS.filter((side) => !isWalkable(terrainAt(map, nextTile(tile, side))));
  }

  private updatePalette(time: number, delta: number): void {
    const target = this.isNight() && !this.busy ? 1 : this.busy ? this.night : 0;
    const change = delta / NIGHTFALL_MS;
    this.night = target > this.night ? Math.min(target, this.night + change) : Math.max(target, this.night - change);

    const night = Math.round(this.night * NIGHTFALL_STEPS) / NIGHTFALL_STEPS;
    const frame = Math.floor(time / WATER_FRAME_MS) % CYCLE_FRAMES;
    const key = `${night}/${frame}`;
    if (key === this.paletteKey) return;
    this.palette = createPalette(night, frame);
    this.paletteKey = key;
  }
}
