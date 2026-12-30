import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { HOSPITAL_ROOMS } from '../hospital.ts';
import { because, fromTrait, judge, type Factor } from '../judge.ts';
import { distance } from '../map.ts';
import { nearest, type Reach } from '../paths.ts';
import type { HospitalRoomKind, MedicineType, Reason, Scene, Visit, VisitKind } from '../types.ts';
import { openLockedDoor } from './break-in.ts';
import { act, isClosing, REST, type Context, type Decision } from './context.ts';
import { goSearching, isFed, unopenedIn } from './searching.ts';
import { goOut, lookAround, walkTo } from './travel.ts';

const RULES = CONFIG.visits;

interface Way {
  reach: Reach;
  /** Of the hospital. */
  index: number;
}

const isInHospital = ({ view }: Context): boolean => view.scene?.placeKind === 'hospital';

const enterStage = ({ mind, view }: Context, visit: Visit, stage: Visit['stage']): void => {
  mind.visit = { ...visit, stage, since: view.time };
};

/** Take in whether they have arrived for their visit, or are out again. */
export function followVisit(ctx: Context): void {
  const { mind, leader } = ctx;
  const { visit } = mind;
  if (visit?.stage === 'on-the-way') {
    if (isInHospital(ctx)) enterStage(ctx, visit, 'inside');
    else if (leader) enterStage(ctx, visit, 'over');
  }
  if (visit?.stage === 'inside' && !isInHospital(ctx)) {
    enterStage(ctx, visit, 'over');
    mind.deed = { type: 'left-hospital', visit: visit.kind, reasons: [visit.ending ?? whatCutItShort(ctx)] };
  }
}

function whatCutItShort(ctx: Context): Reason {
  if (isClosing(ctx, ctx.view.me.position)) return because('area-closing');
  return ctx.leader ? because('went-with-leader', ctx.leader.id) : because('not-alone-there');
}

/** Go on with a visit that they have set out on. */
export function continueVisit(ctx: Context): Decision | null {
  const { visit } = ctx.mind;
  if (visit?.stage === 'inside') return carryOn(ctx, visit);
  if (visit?.stage !== 'on-the-way') return null;
  const isStillWorthIt = isFedFor(ctx, RULES.fedHours.toStay) && (visit.kind !== 'medicine' || needsMedicine(ctx));
  const way = isStillWorthIt ? wayThere(ctx) : null;
  const onward = way && approach(ctx, way);
  if (!onward) enterStage(ctx, visit, 'over');
  return onward;
}

/** Set out for medicine if they are hurt, unless they have only just been there. */
export function seekMedicine(ctx: Context): Decision | null {
  const { visit } = ctx.mind;
  const isTooSoon = visit !== null && ctx.view.time - visit.since < hoursToTicks(RULES.againAfterHours);
  if (isTooSoon || missingPercent(ctx) < RULES.medicine.missingPercent || !needsMedicine(ctx)) return null;
  return setOut(ctx, 'medicine', forMedicine(ctx));
}

/** Lie in wait in the hospital, or see what is there. Only for those who have never been. */
export function lookForOthersOrAnswers(ctx: Context): Decision | null {
  if (ctx.mind.visit !== null) return null;
  const mayAttack = ctx.mind.value !== 'no-killing' && ctx.mind.goal.kind !== 'refuse' && !ctx.isHurt;
  return (mayAttack ? setOut(ctx, 'ambush', forAmbush(ctx)) : null) ?? setOut(ctx, 'look-around', forLookingAround(ctx));
}

function setOut(ctx: Context, kind: VisitKind, factors: readonly Factor[]): Decision | null {
  const { mind, view } = ctx;
  // Checked before the distance, as finding the way takes long.
  if (!judge(factors).isYes || !isFedFor(ctx, RULES.fedHours.toGo)) return null;
  const way = wayThere(ctx);
  if (!way) return null;
  const distanceFactor = { points: way.reach.steps(way.index) * RULES.perStep, reason: because('far-away') };
  const { isYes, reasons } = judge([...factors, distanceFactor]);
  if (!isYes) return null;
  mind.visit = { kind, stage: 'on-the-way', since: view.time, ending: null };
  mind.deed = { type: 'headed-for-hospital', visit: kind, reasons };
  return approach(ctx, way);
}

const approach = (ctx: Context, { reach, index }: Way): Decision | null =>
  index === 0 ? goSearching(ctx) : walkTo(ctx, reach, index);

/** Null if they do not know of the hospital, have given up on it, cannot get there, or are inside. */
function wayThere(ctx: Context): Way | null {
  const site = ctx.view.sites.find(({ kind }) => kind === 'hospital');
  if (!site || ctx.mind.finishedSites.includes(site.id) || isClosing(ctx, site.position) || isInHospital(ctx)) return null;
  const reach = lookAround(ctx, RULES.steps);
  const index = nearest(reach, (tile) => distance(tile, site.position) === 0);
  return index < 0 ? null : { reach, index };
}

function carryOn(ctx: Context, visit: Visit): Decision {
  const scene = ctx.view.scene as Scene;
  const ending = visit.ending ?? whyLeave(ctx, visit);
  if (ending) return leaveFor(ctx, visit, ending);
  if (visit.kind === 'ambush') return lieInWait(ctx, scene);
  const lockedRoom = scene.lockedDoors.find((room) => appealOf(room) > 0);
  const opening = lockedRoom === undefined ? null : openLockedDoor(ctx, visit, lockedRoom);
  return opening ?? searchLikelyRooms(ctx, scene) ?? leaveFor(ctx, visit, because(isShutOut(ctx, visit) ? 'door-held' : 'nothing-left'));
}

const PHARMACY = HOSPITAL_ROOMS.indexOf('pharmacy');

const isShutOut = ({ mind }: Context, { doorTries = 0 }: Visit): boolean =>
  doorTries >= CONFIG.locks.npcTries && !mind.finishedRooms.includes(PHARMACY);

export function leaveFor(ctx: Context, visit: Visit, ending: Reason): Decision {
  const { mind, view } = ctx;
  if (visit.ending === null && ending.type === 'situation' && ending.situation === 'nothing-left') {
    const hospital = view.sites.filter(({ kind }) => kind === 'hospital').map(({ id }) => id);
    mind.finishedSites = [...mind.finishedSites, ...hospital];
  }
  mind.visit = { ...visit, ending };
  return goOut(ctx);
}

/** Why they have had enough of it, or null if they have not. */
function whyLeave(ctx: Context, { kind, since }: Visit): Reason | null {
  const { me, time } = ctx.view;
  if (!isFedFor(ctx, RULES.fedHours.toStay)) return { type: 'need', need: 'hungry' };
  if (kind === 'medicine' && !needsMedicine(ctx)) return because('found-enough');
  if (kind !== 'ambush' && me.location?.signs === 'stripped') return because('nothing-left');
  return time - since >= hoursToTicks(RULES.hours[kind]) ? because('stayed-long-enough') : null;
}

/** Search what is most promising first, and leave out rooms that never hold medicine. Null once they are through. */
function searchLikelyRooms(ctx: Context, scene: Scene): Decision | null {
  const { mind, view } = ctx;
  const isDone = mind.finishedRooms.includes(scene.room);
  const better = mostPromisingDoor(ctx, scene);
  const isBetterThanHere = better !== undefined && appealOf(better) > appealOf(scene.room);
  if (!isDone && !isBetterThanHere) {
    const thing = isPassage(scene.room) ? null : unopenedIn(ctx, scene);
    if (thing !== null) return act(ctx, { type: 'inspect', thing });
    mind.finishedRooms = [...mind.finishedRooms, scene.room];
  }
  const next = better ?? view.wayBack[0];
  return next === undefined ? null : act(ctx, { type: 'go', room: next });
}

/** Wait where whoever wants medicine is likely to come. */
function lieInWait(ctx: Context, scene: Scene): Decision {
  const { mind } = ctx;
  if (scene.room === PHARMACY || scene.lockedDoors.includes(PHARMACY)) return act(ctx, REST);
  mind.finishedRooms = [...mind.finishedRooms, scene.room];
  const next = mostPromisingDoor(ctx, scene);
  return act(ctx, next === undefined ? REST : { type: 'go', room: next });
}

/** What the signs over the doors promise. Undefined if they are done with all of them that may lead to anything. */
const mostPromisingDoor = ({ mind }: Context, { doors }: Scene): number | undefined =>
  doors
    .filter((door) => !mind.finishedRooms.includes(door) && appealOf(door) > 0)
    .sort((a, b) => appealOf(b) - appealOf(a))[0];

const PASSAGES: readonly (HospitalRoomKind | undefined)[] = ['front-corridor', 'back-corridor'];
const isPassage = (room: number): boolean => PASSAGES.includes(HOSPITAL_ROOMS[room]);

/** How likely it is that there is medicine in a room, or behind it. */
function appealOf(room: number): number {
  if (isPassage(room)) return RULES.passageAppeal;
  const kind = HOSPITAL_ROOMS[room] as HospitalRoomKind;
  const weights: Partial<Record<HospitalRoomKind, number>>[] = Object.values(CONFIG.hospital.medicineWeights);
  return weights.reduce((sum, weight) => sum + (weight[kind] ?? 0), 0);
}

const isFedFor = ({ food, hoursFed }: Context, hours: number): boolean =>
  hoursFed + food * CONFIG.hunger.hoursPerFood >= hours;

const missingPercent = ({ view: { me } }: Context): number => ((me.maxHealth - me.health) * 100) / me.maxHealth;

/** Whether they would still be badly off with all the medicine that they carry. */
function needsMedicine({ view: { me } }: Context): boolean {
  const { bandages, 'medicine-kit': kit } = CONFIG.medicine;
  const carried = (type: MedicineType) => me.items.filter((item) => item.type === type).length;
  const healed = me.health + carried('bandages') * bandages.healing + carried('medicine-kit') * kit.healing;
  return healed * 100 < me.maxHealth * RULES.medicine.enoughPercent;
}

function forMedicine(ctx: Context): Factor[] {
  const { danger, boldPercent, perMissingPercent, company, recklessBonus } = RULES.medicine;
  return [
    { points: missingPercent(ctx) * perMissingPercent, reason: { type: 'need', need: 'healing' } },
    { points: danger, reason: because('others-will-come') },
    fromTrait(ctx.mind, 'bold', boldPercent),
    { points: ctx.view.companions.length > 0 ? company : 0, reason: because('strength-in-numbers') },
    ifReckless(ctx, recklessBonus),
  ];
}

function forAmbush(ctx: Context): Factor[] {
  const { chance, reluctance, boldPercent, generousPercent, armed, survive, ownLife, recklessBonus } = RULES.ambush;
  const { goal, value } = ctx.mind;
  const isArmed = ctx.view.me.items.some(({ kind }) => kind === 'weapon');
  return [
    { points: chance, reason: because('others-will-come') },
    { points: reluctance, reason: { type: 'value', value } },
    fromTrait(ctx.mind, 'bold', boldPercent),
    fromTrait(ctx.mind, 'generous', generousPercent),
    { points: isArmed ? armed : 0, reason: because('well-armed') },
    { points: goal.kind === 'survive' ? survive : 0, reason: { type: 'goal', goal: goal.kind, target: goal.target } },
    { points: value === 'own-life' ? ownLife : 0, reason: { type: 'value', value } },
    ifReckless(ctx, recklessBonus),
  ];
}

function forLookingAround(ctx: Context): Factor[] {
  const { danger, boldPercent, truth, nowhereElse, wary, recklessBonus } = RULES['look-around'];
  const { goal } = ctx.mind;
  const becauseOfGoal: Reason = { type: 'goal', goal: goal.kind, target: goal.target };
  const isWary = goal.kind === 'refuse' || goal.kind === 'home';
  return [
    { points: danger, reason: because('others-will-come') },
    fromTrait(ctx.mind, 'bold', boldPercent),
    { points: goal.kind === 'truth' ? truth : 0, reason: becauseOfGoal },
    { points: isWary ? wary : 0, reason: becauseOfGoal },
    // They get this far without enough food only if there was nothing left to search nearby.
    { points: isFed(ctx) ? 0 : nowhereElse, reason: because('nowhere-else') },
    ifReckless(ctx, recklessBonus),
  ];
}

const ifReckless = ({ isReckless }: Context, points: number): Factor =>
  ({ points: isReckless ? points : 0, reason: { type: 'outlook', outlook: 'take-risks' } });
