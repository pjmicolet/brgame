import * as Phaser from 'phaser';
import {
  actionCost,
  checkScenario,
  clockAt,
  boatView,
  companionsView,
  sleepersLeftBehind,
  CONFIG,
  harbourView,
  hasDeparted,
  isAlive,
  lockedDoorView,
  isStarving,
  isWalkable,
  terrainAt,
  visibleScene,
  visibleSites,
  walkView,
  type Action,
  type Contestant,
  type ContestantEvent,
  type Direction,
  type GameEvent,
  type GameOptions,
  type GameState,
  type PlaceId,
  type Position,
  type Replay,
  type Scene,
  type ScenarioId,
  type WalkView,
} from '../sim/index.ts';
import { openedSpots, visitTo } from './visits.ts';
import { writeAnnouncement } from './announcement.ts';
import { buildingFor } from './crawl/art.ts';
import { Corridor } from './crawl/corridor.ts';
import { sideOf, Walker as Feet, type Move } from './crawl/walker.ts';
import { Clicks, pressOf, type Click, type KeyPress } from './clicks.ts';
import { directionOf, isConfirmKey, letterOf, WalkKeys } from './controls.ts';
import { activeQuadrants, riskOf } from './danger.ts';
import { DIRECTIONS, facingTowards, moveCursor, nextTile, turned } from './directions.ts';
import { isAmbushOn } from './ambush.ts';
import { facingAfter, type Facing } from './encounterMusic.ts';
import { answerEncounter, choose, entriesOf, isDeciding, isOngoing, isUnanswered, needsPause, openScene, reopen, skipAhead, writeStep, type EncounterMenu, type EncounterPage, type StepScreen } from './encounterMenu.ts';
import { drawFightBackdrop, drawPeople, drawRunner, drawSoldiers, facingOf, pictureKey, drawLineUp } from './encounterPicture.ts';
import { drawFirstPerson } from './firstPerson.ts';
import { listEntries, steerGoals, type GoalMenu } from './goalMenu.ts';
import { paintGround } from './ground.ts';
import { wrapText } from './glyphs.ts';
import { LONGEST_COMMENT } from './flagBox.ts';
import { bagEntries } from './bag.ts';
import { BOAT_KEY, boatKey, boatPick, startBoat, type BoatStep } from './boat.ts';
import { harbourAction } from './harbour.ts';
import { collarAgain, collarClick, collarKey, startCollar, turnDigit, type CollarStep } from './collar.ts';
import { answerAttack, attackQuestion, companyEntries, type AttackAnswer } from './betrayal.ts';
import { drawHud, linesShown, MESSAGE_WIDTH, type AttackMenu, type MapMenu, type Menu, type QuestionMenu, type SleepersMenu } from './hud.ts';
import { tileAt } from './islandMap.ts';
import { describeRunning } from './onTheRun.ts';
import { readGrave } from './graves.ts';
import { NO_MEMORY, rememberAction, rememberStart, type Memory } from './memory.ts';
import { describeRejection, describeSigns, describeStep, playerEvents } from './messages.ts';
import { diedAsTimeRanOut } from './text.ts';
import { wasClubbed } from './shots.ts';
import { draftFor, editDraft, saveDraft, typeKey } from './noteEditor.ts';
import type { Loudness, Music, Theme } from './music.ts';
import { putNote, removeNote, type MapNotes } from './notes.ts';
import { createPalette, CYCLE_FRAMES, type Palette } from './palette.ts';
import { AROUND_KEY, PlaceMode, type Choice } from './placeMode.ts';
import { drawPointer, POINTER_SIZE } from './placeScreen.ts';
import { describeArrival } from './placeText.ts';
import { addProblem, isCrash, NO_VIEW, type Problem } from './problems.ts';
import type { Recording } from './recorder.ts';
import { pageAfter } from './reading.ts';
import { Party, type PartyMember } from './party.ts';
import { drawPartyInside } from './partyArt.ts';
import { SLEEPER_CHOICES } from './sleepers.ts';
import { answerClick, answerList, answerQuestion, BACK, QUESTION_MS, type Answer } from './question.ts';
import { RESUME_CHOICES, type ResumeMenu } from './resumeScreen.ts';
import type { FlagView } from './runUi.ts';
import {
  chosenScenario,
  isScenarioKey,
  openCategory,
  openScenarios,
  pickScenario,
  steerScenarios,
  type ScenarioKey,
  type ScenarioMenu,
} from './scenarioMenu.ts';
import { drawScenarios } from './scenarioScreen.ts';
import { placeScenery } from './scenery.ts';
import { SCREEN, TILE, toGamePixel, VIEW_HEIGHT, WINDOW, type Point } from './screen.ts';
import { chooseContestants, chooseSeed, givenSeed, randomSeed, readAsked, withScenario, withSeed } from './seed.ts';
import { Session, type PlayedStep, type Resumed, type Stepped } from './session.ts';
import { claim, download, type Startup } from './startup.ts';
import { writeOpening } from './story.ts';
import { ANNOUNCEMENT_WIDTH, END_CHOICES } from './storyScreens.ts';
import { describeLocked } from './lockedDoor.ts';
import { describeAhead } from './thingLabel.ts';
import { isFacingLocked } from './walkScreen.ts';
import { wasteOf } from './waste.ts';
import { linkWorkshop, readWorkshopLink } from './workshopLink.ts';
import type { Aftermath, Witness } from './watch.ts';
import { FOOTING } from './mapCamera.ts';
import { drawWorld, type Walker, type World } from './worldView.ts';
import { isAtLargePlace } from './largeWords.ts';
import { LARGE_ART } from './largeArt.ts';
import { lookOf, type LargeLook } from '../sim/index.ts';

/** Real time to walk one tile. */
const WALK_MS = 170;
/** Pause after walking into something, so a held key does not hammer at it. */
const BLOCKED_MS = 200;
/** Time to fade out, and again to fade in, around an action that takes hours. */
const FADE_MS = 260;
const SLEEP_FADE_MS = 600;
/** Time for the screen to close, and again to open, on the way into a place or another room. */
const DOORS_MS = 190;
/** Time spent looking through something, with the pointer busy. */
const INSPECT_MS = 260;
/** How long the screen flashes when the player is hit, and when a fight breaks out. */
const HIT_MS = 220;
const ALARM_MS = 320;
const CRITICAL_MS = 420;
const JOLT_MS = 40;
const JOLTS = 8;
const HURT_FLASH = 0xe04840;
const STRIKE_FLASH = 0xf0f0e0;
const MESSAGE_MS = 5000;
/** Time to take in what happened before the end screen covers it. */
const END_PAUSE_MS = 1800;
const ANNOUNCEMENT_PAUSE_MS = 350;
const NIGHTFALL_MS = 1200;
const NIGHTFALL_STEPS = 8;
const WATER_FRAME_MS = 320;
/** Time that anything flashing on a menu stays in one colour. */
const BLINK_MS = 400;
const USUAL_SLEEP_HOURS = 8;
const TOAST_MS = 2500;
const MUSIC_ON = 'Music on';
const MUSIC_OFF = 'Music off';
/** Time during which a new screen takes no clicks, so that a double click does not go through it. */
const NEW_SCREEN_MS = 250;
/** Real time in each frame for playing a recording back, leaving some to draw how far it is. */
const PLAYBACK_MS = 12;

/** Time to see someone turn up before the screen for dealing with them opens. */
const APPEAR_MS = 700;
/** After a pause, such as in another tab, walking goes on from where it was. */
const LONGEST_STRIDE = 100;
/** Keys for walking through a large place. */
const WALK_MOVES: Readonly<Record<string, Move>> = {
  ArrowUp: 'forward', KeyW: 'forward',
  ArrowDown: 'back', KeyS: 'back',
  ArrowLeft: 'turn-left', KeyA: 'turn-left',
  ArrowRight: 'turn-right', KeyD: 'turn-right',
  KeyQ: 'left', KeyE: 'right',
};
/** Where someone running from the player is in the picture, in pixels of the window, and how tall. */
const RUNNER = { middle: 120, feet: 108, height: 70 } as const;

const ACTION_KEYS: Readonly<Record<string, Action>> = {
  E: { type: 'enter' },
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
  'locked-door': null,
  collar: 'B',
  boat: BOAT_KEY,
  danger: null,
  waste: null,
  sleepers: null,
  sighting: null,
  news: null,
  company: 'G',
  attack: null,
  'goal-list': 'J',
  reading: null,
  encounter: null,
  note: null,
  look: 'F',
  opening: null,
  announcement: null,
  end: null,
  resume: null,
};

/** Quarter turns to the right for each direction key while looking around. */
const TURNS: Readonly<Record<Direction, number>> = { north: 0, east: 1, south: 2, west: -1 };

/** How far away the opening shows the base from. */
const BASE_VIEW_TILES = 5;

interface Flagging {
  comment: string;
  /** Taken when the key was pressed, since things may go on behind the box. */
  shown: GameState;
  view: Omit<FlagView, 'name'>;
}

interface Walk {
  from: Position;
  to: Position;
  /** From 0 to 1. */
  progress: number;
}

const isInWindow = ({ x, y }: Point): boolean =>
  x >= WINDOW.left && y >= WINDOW.top && x < WINDOW.left + WINDOW.width && y < WINDOW.top + WINDOW.height;

/** The encounter that is on screen, also behind a question about it. */
const encounterIn = (menu: Menu | null): EncounterMenu | null =>
  menu?.type === 'danger' ? menu.back : menu?.type === 'encounter' ? menu : null;

/** The page of it that is on screen. */
function encounterPage(menu: Menu | null): EncounterPage | null {
  const encounter = encounterIn(menu);
  return encounter?.pages[encounter.page] ?? null;
}

/** Talking to someone happens where they were met, so nothing slides shut in between. */
const stageOf = (page: EncounterPage | null): 'sight' | 'fight' | null => (page?.screen === 'talk' ? 'sight' : (page?.screen ?? null));

/** Whether this is an encounter that starts with the player being attacked. */
const isAttack = (menu: Menu | null): boolean => menu?.type === 'encounter' && (menu.pages[0]?.isAttack ?? false);

/** The player's health before whatever a page tells of. Null without one. */
const healthBefore = (page: EncounterPage | null): number | null => page && page.health + page.damage;

/** The same screen on its next page, or null after the last. */
function nextPage<T extends { page: number; pages: readonly unknown[] }>(menu: T): T | null {
  return menu.page < menu.pages.length - 1 ? { ...menu, page: menu.page + 1 } : null;
}

/** The look of the large place the player is in, or null outside them. */
const lookInside = (state: GameState): LargeLook | null => {
  const scene = visibleScene(state, state.playerId);
  return scene && lookOf(scene.placeKind);
};

/** Walking around the island. The sim decides what happens; this shows it. */
export class MapScene extends Phaser.Scene implements Witness {
  private readonly startup: Startup;
  private readonly music: Music;
  private session!: Session;
  /** A recording that is being played back to go on with it. */
  private playback: { steps: Generator<PlayedStep, Resumed>; last: PlayedStep | null } | null = null;
  /** The debug menu, which stands in for the whole game while it is open: there may be no run at all. */
  private scenarios: ScenarioMenu | null = null;
  /** What is on screen now. An action that fades out shows its result only half way through. */
  private state!: GameState;
  private memory: Memory = NO_MEMORY;
  private readonly place = new PlaceMode();
  private world!: World;

  /** What the player sees of the tiles around them, in a large place that is walked through. Null anywhere else. */
  private walked: WalkView | null = null;
  /** Kept from the state, not from the screen, which an encounter takes over. */
  private insideLook: LargeLook | null = null;
  /** A killer's ambush is being told, so its music is on. */
  private isAmbushed = false;
  /** Whose encounter's music is on, and how it sounds. */
  private faced: Facing | null = null;
  /** The glide from tile to tile. Null outside such a place. */
  private feet: Feet | null = null;
  private readonly corridor = new Corridor();
  private showsPlan = true;
  /** Someone who has just turned up, shown in the corridor before their screen opens. */
  private ahead: EncounterPage | null = null;
  /** Whether the message is about what was right in front, which is gone after a step. */
  private isAboutAhead = false;
  /** Whether the message tells of someone breaking in. */
  private isHeardBreakIn = false;

  private view!: Phaser.Textures.CanvasTexture;
  private viewImage!: ImageData;
  private viewPixels!: Uint32Array;
  private hud!: Phaser.Textures.CanvasTexture;
  private curtain!: Phaser.GameObjects.Rectangle;
  /** The two halves of a screen that slides shut. */
  private doors!: Phaser.GameObjects.Rectangle[];
  /** Covers everything for a moment when something hits hard. */
  private flash!: Phaser.GameObjects.Rectangle;
  private pointer!: Phaser.Textures.CanvasTexture;
  private pointerImage!: Phaser.GameObjects.Image;

  private readonly walkKeys = new WalkKeys();
  private readonly party = new Party();
  private readonly clicks = new Clicks();
  /** Where the mouse is on the screen. Null until it moves. */
  private mouse: Point | null = null;
  private newScreenFor = 0;
  private facing: Direction = 'south';
  private walk: Walk | null = null;
  private strides = 0;
  private blockedFor = 0;
  /** An action key pressed in the middle of a step. */
  private waitingKey: string | null = null;
  private busy = false;
  private menu: Menu | null = null;
  /** Screens to open by themselves, in turn, once nothing else is going on. */
  private queue: Menu[] = [];
  private queuePause = 0;

  /** Lines still to show, a screenful at a time. */
  private message: string[] = [];
  private messageFor = 0;
  private hudIsStale = true;
  private blink = false;

  private flagging: Flagging | null = null;
  private toasts: string[] = [];
  private toastFor = 0;

  private night = 0;
  private palette!: Palette;
  private paletteKey = '';
  /** What the first-person view last showed. Empty when it is not open. */
  private sightKey = '';

  constructor(startup: Startup, music: Music) {
    super('map');
    this.startup = startup;
    this.music = music;
    startup.recorder.onFailure = (message) => this.notify(message);
  }

  create(): void {
    this.view = this.addCanvas('view', SCREEN.width, VIEW_HEIGHT);
    this.viewImage = this.view.context.createImageData(SCREEN.width, VIEW_HEIGHT);
    this.viewPixels = new Uint32Array(this.viewImage.data.buffer);
    this.curtain = this.add
      .rectangle(0, 0, SCREEN.width, VIEW_HEIGHT, 0x000000)
      .setOrigin(0)
      .setAlpha(0);
    this.hud = this.addCanvas('hud', SCREEN.width, SCREEN.height);
    this.pointer = this.addCanvas('pointer', POINTER_SIZE.width, POINTER_SIZE.height);
    this.pointerImage = this.children.list.at(-1) as Phaser.GameObjects.Image;
    this.drawPointer(false);
    this.doors = [0, 1].map((side) =>
      this.add
        .rectangle(side * SCREEN.width, 0, SCREEN.width / 2, SCREEN.height, 0x000000)
        .setOrigin(side, 0)
        .setScale(0, 1),
    );

    this.flash = this.add.rectangle(0, 0, SCREEN.width, SCREEN.height, HURT_FLASH).setOrigin(0).setAlpha(0);

    const keyboard = this.input.keyboard;
    keyboard?.on('keydown', (event: KeyboardEvent) => this.onKeyDown(event));
    keyboard?.on('keyup', (event: KeyboardEvent) => this.onKeyUp(event));
    const { canvas } = this.game;
    canvas.addEventListener('pointermove', (event) => this.onPointerMove(event));
    canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    this.game.events.on(Phaser.Core.Events.BLUR, () => this.letGo());

    // The workshop. All of it has to be in this block, which a build leaves out.
    if (import.meta.env.DEV) {
      const link = readWorkshopLink();
      if (link) {
        linkWorkshop(link, {
          start: ({ seed, scene }) => {
            this.createRun(seed, { scene });
            this.show(this.session.state, rememberStart(this.session.state));
          },
          session: () => this.session,
          isBusy: () => this.busy,
          follow: (step) => this.follow(step),
          showAfter: (step) => this.showAfter(step),
        });
        return;
      }
    }
    const asked = readAsked(window.location.search);
    if (asked.type === 'menu') {
      const { unknown } = asked;
      this.listScenarios(null, unknown === null ? '' : `There is no scenario "${unknown.slice(0, 24)}".`);
      return;
    }
    // `npm run event` leaves word to go on with one.
    if (asked.type === 'scenario' && this.startup.choice !== 'go-on') {
      const given = givenSeed(window.location.search);
      this.startScenario(asked.id, given ?? randomSeed(), given);
      return;
    }

    const { unfinished, choice } = this.startup;
    if (!unfinished) {
      this.begin(chooseSeed(window.location.search));
      return;
    }
    const { replay, ui } = unfinished;
    this.begin(replay.seed, replay.options);
    const stage = { type: 'offer', choice: choice === 'start-again' ? 1 : 0 } as const;
    const { length: actions } = replay.actions;
    const menu: ResumeMenu = { type: 'resume', seed: replay.seed, actions, time: ui.time, stage };
    this.openMenu(menu);
    if (choice) this.confirmResume(menu, unfinished);
  }

  /** Start a run from the very beginning. */
  private begin(seed: number, options: GameOptions = {}): void {
    this.createRun(seed, options);
    this.show(this.session.state, rememberStart(this.session.state));
    this.openMenu({ type: 'opening', pages: writeOpening(this.state), page: 0 });
  }

  private createRun(seed: number, given: GameOptions): void {
    const contestants = chooseContestants(window.location.search);
    const { build, recorder } = this.startup;
    const id = crypto.randomUUID();
    // A scene has its own people.
    const options = { ...(contestants && !given.scene && { contestants }), ...given };
    this.session = new Session(build, seed, options, recorder, id);
    void claim(id);
  }

  // Scenarios

  /** Null in an ordinary game. */
  private get scenario(): ScenarioId | null {
    return this.session?.replay.options.scenario ?? null;
  }

  private listScenarios(at: ScenarioId | null, notice = ''): void {
    const given = givenSeed(window.location.search);
    window.history.replaceState(null, '', withScenario(window.location.search, null, given));
    this.scenarios = openScenarios(at, given, notice);
    this.newScreenFor = NEW_SCREEN_MS;
    this.letGo();
    this.pointerImage.setVisible(false);
    this.hudIsStale = true;
  }

  /** Start in the middle of things. `given` is the seed to keep in the address, if it is to stay the same. */
  private startScenario(id: ScenarioId, seed: number, given: number | null): void {
    window.history.replaceState(null, '', withScenario(window.location.search, id, given));
    if (checkScenario(id, chooseContestants(window.location.search) ?? undefined) !== null) {
      this.listScenarios(id, 'That one needs more contestants.');
      return;
    }
    this.createRun(seed, { scenario: id });
    this.scenarios = null;
    const { state } = this.session;
    this.show(state, rememberStart(state));
    this.openMenu(openScene(state, id === 'attacked-asleep' || id === 'attacked-guarded', this.memory.visits));
    this.newScreenFor = NEW_SCREEN_MS;
    const { run } = this.memory;
    if (run) this.say(describeRunning(state, run));
    else if (this.place.scene) this.say(describeArrival(this.place.scene));
    else if (this.walked) {
      const arrival = describeArrival(visibleScene(state, state.playerId) as Scene);
      // Signs are for whoever has just come in.
      const signs = isAtLargePlace(id) ? describeSigns(state) : '';
      this.say([arrival, signs].filter(Boolean).join(' '));
    }
    else if (companionsView(state).length > 0) {
      const canTalk = companionsView(state).some((one) => one.canTalk);
      this.say(`You are not alone. Press G ${canTalk ? 'to talk to whoever is with you' : 'to turn to your group'}.`);
    }
  }

  private onScenarioKey(id: ScenarioId, key: ScenarioKey): void {
    // An action on its way would come out in the next run.
    if (this.busy) return;
    if (key === 'L') this.listScenarios(id);
    else if (key === 'O') this.startScenario(id, this.state.seed, givenSeed(window.location.search));
    else this.startScenario(id, randomSeed(), null);
  }

  private onScenarioListKey(menu: ScenarioMenu, event: KeyPress): void {
    if (isConfirmKey(event.code)) {
      // A new list waits a moment, so that one press does not both open a category and start in it.
      if (event.repeat || this.newScreenFor > 0) return;
      const id = chosenScenario(menu);
      if (id) {
        this.startScenario(id, menu.seed ?? randomSeed(), menu.seed);
        return;
      }
      this.scenarios = openCategory(menu);
      this.newScreenFor = NEW_SCREEN_MS;
    } else this.scenarios = steerScenarios(menu, event);
    this.hudIsStale = true;
  }

  private updateScenarios(menu: ScenarioMenu): void {
    this.music.setLoudness('silent');
    const isOverLink = this.mouse !== null && this.clicks.at(this.mouse) !== null;
    this.game.canvas.style.cursor = isOverLink ? 'pointer' : 'default';
    if (!this.hudIsStale) return;
    drawScenarios(this.hud.context, this.clicks, menu);
    this.hud.refresh();
    this.hudIsStale = false;
  }

  /** Put a state on screen that did not follow from the one before. */
  private show(state: GameState, memory: Memory): void {
    this.state = state;
    this.memory = memory;
    this.walked = walkView(state);
    this.insideLook = lookInside(state);
    this.music.newVisit();
    this.isAmbushed = false;
    this.faced = null;
    this.feet = null;
    this.ahead = null;
    this.place.update(state);
    const { map } = state;
    this.world = {
      ground: paintGround(map),
      scenery: placeScenery(map, visibleSites(state, state.playerId), memory.graves),
      closed: activeQuadrants(state),
    };
    this.night = this.isNight() ? 1 : 0;
    this.facing = 'south';
    this.sightKey = '';
    this.queue = [];
    this.walk = null;
    this.waitingKey = null;
    this.say('');
  }

  /** From the end of a run: the same again, or somewhere else. */
  private playOn(isSame: boolean): void {
    const { scenario } = this;
    if (scenario) this.onScenarioKey(scenario, isSame ? 'O' : 'I');
    else this.restart(isSame ? this.state.seed : randomSeed());
  }

  /** Leave for another run, keeping its seed in the address so that it can be shared or reloaded. */
  private restart(seed: number): void {
    window.history.replaceState(null, '', withSeed(window.location.search, seed));
    const { scene } = this.session.replay.options;
    this.begin(seed, scene ? { scene } : {});
  }

  override update(time: number, delta: number): void {
    this.newScreenFor = Math.max(0, this.newScreenFor - delta);
    if (this.scenarios) {
      this.updateScenarios(this.scenarios);
      return;
    }
    this.updatePlayback();
    this.updateToast(delta);
    this.updateMessage(delta);
    this.updateWalk(delta);
    this.updateFeet(delta);
    this.updatePointer(delta);
    this.updateQueue(delta);
    this.updatePalette(time, delta);
    this.updateEncounterMusic();
    this.music.setLoudness(this.loudness(), this.musicTheme(), this.faced);

    this.drawView();

    const blink = Math.floor(time / BLINK_MS) % 2 === 0;
    if (this.hudIsStale || (this.isFlashing() && blink !== this.blink)) {
      this.blink = blink;
      const { state, player, menu } = this;
      const { run } = this.memory;
      // They are still running, whatever else was said and is gone again.
      const message = this.message.length === 0 && run && this.walked ? wrapText(describeRunning(state, run), MESSAGE_WIDTH) : this.message;
      const { notes, graves } = this.memory;
      const { ground } = this.world;
      const { scenario } = this;
      drawHud(this.hud.context, this.clicks, {
        state,
        player,
        message: message.slice(0, this.linesShown()),
        menu,
        place: this.place.scene && { scene: this.place.scene, choice: this.choice(), back: this.place.backMark(), around: this.place.around },
        walk: this.walked && { view: this.walked, seen: this.memory.seen, showsPlan: this.showsPlan, run, isHeard: this.isHeardBreakIn, healthBefore: healthBefore(this.ahead ?? (this.walked ? encounterPage(this.queue[0] ?? null) : null)) },
        ground,
        notes,
        graves,
        blink,
        flagging: this.flagging?.comment ?? null,
        toast: this.toasts[0] ?? null,
        writesFiles: this.startup.recorder.writesFiles,
        isMuted: this.music.isMuted,
        scenario: scenario && { id: scenario, seed: state.seed },
      });
      this.hud.refresh();
      this.hudIsStale = false;
    }
  }

  private drawView(): void {
    const page = encounterPage(this.menu);
    if (page) {
      this.drawEncounterView(page);
      return;
    }
    const shown = this.menu?.type === 'opening' ? this.menu.pages[this.menu.page]?.killers : undefined;
    if (shown) {
      const key = `${this.paletteKey}/killers`;
      if (key === this.sightKey) return;
      this.sightKey = key;
      drawLineUp(this.viewPixels, shown, this.palette);
      this.view.context.putImageData(this.viewImage, 0, 0);
      this.view.refresh();
      return;
    }
    const sight = this.sight();
    if (!this.place.scene || sight) this.place.forgetDrawing();
    if (!this.walked || sight) this.corridor.forgetDrawing();
    if (sight) {
      const { world, tile, facing } = sight;
      // Nothing moves in this view but the water, so it only needs drawing now and then.
      const key = `${this.paletteKey}/${facing}/${tile.x}/${tile.y}`;
      if (key === this.sightKey) return;
      this.sightKey = key;
      drawFirstPerson(this.viewPixels, world, tile, facing, this.palette);
    } else if (this.walked) {
      this.sightKey = '';
      const party = this.partyInside();
      const { ahead } = this;
      const soldiers = this.soldiersInPicture();
      const isPeopled = ahead !== null || soldiers.length > 0;
      if (isPeopled) this.corridor.forgetDrawing();
      if (!this.drawCorridor()) return;
      if (ahead) drawPeople(this.viewPixels, ahead, this.palette);
      else if (soldiers.length > 0) drawSoldiers(this.viewPixels, soldiers, harbourView(this.state)?.isAlarm ?? false, this.palette);
      // Whoever has just turned up is not to be mistaken for one of the party.
      if (!isPeopled) drawPartyInside(this.viewPixels, party, this.nightShown(), null);
      // Drawn anew once they are gone.
      if (isPeopled) this.corridor.forgetDrawing();
    } else if (this.place.scene) {
      this.sightKey = '';
      const party = this.partyInside();
      if (!this.place.draw(this.viewPixels, this.nightShown(), this.isPointing())) return;
      drawPartyInside(this.viewPixels, party, this.nightShown(), this.place.owners);
    } else {
      this.sightKey = '';
      this.party.of(this.state);
      drawWorld(this.viewPixels, this.world, this.walker(), this.palette, this.party);
    }
    this.view.context.putImageData(this.viewImage, 0, 0);
    this.view.refresh();
  }

  /** The companions to draw in a building. What is on screen is drawn anew once they change. */
  private partyInside(): readonly PartyMember[] {
    const members = this.party.of(this.state);
    if (this.party.hasChanged()) {
      this.place.forgetDrawing();
      this.corridor.forgetDrawing();
    }
    return members.filter(({ isBeside }) => isBeside);
  }

  /** The soldiers in the same room as the player. */
  private soldiersInPicture(): number[] {
    const room = this.player.location?.room;
    return (harbourView(this.state)?.soldiers ?? []).filter((soldier) => soldier.room === room).map(({ id }) => id);
  }

  /** The people of an encounter, where the player is or in the dark of a fight. */
  private drawEncounterView(page: EncounterPage): void {
    const { palette, paletteKey, player } = this;
    const facing = facingOf(page, this.facing);
    const { walked } = this;
    const chased = page.view?.stage === 'chase' ? page.view : null;
    const spot = walked ? JSON.stringify(walked.stance) : `${player.location?.room}/${player.position.x}/${player.position.y}`;
    const key = `${pictureKey(page)}/${spot}/${paletteKey}/${facing}`;
    if (key === this.sightKey) return;
    this.sightKey = key;
    this.place.forgetDrawing();
    this.corridor.forgetDrawing();
    // Whoever runs off is seen going, so that is not in the dark of a fight.
    if (page.screen === 'fight' && !(walked && chased)) drawFightBackdrop(this.viewPixels, walked || this.place.scene ? 'inside' : 'outside');
    else if (walked) this.drawCorridor();
    else if (this.place.scene) this.place.draw(this.viewPixels, this.nightShown(), false);
    else drawFirstPerson(this.viewPixels, this.world, player.position, facing, palette);
    if (walked && chased && page.figure === 'there') {
      drawRunner(this.viewPixels, chased, WINDOW.left + RUNNER.middle, WINDOW.top + RUNNER.feet, RUNNER.height, palette);
    } else drawPeople(this.viewPixels, page, palette);
    // The place by itself looks different.
    this.place.forgetDrawing();
    this.corridor.forgetDrawing();
    this.view.context.putImageData(this.viewImage, 0, 0);
    this.view.refresh();
  }

  /** The large place from where the player is. Returns whether it was drawn anew. */
  private drawCorridor(): boolean {
    const feet = this.syncFeet();
    const { walked, player } = this;
    if (walked === null || feet === null) return false;
    const visit = visitTo(this.memory.visits, player.location?.place as PlaceId);
    return this.corridor.draw(this.viewPixels, walked, feet, this.nightShown(), walked.lockedDoors, openedSpots(visit, walked.things));
  }

  /** What the open menu shows through the player's eyes, if anything. */
  private sight(): { world: World; tile: Position; facing: Direction } | null {
    const { menu, world, facing } = this;
    const tile = this.player.position;
    if (menu?.type === 'look') return { world, tile, facing: menu.facing };
    if (menu?.type === 'end') return this.place.scene || this.walked ? null : { world, tile, facing };
    if (menu?.type !== 'opening' && menu?.type !== 'resume') return null;
    const isElsewhere = menu.type === 'opening' && menu.pages[menu.page]?.view !== 'base';
    if (isElsewhere) return { world, tile, facing: 'south' };
    // The base from the south, with nothing standing in the way.
    const scenery = world.scenery.map((row, y) => (y <= tile.y ? row : []));
    const viewpoint = { x: tile.x, y: tile.y + BASE_VIEW_TILES };
    return { world: { ...world, scenery }, tile: viewpoint, facing: 'north' };
  }

  private updateEncounterMusic(): void {
    const isUnfinished = isOngoing(this.state) || this.queue.some(({ type }) => type === 'encounter');
    const onScreen = { hasPage: encounterPage(this.menu) !== null, isUnfinished };
    this.isAmbushed = isAmbushOn(this.isAmbushed, this.memory.ambusher, onScreen);
    this.faced = facingAfter(this.faced, encounterPage(this.menu), isUnfinished);
  }

  private musicTheme(): Theme {
    if (this.menu?.type === 'opening') return 'opening';
    if (this.isAmbushed) return 'ambush';
    if (this.faced) return 'encounter';
    return this.insideLook ? LARGE_ART[this.insideLook].music : 'world';
  }

  /** The world theme goes with the island; the opening, each large place, a killer's ambush and other encounters have their own. */
  private loudness(): Loudness {
    const { state, menu } = this;
    if (menu?.type === 'opening' || this.isAmbushed || this.faced) return 'full';
    if (state.outcome !== null || encounterPage(menu) || isOngoing(state)) return 'silent';
    // A large place's music is its own, not background.
    if (this.insideLook) return 'full';
    return this.place.scene || this.walked ? 'quiet' : 'full';
  }

  private isFlashing(): boolean {
    const type = this.menu?.type;
    const flashes = type === 'map' || type === 'note' || type === 'look' || this.flagging !== null;
    const isWaiting = this.menu?.type === 'encounter' && isUnanswered(this.menu, this.state);
    return flashes || isWaiting || isStarving(this.player, this.state.time);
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
    const isOwnKey = directionOf(code) || code === 'Space' || (code === 'Tab' && (this.scenarios || this.place.scene || this.walked || this.menu?.type === 'encounter'));
    const isTyping = this.menu?.type === 'note' || this.flagging !== null;
    if (isTyping || isOwnKey || code === 'F2') event.preventDefault();
    this.onKeyPress(event);
  }

  /** A key, or a click on something that stands for one. */
  private onKeyPress(event: KeyPress): void {
    const { code } = event;
    if (this.scenarios) {
      this.onScenarioListKey(this.scenarios, event);
      return;
    }
    const isTyping = this.menu?.type === 'note' || this.flagging !== null;
    const { scenario } = this;
    const letter = letterOf(event);
    if (scenario && !isTyping && isScenarioKey(letter)) {
      if (!event.repeat) this.onScenarioKey(scenario, letter);
    } else if (this.flagging) {
      this.onFlagKey(this.flagging, event);
    } else if (code === 'F2' || (letterOf(event) === 'P' && !isTyping)) {
      if (!event.repeat) this.startFlag();
    } else if (letterOf(event) === 'V' && !isTyping) {
      if (!event.repeat) this.toggleMusic();
    } else if (this.menu) {
      this.onMenuKey(this.menu, event);
    } else if (this.place.scene && this.onPlaceKey(event)) {
      return;
    } else if (this.walked && this.onWalkKey(event)) {
      return;
    } else if (!event.repeat) {
      if (directionOf(code)) this.walkKeys.press(code);
      else if (this.walk) this.waitingKey = letterOf(event);
      else this.onActionKey(letterOf(event));
    }
  }

  private toggleMusic(): void {
    this.music.toggleMute();
    // Only the latest matters, however often the key is pressed.
    this.toasts = this.toasts.filter((toast) => toast !== MUSIC_ON && toast !== MUSIC_OFF);
    this.notify(this.music.isMuted ? MUSIC_OFF : MUSIC_ON);
  }

  // Flags

  private startFlag(): void {
    if (this.menu?.type === 'resume') {
      this.notify('There is no run to flag yet.');
      return;
    }
    this.flagging = { comment: '', shown: this.state, view: this.describeView() };
    this.newScreenFor = NEW_SCREEN_MS;
    this.waitingKey = null;
    this.letGo();
    this.hudIsStale = true;
  }

  /** What is on screen, for whoever reads the recording later. */
  private describeView(): Omit<FlagView, 'name'> {
    const { menu } = this;
    const { walked } = this;
    const { type: screen, ...rest } = menu ?? { type: this.place.scene || walked ? 'inside' : 'map' };
    // Pages of text follow from the state, so only which one was open matters.
    const details = Object.entries(rest).filter(([name]) => name !== 'pages' && name !== 'back');
    const page = encounterPage(menu);
    const entry = menu?.type === 'encounter' && isDeciding(menu, this.state) ? entriesOf(this.state, menu.isArming, menu.aim)[menu.choice ?? -1] : null;
    const faced = walked && !menu ? (describeAhead(walked, this.player)?.text ?? null) : null;
    return {
      screen: menu?.type === 'map' ? 'island-map' : page && page.screen !== 'sight' ? page.screen : screen,
      menu: menu ? Object.fromEntries(details) : null,
      facing: walked?.stance.facing ?? this.facing,
      pointedAt: entry?.label ?? this.choice()?.label ?? faced,
      message: (page ? [...(page.speech ? [page.speech.says] : []), ...page.lines.map(({ text }) => text)] : this.message).join(' '),
      isBusy: this.busy || this.walk !== null,
    };
  }

  // Problems

  /** Keep something that went wrong with the run it happened in. Works however little still does. */
  report(problem: Problem): Aftermath | null {
    // The run before the menu is over with, and nothing in the menu is worth keeping.
    if (this.scenarios) return null;
    const { recorder, unfinished } = this.startup;
    let view = NO_VIEW;
    try {
      view = this.describeView();
    } catch {
      // The problem itself matters more.
    }
    const { menu } = this;
    if (unfinished && (!this.session || menu?.type === 'resume')) {
      // The run that is being picked up again, not the one waiting in case it is not wanted.
      if (!isCrash(problem)) return null;
      const { replay, ui } = unfinished;
      const stage = menu?.type === 'resume' ? menu.stage : null;
      const at = stage?.type === 'playing' ? stage.done : replay.actions.length;
      const added = addProblem({ flags: replay.flags, ui }, problem, at, view, Date.now());
      const marked = added ? { ...replay, ...added.marks } : replay;
      this.startup.unfinished = { replay: marked, ui: added?.marks.ui ?? ui };
      recorder.save(marked, true);
      return this.aftermath(marked, ui.id, ui.startedAt, true);
    }
    if (!this.session) return null;
    this.session.report(problem, this.state, view);
    const { replay, id, startedAt, canResume } = this.session;
    return this.aftermath(replay, id, startedAt, canResume);
  }

  private aftermath(replay: Replay, runId: string, startedAt: number, isOpen: boolean): Aftermath {
    const { isKept, writesFiles } = this.startup.recorder;
    return {
      runId,
      seed: replay.seed,
      isRecorded: isKept || writesFiles,
      canGoOn: isOpen && isKept,
      saveFile: writesFiles ? null : () => download(replay, startedAt),
    };
  }

  /** While a comment is being typed, every other key is part of the text. */
  private onFlagKey(flagging: Flagging, { code, key, repeat }: KeyPress): void {
    this.hudIsStale = true;
    const isDone = !repeat && (code === 'Enter' || code === 'NumpadEnter' || code === 'F2');
    if (isDone) {
      const name = this.session.flag(flagging.shown, flagging.comment.trim(), flagging.view);
      this.notify(`Moment flagged as ${name}`);
    }
    if (isDone || code === 'Escape') {
      this.flagging = null;
      this.newScreenFor = NEW_SCREEN_MS;
    } else {
      this.flagging = { ...flagging, comment: typeKey(flagging.comment, key, LONGEST_COMMENT) };
    }
  }

  /** Show a short notice over whatever is on screen. */
  private notify(message: string): void {
    if (this.toasts.length === 0) this.toastFor = TOAST_MS;
    this.toasts.push(message);
    this.hudIsStale = true;
  }

  private updateToast(delta: number): void {
    if (this.toasts.length === 0) return;
    this.toastFor -= delta;
    if (this.toastFor > 0) return;
    this.toasts.shift();
    this.toastFor = TOAST_MS;
    this.hudIsStale = true;
  }

  // Going on with an earlier run

  private onResumeKey(menu: ResumeMenu, event: KeyPress): void {
    const { stage } = menu;
    const { unfinished, recorder } = this.startup;
    if (stage.type === 'playing' || !unfinished) return;
    if (stage.type === 'changed' && letterOf(event) === 'X' && !recorder.writesFiles) {
      download(unfinished.replay, unfinished.ui.startedAt);
      return;
    }
    if (directionOf(event.code)) {
      const choice = (stage.choice + 1) % RESUME_CHOICES[stage.type].length;
      this.openMenu({ ...menu, stage: { ...stage, choice } });
      return;
    }
    if (isConfirmKey(event.code)) this.confirmResume(menu, unfinished);
  }

  private confirmResume(menu: ResumeMenu, unfinished: Recording): void {
    const { stage } = menu;
    const { recorder, build } = this.startup;
    if (stage.type === 'playing') return;
    if (stage.type === 'offer' && stage.choice === 0) {
      this.playback = { steps: Session.resume(build, unfinished.replay, recorder), last: null };
      this.openMenu({ ...menu, stage: { type: 'playing', done: 0 } });
      return;
    }
    // Kept as it is, but not offered again.
    const { replay, ui } = unfinished;
    recorder.save({ ...replay, ui: { ...ui, isOpen: false } });
    if (stage.type === 'offer') this.begin(chooseSeed(window.location.search));
    else this.restart(stage.choice === 0 ? replay.seed : randomSeed());
  }

  /** Play back as much of the recording as fits in a frame. */
  private updatePlayback(): void {
    const { playback, menu } = this;
    if (!playback || menu?.type !== 'resume' || menu.stage.type !== 'playing') return;
    let { done } = menu.stage;
    const until = performance.now() + PLAYBACK_MS;
    while (performance.now() < until) {
      const next = playback.steps.next();
      if (next.done) {
        this.playback = null;
        this.finishPlayback(menu, next.value, playback.last);
        return;
      }
      if (playback.last) this.follow(playback.last);
      playback.last = next.value;
      done++;
    }
    this.openMenu({ ...menu, stage: { type: 'playing', done } });
  }

  /** Take in a step of the recording that is not shown. */
  private follow({ action, before, result }: PlayedStep): void {
    this.memory = rememberAction(this.memory, before, action, result);
    if (action.type === 'move') this.facing = action.direction;
  }

  private finishPlayback(menu: ResumeMenu, resumed: Resumed, last: PlayedStep | null): void {
    if (!resumed.ok) {
      this.openMenu({ ...menu, stage: { type: 'changed', matched: resumed.matched, choice: 0 } });
      return;
    }
    this.session = resumed.session;
    if (last) {
      this.showAfter(last);
    } else {
      const { facing, memory } = this;
      this.show(this.session.state, memory);
      this.facing = facing;
      this.openMenu({ type: 'opening', pages: writeOpening(this.state), page: 0 });
    }
    let { notes } = this.memory;
    for (const note of this.session.notes) notes = putNote(notes, note);
    this.memory = { ...this.memory, notes };
    this.session.save();
  }

  /** Catch the screen up with steps that it did not show, except for the last. */
  private showAfter({ action, before, result }: PlayedStep): void {
    const { facing, memory } = this;
    this.show(before, memory);
    this.facing = action.type === 'move' ? action.direction : facing;
    this.openMenu(null);
    // The last step is shown like any other, with whatever it said and opened.
    this.accept(action, result);
    this.night = this.isNight() ? 1 : 0;
  }

  /** Keys that mean something else inside a place. Returns whether this was one. */
  private onPlaceKey(event: KeyPress): boolean {
    const { code } = event;
    if (code === 'Tab') {
      if (this.isPointing() && this.place.jump(event.shiftKey ? -1 : 1)) this.hudIsStale = true;
      return true;
    }
    if (letterOf(event) === AROUND_KEY) {
      if (!event.repeat && this.isPointing() && this.place.around) this.attempt({ type: 'search-around' });
      return true;
    }
    const isUse = isConfirmKey(code);
    if (!isUse && code !== 'Escape' && letterOf(event) !== 'E') return false;
    if (event.repeat || !this.isPointing()) return true;
    if (code === 'Escape') this.attempt({ type: 'leave' });
    else this.use();
    return true;
  }

  // Walking through a large place

  /** Keys that mean something else there. Returns whether this was one. */
  private onWalkKey({ code, repeat }: KeyPress): boolean {
    const move = WALK_MOVES[code];
    // What is pressed while something is about to come up is not meant for what comes after.
    const isFree = !repeat && !this.busy && this.queue.length === 0;
    if (move) {
      if (isFree) this.syncFeet()?.press(move);
    } else if (code === 'Tab') {
      if (!repeat) this.showsPlan = !this.showsPlan;
      this.hudIsStale = true;
    } else if (isConfirmKey(code)) {
      if (isFree && this.newScreenFor === 0 && !this.feet?.isMoving) this.search();
    } else {
      return code === 'Escape';
    }
    return true;
  }

  private onKeyUp({ code }: KeyboardEvent): void {
    this.walkKeys.release(code);
    const move = WALK_MOVES[code];
    if (move) this.feet?.release(move);
  }

  /** Forget the keys that are held, so that only a new press walks on. */
  private letGo(): void {
    this.walkKeys.clear();
    this.feet?.letGo();
  }

  /** Go through what is right in front. */
  private search(): void {
    const view = this.walked;
    if (!view) return;
    if (view.facedThing !== null) {
      this.attempt({ type: 'inspect', thing: view.facedThing });
      // Turning away drops the answer for what was searched before.
      if (view.things.some(({ id, isSearched }) => id === view.facedThing && isSearched)) this.isAboutAhead = true;
    }
    else if (lockedDoorView(this.state)) this.openMenu({ type: 'locked-door', choice: 0 });
    // What they hear behind them matters more.
    else if (!view.isFacingExit && !this.memory.run) {
      this.say('There is nothing to search there.');
      this.isAboutAhead = true;
    }
  }

  /** Keep the glide where the player is. */
  private syncFeet(): Feet | null {
    const view = this.walked;
    if (!view) {
      this.feet = null;
      return null;
    }
    const { stance } = view;
    this.feet ??= new Feet(stance, (move, isPressed) => this.onMove(move, isPressed));
    const at = this.feet.stance;
    const isThere = at.level === stance.level && at.x === stance.x && at.y === stance.y && at.facing === stance.facing;
    // Moved without walking, such as after someone.
    if (!this.feet.isMoving && !isThere) this.feet.snap(stance);
    return this.feet;
  }

  private updateFeet(delta: number): void {
    const feet = this.syncFeet();
    if (feet && !this.flagging) feet.update(Math.min(delta, LONGEST_STRIDE));
  }

  /** A walking key asks for its move. */
  private onMove(move: Move, isPressed: boolean): void {
    const view = this.walked;
    if (!view || this.busy || this.menu || this.flagging || this.queue.length > 0) return;
    if (move === 'turn-left' || move === 'turn-right') {
      this.takeStep({ type: 'turn', facing: turned(view.stance.facing, move === 'turn-left' ? -1 : 1) });
    } else if (isPressed || move !== 'forward' || !view.isFacingExit) {
      // Nobody leaves the building just by holding a key down.
      this.attempt({ type: 'step', way: move });
    }
  }

  /** A step or a quarter turn. The sim decides where it ends, and the way there is only shown. */
  private takeStep(action: Extract<Action, { type: 'step' | 'turn' }>): void {
    const feet = this.syncFeet();
    const view = this.walked;
    if (!feet || !view) return;
    const { stance, floorPlan } = view;
    const move: Move = action.type === 'step' ? action.way : turned(stance.facing, 1) === action.facing ? 'turn-right' : 'turn-left';
    const edge = action.type === 'step' ? buildingFor(floorPlan).edgeAt(stance, sideOf(stance.facing, action.way)) : 'none';
    const result = this.session.act(action);
    if (!result.ok) {
      if (result.reason === 'blocked') {
        feet.bump(move);
        this.sayIfLocked(move);
      }
      else {
        feet.letGo();
        this.say(describeRejection(isAlive(this.player) ? result.reason : 'dead'));
      }
      return;
    }
    const to = walkView(result.state)?.stance;
    if (this.isAboutAhead) this.say('');
    if (!to) {
      // Out of the building.
      feet.letGo();
      this.setBusy(true);
      this.closeDoors(
        () => {
          this.say('');
          this.accept(action, result);
          this.night = this.isNight() ? 1 : 0;
        },
        () => this.setBusy(false),
      );
      return;
    }
    this.accept(action, result);
    feet.go(move, to, typeof edge === 'string' ? null : edge);
    // Whatever turned up, a key that is still held goes no further.
    if (this.queue.length > 0 || this.menu || this.state.outcome !== null) feet.letGo();
  }

  /** Walking into a locked door does not open it, and the player is told why. */
  private sayIfLocked(move: Move): void {
    const view = this.walked;
    if (!view || move === 'turn-left' || move === 'turn-right') return;
    const facing = sideOf(view.stance.facing, move);
    const ahead = { ...view, stance: { ...view.stance, facing } };
    if (!isFacingLocked(ahead)) return;
    // Only the door in front can be tried.
    const door = move === 'forward' ? lockedDoorView(this.state) : null;
    this.say(door ? `${describeLocked(door.roomKind)} Press Enter to get in.` : 'The door there is locked.');
    this.isAboutAhead = true;
  }

  private onPointerMove(event: PointerEvent): void {
    const { x, y } = this.moveMouse(event);
    if (this.scenarios) {
      const click = this.clicks.at({ x, y });
      if (click?.type === 'choose' && click.choice !== this.scenarios.choice) {
        this.scenarios = pickScenario(this.scenarios, click.choice);
        this.hudIsStale = true;
      }
      return;
    }
    if (this.place.followMouse({ x: x - WINDOW.left, y: y - WINDOW.top })) this.hudIsStale = true;
    const { menu } = this;
    const click = menu?.type === 'encounter' && !this.busy ? this.clicks.at({ x, y }) : null;
    // With nothing selected, a nudge of the mouse must not set up the next Enter.
    if (menu?.type === 'encounter' && menu.choice !== null && click?.type === 'choose' && click.choice !== menu.choice) {
      this.openMenu(choose(menu, click.choice));
    }
    const pointed = menu?.type === 'company' ? this.clicks.at({ x, y }) : null;
    if (pointed?.type === 'choose') this.openMenu({ type: 'company', choice: pointed.choice });
  }

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    this.onPointerMove(event);
    if (this.newScreenFor > 0) return;
    const mouse = this.moveMouse(event);
    if (this.scenarios) {
      const click = this.clicks.at(mouse);
      if (click?.type === 'press') this.onKeyPress(pressOf(click.key));
      // The mouse pointed at it on the way here.
      else if (click?.type === 'choose') this.onKeyPress(pressOf('Enter'));
      return;
    }
    const click = this.clickAt(mouse);
    if (click) this.onClick(click, mouse);
    else if (this.isPointing() && isInWindow(mouse)) {
      // A click means what is under the mouse, even if it has not moved since the last room.
      this.place.point({ x: mouse.x - WINDOW.left, y: mouse.y - WINDOW.top });
      this.use();
    }
  }

  private moveMouse(event: PointerEvent): Point {
    this.mouse = toGamePixel(this.game.canvas.getBoundingClientRect(), event);
    return this.mouse;
  }

  private clickAt(mouse: Point): Click | null {
    const click = this.clicks.at(mouse);
    // Inside a place, the mouse left what it pointed at to get to the hint for using it.
    const isUse = click?.type === 'press' && click.key === 'Enter' && this.place.scene && !this.menu && !this.flagging;
    return isUse ? null : click;
  }

  private onClick(click: Click, at: Point): void {
    const { menu } = this;
    if (click.type === 'press') {
      this.onKeyPress(pressOf(click.key));
    } else if (click.type === 'point-on-map') {
      if (menu?.type === 'map') this.openMenu({ type: 'map', cursor: tileAt(at) });
    } else if (click.type === 'aim') {
      if (menu?.type === 'encounter' && !this.busy) this.openMenu({ ...menu, aim: click.target });
    } else if (click.type === 'icon') {
      if (menu?.type === 'note') this.openMenu({ ...menu, draft: { ...menu.draft, icon: click.icon } });
    } else if (click.type === 'turn-digit') {
      if (menu?.type === 'collar' && menu.stage === 'code') this.settleCollar(turnDigit(menu, click.digit, click.by));
    } else if (click.type === 'talk-to') {
      if (!menu && !this.flagging && !this.walk) this.talkTo(click.companion);
    } else if (menu?.type === 'encounter') {
      if (!this.busy) this.menu = choose(menu, click.choice);
      this.onKeyPress(pressOf('Enter'));
    } else if (menu?.type === 'goal-list') {
      this.openMenu({ ...menu, choice: click.choice, page: 0 });
    } else if (menu?.type === 'boat') {
      const view = boatView(this.state);
      if (view) this.settleBoat(boatPick(view, menu, click.choice));
    } else if (menu?.type === 'collar') {
      this.settleCollar(collarClick(this.state, menu, click.choice));
    } else if (menu?.type === 'company' || menu?.type === 'bag' || menu?.type === 'locked-door') {
      this.menu = { ...menu, choice: click.choice };
      this.onKeyPress(pressOf('Enter'));
    } else if (menu?.type === 'danger' || menu?.type === 'waste' || menu?.type === 'sleepers') {
      this.clickQuestion(menu, click.choice);
    } else if (menu?.type === 'attack') {
      this.settleAttack({ ...menu, choice: click.choice }, { type: click.choice === 0 ? 'back' : 'go-on' });
    } else if (menu?.type === 'end') {
      this.menu = { ...menu, choice: click.choice };
      this.onKeyPress(pressOf('Enter'));
    } else if (menu?.type === 'resume' && menu.stage.type !== 'playing') {
      this.menu = { ...menu, stage: { ...menu.stage, choice: click.choice } };
      this.onKeyPress(pressOf('Enter'));
    }
  }

  /** Whether the player is in a place and free to point at things. */
  private isPointing(): boolean {
    return this.place.scene !== null && !this.menu && !this.flagging && !this.busy && this.queue.length === 0;
  }

  private choice(): Choice | null {
    return this.isPointing() ? this.place.choice(this.memory.visits) : null;
  }

  /** Do whatever the thing pointed at is for. */
  private use(): void {
    const choice = this.choice();
    if (choice) this.attempt(choice.action);
    // What they hear behind them matters more.
    else if (!this.memory.run) this.say('There is nothing to search there.');
  }

  private onActionKey(key: string): void {
    if (this.busy || this.queue.length > 0) return;
    const action = harbourAction(this.state, this.player, key) ?? ACTION_KEYS[key];
    if (action) this.attempt(action);
    else if (key === BOAT_KEY) this.openBoat();
    else if (key === 'H') this.openMenu({ type: 'help' });
    else if (key === 'B') this.openMenu({ type: 'bag', choice: 0 });
    else if (key === 'M') this.openMenu({ type: 'map', cursor: this.player.position });
    else if (key === 'N') this.writeNote(this.player.position, null);
    else if (key === 'G') this.turnToCompany();
    else if (key === 'J') this.lookAtGoals();
    else if (key === 'T') {
      const hours = Math.min(USUAL_SLEEP_HOURS, CONFIG.actions.maxSleepHours);
      this.openMenu({ type: 'sleep', hours });
    }
  }

  private openBoat(): void {
    const view = boatView(this.state);
    if (view) this.openMenu(startBoat(view));
  }

  private settleBoat(step: BoatStep): void {
    if (!step) return;
    if (step.type === 'show') {
      // A second press in a hurry must not answer the question.
      const isNewQuestion = step.menu.isAsking && !(this.menu?.type === 'boat' && this.menu.isAsking);
      this.openMenu(step.menu);
      if (isNewQuestion) this.newScreenFor = QUESTION_MS;
      return;
    }
    this.openMenu(null);
    if (step.type === 'leave') this.attempt(step.action);
  }

  private lookAtGoals(): void {
    if (listEntries(this.state).length > 0) this.openMenu({ type: 'goal-list', choice: 0, page: 0, isDropping: false });
    else this.say('You have not promised anything to anyone.');
  }

  private onGoalKey(menu: GoalMenu, event: KeyPress): void {
    const { code } = event;
    const entry = listEntries(this.state)[menu.choice];
    const goal = entry?.type === 'goal' ? entry.goal : null;
    if (menu.isDropping) {
      if (code === 'Escape') this.openMenu({ ...menu, isDropping: false });
      else if (isConfirmKey(code) && goal) this.dropGoal(goal.id);
    } else if (directionOf(code)) {
      this.openMenu(steerGoals(menu, this.state, event));
    } else if (letterOf(event) === 'X' && goal?.status === 'open') {
      this.openMenu({ ...menu, isDropping: true });
    } else if (code === 'Escape' || letterOf(event) === MENU_KEYS['goal-list']) {
      this.openMenu(null);
    }
  }

  private dropGoal(goalId: number): void {
    const action = { type: 'drop-goal', goalId } as const;
    const result = this.session.act(action);
    this.openMenu(null);
    if (result.ok) this.accept(action, result);
    else this.say(describeRejection(result.reason));
  }

  /** Turn to whoever is with the player, asking what for unless all there is to do is talk to one of them. */
  private turnToCompany(): void {
    const entries = companyEntries(this.state);
    const [first] = entries;
    if (entries.length === 1 && first?.type === 'talk') this.talkTo(first.companion);
    else if (first) this.openMenu({ type: 'company', choice: 0 });
    else if (companionsView(this.state).length > 0) this.say('Nobody is awake and close enough to talk to.');
    else this.say('You are on your own.');
  }

  private talkTo(companion: number): void {
    if (this.busy || this.queue.length > 0) return;
    const action = { type: 'talk-to', companion } as const;
    const result = this.session.act(action);
    if (!result.ok) {
      this.say(describeRejection(result.reason));
      return;
    }
    this.openMenu(null);
    this.accept(action, result);
    this.openNext();
  }

  private onMenuKey(menu: Menu, event: KeyPress): void {
    const { code, repeat: isRepeat } = event;
    const key = letterOf(event);
    if (menu.type === 'note') {
      this.onNoteKey(menu, event);
      return;
    }
    if (menu.type === 'resume') {
      if (!isRepeat) this.onResumeKey(menu, event);
      return;
    }
    if (menu.type === 'encounter') {
      if (!isRepeat && !this.busy) this.onEncounterKey(menu, event);
      return;
    }
    if (menu.type === 'goal-list') {
      if (!isRepeat) this.onGoalKey(menu, event);
      return;
    }
    if (menu.type === 'danger' || menu.type === 'waste') {
      this.onQuestionKey(menu, event);
      return;
    }
    if (menu.type === 'sleepers') {
      this.onSleepersKey(menu, event);
      return;
    }
    if (menu.type === 'collar') {
      this.settleCollar(collarKey(this.state, menu, event, this.newScreenFor));
      return;
    }
    if (menu.type === 'boat') {
      const view = boatView(this.state);
      if (view) this.settleBoat(boatKey(view, menu, event, this.newScreenFor));
      return;
    }
    if (menu.type === 'attack') {
      const count = attackQuestion(this.state, menu.companion)?.options.length ?? 1;
      this.settleAttack(menu, answerAttack(menu.choice, count, event, this.newScreenFor));
      return;
    }
    const direction = directionOf(code);
    const isConfirm = isConfirmKey(code);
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
    } else if (menu.type === 'opening' && code === 'Escape') {
      this.openMenu(null);
    } else if (menu.type === 'opening' && isConfirm) {
      this.openMenu(nextPage(menu));
    } else if (menu.type === 'announcement' && (isConfirm || code === 'Escape')) {
      this.openMenu(nextPage(menu));
    } else if (menu.type === 'announcement' && key === MENU_KEYS.map) {
      // The announcement comes back once the map is closed.
      this.queue.unshift(menu);
      this.queuePause = 0;
      this.openMenu({ type: 'map', cursor: this.player.position });
    } else if (menu.type === 'end') {
      if (direction) this.openMenu({ ...menu, choice: (menu.choice + 1) % END_CHOICES.length });
      else if (isConfirm) this.playOn(menu.choice === 0);
    } else if (menu.type === 'bag' && (direction || isConfirm)) {
      const entries = bagEntries(this.state);
      const entry = entries[menu.choice];
      if (!entry) return;
      if (direction) {
        const by = direction === 'north' || direction === 'west' ? entries.length - 1 : 1;
        this.openMenu({ type: 'bag', choice: (menu.choice + by) % entries.length });
      } else if (entry.isUsable) {
        this.openMenu(entry.action ? null : startCollar(this.state));
        if (entry.action) this.attempt(entry.action);
      }
    } else if (menu.type === 'locked-door' && (direction || isConfirm)) {
      this.onLockedDoorKey(menu.choice, direction);
    } else if (menu.type === 'company' && direction) {
      const { length } = companyEntries(this.state);
      this.openMenu({ type: 'company', choice: (menu.choice + (direction === 'north' || direction === 'west' ? length - 1 : 1)) % length });
    } else if (menu.type === 'company' && isConfirm) {
      const entry = companyEntries(this.state)[menu.choice];
      if (entry?.type === 'talk') this.talkTo(entry.companion);
      else if (entry) {
        this.openMenu({ type: 'attack', companion: entry.companion, choice: BACK });
        this.newScreenFor = QUESTION_MS;
      }
    } else if (menu.type === 'sleep' && isConfirm) {
      this.openMenu(null);
      this.attempt({ type: 'sleep', hours: menu.hours });
    } else if (menu.type === 'map' && isConfirm) {
      this.writeNote(menu.cursor, menu);
    } else if (menu.type === 'map' && key === 'N') {
      const cursor = this.player.position;
      this.writeNote(cursor, { type: 'map', cursor });
    } else if (menu.type === 'map' && (code === 'Backspace' || code === 'Delete')) {
      this.changeNotes(removeNote(this.memory.notes, menu.cursor, 'player'));
    } else if (menu.type === 'help' && key === 'X' && !this.startup.recorder.writesFiles) {
      download(this.session.replay, this.session.startedAt);
      this.openMenu(null);
    } else if (menu.type === 'sighting' || menu.type === 'news' || menu.type === 'reading') {
      // Nobody should miss this because they were pressing something else.
      if (this.newScreenFor === 0 && (isConfirm || code === 'Escape')) this.openMenu(null);
    } else if (code === 'Escape' || key === MENU_KEYS[menu.type]) {
      this.openMenu(null);
    }
  }

  private settleCollar(step: CollarStep): void {
    if (!step) return;
    if (step.type === 'show') this.openMenu(step.menu);
    else if (step.type === 'bag') this.openMenu({ type: 'bag', choice: bagEntries(this.state).findIndex(({ action }) => !action) });
    else {
      this.openMenu(null);
      if (step.type === 'try') this.attempt(step.action);
    }
  }

  /** Without a direction, take what is chosen. Walking away comes after the last way in. */
  private onLockedDoorKey(choice: number, direction: Direction | null): void {
    const ways = lockedDoorView(this.state)?.ways ?? [];
    if (direction) {
      const by = direction === 'north' || direction === 'west' ? ways.length : 1;
      this.openMenu({ type: 'locked-door', choice: (choice + by) % (ways.length + 1) });
      return;
    }
    // A second Enter in a hurry must not set them hacking at it.
    if (this.newScreenFor > 0) return;
    const way = ways[choice];
    this.openMenu(null);
    if (way) this.attempt(way.action);
  }

  private onQuestionKey(menu: QuestionMenu, event: KeyPress): void {
    this.settle(menu, answerQuestion(menu.choice, event, this.newScreenFor));
  }

  private settle(menu: QuestionMenu, answer: Answer | null): void {
    if (!answer) return;
    if (answer.type === 'wait') {
      this.newScreenFor = QUESTION_MS;
    } else if (answer.type === 'choose') {
      this.openMenu({ ...menu, choice: answer.choice });
    } else {
      this.openMenu(menu.type === 'danger' ? menu.back : null);
      if (answer.type === 'go-on') this.perform(menu.action);
    }
  }

  private clickQuestion(menu: QuestionMenu | SleepersMenu, choice: number): void {
    const answer = answerClick(choice, this.newScreenFor);
    if (menu.type !== 'sleepers') this.settle(menu, answer);
    else if (answer) this.settleSleepers(menu, choice);
  }

  private onSleepersKey(menu: SleepersMenu, event: KeyPress): void {
    const answer = answerList(menu.choice, event, this.newScreenFor, SLEEPER_CHOICES.length - 1);
    if (!answer) return;
    if (answer.type === 'wait') this.newScreenFor = QUESTION_MS;
    else if (answer.type === 'choose') this.openMenu({ ...menu, choice: answer.choice });
    else if (event.code === 'Escape') this.openMenu(null);
    else this.settleSleepers(menu, menu.choice);
  }

  private settleSleepers({ action }: SleepersMenu, choice: number): void {
    const chosen = SLEEPER_CHOICES[choice];
    this.openMenu(null);
    if (chosen === 'wake') this.attempt({ type: 'wake-companions' });
    else if (chosen === 'wait') this.attempt({ type: 'rest' }, 0, true);
    else if (chosen === 'leave') {
      const leaving: Action = { type: 'leave-asleep' };
      const result = this.session.act(leaving);
      if (!result.ok) {
        this.say(describeRejection(result.reason));
        return;
      }
      this.accept(leaving, result);
      this.attempt(action);
    }
  }

  private settleAttack(menu: AttackMenu, answer: AttackAnswer | null): void {
    if (!answer) return;
    if (answer.type === 'wait') {
      this.newScreenFor = QUESTION_MS;
    } else if (answer.type === 'choose') {
      this.openMenu({ ...menu, choice: answer.choice });
    } else {
      const weapon = attackQuestion(this.state, menu.companion)?.options[menu.choice]?.weapon;
      this.openMenu(null);
      if (answer.type === 'go-on' && weapon !== undefined && weapon !== 'back') {
        this.respond({ type: 'attack-companion', companion: menu.companion, weapon });
      }
    }
  }

  private ask(menu: QuestionMenu | SleepersMenu): void {
    this.openMenu(menu);
    this.newScreenFor = QUESTION_MS;
  }

  // Encounters

  private onEncounterKey(menu: EncounterMenu, event: KeyPress): void {
    const { code } = event;
    const isConfirm = isConfirmKey(code);
    if (!isDeciding(menu, this.state)) {
      const isSkip = code === 'Escape' && encounterPage(menu)?.fighters && menu.page < menu.pages.length - 1;
      // Nobody should miss this because they were pressing something else.
      if (this.newScreenFor > 0 && needsPause(menu, this.state)) this.newScreenFor = QUESTION_MS;
      if ((!isConfirm && !isSkip) || this.newScreenFor > 0) return;
      const next = isSkip ? skipAhead(menu) : nextPage(menu);
      if (next) this.queue.unshift(next);
      this.openNext();
      return;
    }
    const answer = answerEncounter(menu, this.state, event, this.newScreenFor);
    if (answer?.type === 'menu') {
      this.openMenu(answer.menu);
    }
    else if (answer?.type === 'wait') this.newScreenFor = QUESTION_MS;
    else if (answer) this.attempt(answer.action);
  }

  /** Do something about whoever is there, and go on from what came of it. */
  private respond(action: Action): void {
    const { time } = this.state;
    const result = this.session.act(action);
    if (!result.ok) {
      this.notify(describeRejection(result.reason));
      return;
    }
    if (result.state.time === time) {
      this.accept(action, result);
      this.openNext();
      return;
    }
    this.setBusy(true);
    const show = () => {
      this.accept(action, result);
      this.night = this.isNight() ? 1 : 0;
      const stage = stageOf(encounterPage(this.menu));
      const isSame = stage !== null && stageOf(encounterPage(this.queue[0] ?? null)) === stage;
      this.openMenu(isSame ? (this.queue.shift() ?? null) : null);
      this.queuePause = 0;
    };
    // Into another room, as when walking there.
    if (action.type === 'chase') {
      this.closeDoors(show, () => this.setBusy(false));
      return;
    }
    const change = { ease: 'Stepped', easeParams: [5], yoyo: true, duration: FADE_MS };
    this.tweens.add({ ...change, targets: this.curtain, alpha: 1, onYoyo: show, onComplete: () => this.setBusy(false) });
  }

  /** Go to the next screen in line, or back to the island. Encounters and fights open and close with a wipe. */
  private openNext(): void {
    const next = this.queue.shift() ?? null;
    const [from, to] = [this.menu, next].map((menu) => stageOf(encounterPage(menu)));
    const page = encounterPage(next);
    const hit = () => {
      if (page?.isCritical) this.jolt(page.damage > 0);
      else if ((page?.damage ?? 0) > 0) this.flashFor(HIT_MS);
    };
    if (from === to) {
      this.openMenu(next);
      this.newScreenFor = Math.max(this.newScreenFor, NEW_SCREEN_MS);
      hit();
      return;
    }
    this.setBusy(true);
    const wipe = () =>
      this.closeDoors(
        () => this.openMenu(next),
        () => {
          this.setBusy(false);
          this.newScreenFor = Math.max(this.newScreenFor, NEW_SCREEN_MS);
          hit();
        },
      );
    if (to === 'fight') this.flashFor(ALARM_MS, wipe);
    else wipe();
  }

  /** A critical blow: a longer flash, red if the player took it, and the screen shakes. */
  private jolt(isTaken: boolean): void {
    this.flashFor(CRITICAL_MS, () => {}, isTaken ? HURT_FLASH : STRIKE_FLASH);
    const camera = this.cameras.main;
    let left: number = JOLTS;
    this.time.addEvent({
      delay: JOLT_MS,
      repeat: JOLTS - 1,
      // Whole pixels, ending where it began.
      callback: () => {
        left--;
        camera.setScroll(left === 0 ? 0 : (left % 2 === 0 ? 1 : -1) * Math.ceil(left / 2), 0);
      },
    });
  }

  private flashFor(duration: number, onComplete: () => void = () => {}, colour: number = HURT_FLASH): void {
    this.flash.setFillStyle(colour).setAlpha(0.7);
    this.tweens.add({ targets: this.flash, alpha: 0, duration, ease: 'Stepped', easeParams: [4], onComplete });
  }

  /** Slide the screen shut and open again. */
  private closeDoors(onShut: () => void, onOpen: () => void): void {
    const [left, right] = this.doors;
    const change = { ease: 'Stepped', easeParams: [5], yoyo: true, duration: DOORS_MS, scaleX: 1 };
    this.tweens.add({ ...change, targets: left, onYoyo: onShut, onComplete: onOpen });
    this.tweens.add({ ...change, targets: right });
  }

  private writeNote(place: Position, back: MapMenu | null): void {
    this.openMenu({ type: 'note', draft: draftFor(this.memory.notes, place), back });
  }

  /** While a note is being typed, every other key is part of the text. */
  private onNoteKey(menu: Extract<Menu, { type: 'note' }>, { key, repeat }: KeyPress): void {
    if (key === 'Escape') {
      this.openMenu(menu.back);
    } else if (key === 'Enter') {
      if (repeat) return;
      this.changeNotes(saveDraft(this.memory.notes, menu.draft, this.state.time));
      this.openMenu(menu.back);
      if (!menu.back) this.say('You note this place on your map.');
    } else {
      this.openMenu({ ...menu, draft: editDraft(menu.draft, key) });
    }
  }

  private changeNotes(notes: MapNotes): void {
    this.memory = { ...this.memory, notes };
    this.session.keepNotes(notes);
    this.hudIsStale = true;
  }

  private openMenu(menu: Menu | null): void {
    const { menu: last } = this;
    if (menu?.type !== last?.type) this.newScreenFor = NEW_SCREEN_MS;
    const isSamePage = menu?.type === 'encounter' && last?.type === 'encounter' && menu.pages === last.pages && menu.page === last.page;
    if (menu?.type === 'encounter' && !isSamePage && needsPause(menu, this.state)) this.newScreenFor = QUESTION_MS;
    // It comes back by itself, maybe while they are still pressing Enter.
    if (menu?.type === 'collar' && !last) this.newScreenFor = QUESTION_MS;
    this.menu = menu;
    if (menu) this.ahead = null;
    this.letGo();
    this.hudIsStale = true;
  }

  // Actions

  /**
   * Take an action, asking first if it would get the player killed by a danger zone, leave a sleeping
   * companion behind, or do nothing. `isMeant` if the player has just been asked for it by name.
   */
  private attempt(action: Action, progress = 0, isMeant = false): void {
    const { state, player } = this;
    const canAct = isAlive(player) && hasDeparted(player, state.time);
    // Words and blows take no time, so no dawn can come in between.
    const isInstant = isOngoing(state) && actionCost(player, action) === 0;
    const risk = canAct && !isInstant ? riskOf(state, player, action) : null;
    if (risk) {
      if (action.type === 'move') this.facing = action.direction;
      this.ask({ type: 'danger', action, risk, choice: BACK, back: this.menu?.type === 'encounter' ? this.menu : null });
      return;
    }
    const sleepers = canAct ? sleepersLeftBehind(state, action) : [];
    if (sleepers.length > 0) {
      if (action.type === 'move') this.facing = action.direction;
      this.ask({ type: 'sleepers', action, sleepers, choice: BACK });
      return;
    }
    const waste = canAct && !isMeant ? wasteOf(state, player, action) : null;
    if (waste) this.ask({ type: 'waste', action, waste, choice: BACK });
    else this.perform(action, progress);
  }

  private perform(action: Action, progress = 0): void {
    if (isOngoing(this.state)) this.respond(action);
    else if (action.type === 'move') this.startWalk(action, progress);
    else if (action.type === 'step' || action.type === 'turn') this.takeStep(action);
    else this.spendTime(action);
  }

  /** Take an action that is not a step, hiding any jump in time behind a fade. */
  private spendTime(action: Action): void {
    const result = this.session.act(action);
    if (!result.ok) {
      this.say(describeRejection(isAlive(this.player) ? result.reason : 'dead'));
      return;
    }
    this.setBusy(true);
    this.letGo();
    const show = () => {
      // Do not leave an old result on screen if there is nothing to say about this one.
      this.say('');
      this.accept(action, result);
      this.night = this.isNight() ? 1 : 0;
      // Turning away drops how a try at a door went, unless there is more news than has been shown.
      if (action.type === 'open-door') this.isAboutAhead = this.message.length <= this.linesShown();
    };
    const finish = () => this.setBusy(false);
    // No time passes, so there is no jump to hide.
    if (action.type === 'scan') {
      show();
      finish();
      return;
    }
    if (action.type === 'inspect' || action.type === 'search-around') {
      this.time.delayedCall(INSPECT_MS, () => {
        show();
        finish();
        if (this.walked) this.isAboutAhead = true;
      });
      return;
    }
    const change = { ease: 'Stepped', easeParams: [5], yoyo: true, onYoyo: show, onComplete: finish };
    if (action.type === 'enter' || action.type === 'go' || action.type === 'leave') {
      this.closeDoors(show, finish);
      return;
    }
    const duration = action.type === 'sleep' ? SLEEP_FADE_MS : FADE_MS;
    this.tweens.add({ ...change, targets: this.curtain, alpha: 1, duration });
  }

  private setBusy(isBusy: boolean): void {
    this.busy = isBusy;
    this.drawPointer(isBusy);
    this.hudIsStale = true;
  }

  private drawPointer(isBusy: boolean): void {
    drawPointer(this.pointer.context, isBusy);
    this.pointer.refresh();
  }

  private startWalk(action: Extract<Action, { type: 'move' }>, progress: number): void {
    this.facing = action.direction;
    const from = this.player.position;
    const result = this.session.act(action);
    if (!result.ok) {
      this.blockedFor = BLOCKED_MS;
      this.say(describeRejection(isAlive(this.player) ? result.reason : 'dead'));
      return;
    }
    this.accept(action, result);
    this.walk = { from, to: this.player.position, progress };
    this.strides++;
    // A held key would carry them past what there is to notice here.
    if (result.events.some((event) => event.type === 'moved' && event.onHiddenCache)) this.letGo();
  }

  private accept(action: Action, { state, events }: Stepped): void {
    const before = this.state;
    const known = this.player.discovered.length;

    this.state = state;
    this.walked = walkView(state);
    this.insideLook = lookInside(state);
    this.world.closed = activeQuadrants(state);
    const { graves } = this.memory;
    const { text: epitaph } = readGrave(before, state, this.memory.isGraveUnread);
    const { screens, message: left } = writeStep(before, action, state, events, this.memory.visits, this.memory.run);
    // Last, so that nothing more urgent waits for it.
    const message = [left ?? describeStep(before, state, events, this.memory.visits), epitaph].filter(Boolean).join(' ');
    this.memory = rememberAction(this.memory, before, action, { state, events });
    if (this.player.discovered.length !== known || this.memory.graves !== graves) {
      this.world.scenery = placeScenery(state.map, visibleSites(state, state.playerId), this.memory.graves);
    }
    this.place.update(state);
    this.hudIsStale = true;
    // Nothing from before an encounter is still news after it.
    if (message || left !== null) this.say(message);
    this.isHeardBreakIn = playerEvents(state, events).some(({ type }) => type === 'heard-break-in');
    this.queueScreens(state, screens, events);
    if (events.some((event) => event.type === 'soldier-shot' && event.target === state.playerId && event.damage !== null)) this.flashFor(HIT_MS);
    const again = collarAgain(state, action, events);
    if (again) this.queue.push(again);
  }

  /** Line up what follows an action, in the order it happened, and then the end. */
  private queueScreens(state: GameState, screens: readonly StepScreen[], events: readonly GameEvent[]): void {
    this.queuePause = ANNOUNCEMENT_PAUSE_MS;
    const isCollapsed = events.some((event) => event.type === 'collapsed' && event.contestantId === state.playerId);
    for (const screen of screens) {
      if (screen.type === 'dawn') {
        const pages = writeAnnouncement(state, screen.event, ANNOUNCEMENT_WIDTH);
        this.queue.push({ type: 'announcement', day: screen.event.day, pages, page: 0 });
      } else if (screen.type === 'encounter') {
        // The player goes on aiming at the same person, if they are still there.
        this.queue.push({ ...screen, aim: this.menu?.type === 'encounter' ? this.menu.aim : null });
      } else if (screen.type !== 'scanned') {
        this.queue.push(screen);
      } else if (state.outcome === null && !isCollapsed) {
        const look = this.lookAround(screen.event);
        // Nothing hides the map in between if this is all there is.
        if (screens.length === 1) this.openMenu(look);
        else this.queue.push(look);
      }
    }
    const page = pageAfter(state, events, screens);
    if (page) this.queue.push(page);
    if (state.outcome !== null) {
      if (this.queue.length === 0) this.queuePause = END_PAUSE_MS;
      this.queue.push({ type: 'end', choice: 0, isClubbed: wasClubbed(state, playerEvents(state, events)) });
    }
  }

  /** The view a scan opens. */
  private lookAround({ discovered: found }: Extract<ContestantEvent, { type: 'scanned' }>): Menu {
    const first = visibleSites(this.state, this.state.playerId).find(({ id }) => found.includes(id));
    const { position } = this.player;
    const facing = first ? facingTowards(position, first.position) : this.facing;
    return { type: 'look', facing, found };
  }

  private say(message: string): void {
    this.isAboutAhead = false;
    this.isHeardBreakIn = false;
    this.message = wrapText(message, MESSAGE_WIDTH);
    this.messageFor = MESSAGE_MS;
    this.hudIsStale = true;
  }

  // Animation

  private updateMessage(delta: number): void {
    // Nothing is missed behind a menu, and what a look showed stays up for as long as it lasts.
    if (this.message.length === 0 || this.menu) return;
    const shown = this.linesShown();
    // Inside a place, the last thing that happened stays up until something else does.
    if (this.place.scene && this.message.length <= shown) return;
    this.messageFor -= delta;
    if (this.messageFor > 0) return;
    this.message = this.message.slice(shown);
    this.messageFor = MESSAGE_MS;
    this.hudIsStale = true;
  }

  private linesShown(): number {
    return linesShown(this.place.scene !== null || this.walked !== null, companionsView(this.state).length);
  }

  private updatePointer(delta: number): void {
    const isPointing = this.isPointing();
    if (isPointing && this.place.steer(this.walkKeys.pull(), delta)) this.hudIsStale = true;
    const isShown = this.place.scene !== null && !this.menu;
    const { x, y } = this.place.pointer;
    this.pointerImage
      .setVisible(isShown)
      .setPosition(WINDOW.left + Math.floor(x), WINDOW.top + Math.floor(y));
    const isOverLink = this.mouse !== null && this.clickAt(this.mouse) !== null;
    const isOverPlace = isShown && (!this.mouse || isInWindow(this.mouse));
    this.game.canvas.style.cursor = isOverPlace ? 'none' : isOverLink ? 'pointer' : 'default';
  }

  private updateQueue(delta: number): void {
    if (this.menu || this.walk || this.busy || this.feet?.isMoving) return;
    // Whatever else goes wrong, the player always gets to deal with whoever is there.
    if (this.queue.length === 0 && isOngoing(this.state)) this.queue.push(reopen(this.state));
    if (this.queue.length === 0) return;
    // What is said as the collars go off is too long for one screenful, and the end would cover the rest.
    if (this.queue[0]?.type === 'end' && this.message.length > this.linesShown() && diedAsTimeRanOut(this.state) > 0) return;
    // In a large place they are first seen from where the player stands.
    const next = encounterPage(this.queue[0] ?? null);
    // Whoever takes the player by surprise is not seen standing there first.
    if (this.walked && next?.view && next.view.stage !== 'chase' && next !== this.ahead && !isAttack(this.queue[0] ?? null)) {
      this.ahead = next;
      this.hudIsStale = true;
      this.queuePause = APPEAR_MS;
      this.letGo();
    }
    this.queuePause -= delta;
    if (this.queuePause <= 0) this.openNext();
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
    if (this.busy || this.menu || this.queue.length > 0 || this.blockedFor > 0) return;
    if (this.place.scene || this.walked || this.flagging) return;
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
      progress: Math.min(1, progress),
    };
  }

  private blockedSides(tile: Position): Direction[] {
    const { map } = this.state;
    return DIRECTIONS.filter((side) => !isWalkable(terrainAt(map, nextTile(tile, side))));
  }

  /** Nightfall goes in steps, as a change of palette did. */
  private nightShown(): number {
    return Math.round(this.night * NIGHTFALL_STEPS) / NIGHTFALL_STEPS;
  }

  private updatePalette(time: number, delta: number): void {
    const target = this.isNight() && !this.busy ? 1 : this.busy ? this.night : 0;
    const change = delta / NIGHTFALL_MS;
    this.night = target > this.night ? Math.min(target, this.night + change) : Math.max(target, this.night - change);

    const night = this.nightShown();
    const frame = Math.floor(time / WATER_FRAME_MS) % CYCLE_FRAMES;
    const key = `${night}/${frame}`;
    if (key === this.paletteKey) return;
    this.palette = createPalette(night, frame);
    this.paletteKey = key;
  }
}
