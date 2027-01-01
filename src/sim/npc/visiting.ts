import { roomKindsOf } from '../building.ts';
import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { because, fromTrait, judge, type Factor } from '../judge.ts';
import { refusesToKill } from '../qualities.ts';
import { isMedicine } from '../items.ts';
import { isHeldBySoldiers, isLarge, largePlaceOf } from '../large-places.ts';
import { siteAt } from '../map.ts';
import { nearest, type Reach } from '../paths.ts';
import { placeOfSite } from '../places.ts';
import type { MedicineType, PlaceKind, Reason, Scene, Visit, VisibleSite, VisitKind } from '../types.ts';
import { openLockedDoor } from './break-in.ts';
import { act, isClosing, REST, type Context, type Decision } from './context.ts';
import { goSearching, isFed, unopenedIn } from './searching.ts';
import { goOut, lookAround, walkTo } from './travel.ts';

const RULES = CONFIG.visits;

interface Way {
  site: number;
  reach: Reach;
  /** Of the tile that the site is on. */
  index: number;
}

const isAt = ({ view }: Context, { site }: Visit): boolean => view.scene?.place === placeOfSite({ id: site });

const enterStage = ({ mind, view }: Context, visit: Visit, stage: Visit['stage']): void => {
  mind.visit = { ...visit, stage, since: view.time };
  if (stage === 'over') mind.visitedAt = { ...mind.visitedAt, [visit.site]: view.time };
};

/** Take in whether they have arrived for their visit, or are out again. */
export function followVisit(ctx: Context): void {
  const { mind, leader } = ctx;
  const { visit } = mind;
  if (visit?.stage === 'on-the-way') {
    if (isAt(ctx, visit)) enterStage(ctx, visit, 'inside');
    else if (leader) enterStage(ctx, visit, 'over');
  }
  if (visit?.stage === 'inside' && !isAt(ctx, visit)) {
    enterStage(ctx, visit, 'over');
    mind.deed = { type: 'left-large-place', visit: visit.kind, site: visit.site, reasons: [visit.ending ?? whatCutItShort(ctx)] };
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
  const way = isStillWorthIt ? wayTo(ctx, ({ id }) => id === visit.site) : null;
  const onward = way && approach(ctx, way);
  if (!onward) enterStage(ctx, visit, 'over');
  return onward;
}

/** Set out for medicine if they are hurt, but not to where they have only just been. */
export function seekMedicine(ctx: Context): Decision | null {
  if (missingPercent(ctx) < RULES.medicine.missingPercent || !needsMedicine(ctx)) return null;
  return setOut(ctx, 'medicine', forMedicine(ctx));
}

/** Lie in wait in a large place, or see what is there. Only where they have never been. */
export function lookForOthersOrAnswers(ctx: Context): Decision | null {
  const mayAttack = !refusesToKill(ctx.mind) && ctx.mind.goal.kind !== 'refuse' && !ctx.isHurt;
  return (mayAttack ? setOut(ctx, 'ambush', forAmbush(ctx)) : null) ?? setOut(ctx, 'look-around', forLookingAround(ctx));
}

function setOut(ctx: Context, kind: VisitKind, factors: readonly Factor[]): Decision | null {
  const { mind, view } = ctx;
  // Checked before the distance, as finding the way takes long.
  if (!judge(factors).isYes || !isFedFor(ctx, RULES.fedHours.toGo)) return null;
  const way = wayTo(ctx, (site) => (kind === 'medicine' ? isWorthTrying(ctx, site) : mind.visitedAt[site.id] === undefined));
  if (!way) return null;
  const distanceFactor = { points: way.reach.steps(way.index) * RULES.perStep, reason: because('far-away') };
  const { isYes, reasons } = judge([...factors, distanceFactor]);
  if (!isYes) return null;
  mind.visit = { kind, site: way.site, stage: 'on-the-way', since: view.time, ending: null };
  mind.deed = { type: 'headed-for-large-place', visit: kind, site: way.site, reasons };
  return approach(ctx, way);
}

const approach = (ctx: Context, { reach, index }: Way): Decision | null =>
  index === 0 ? goSearching(ctx) : walkTo(ctx, reach, index);

/** For medicine. */
function isWorthTrying({ mind, view }: Context, { id, kind }: VisibleSite): boolean {
  const visitedAt = mind.visitedAt[id];
  const isTooSoon = visitedAt !== undefined && view.time - visitedAt < hoursToTicks(RULES.againAfterHours);
  return !isTooSoon && largePlaceOf(kind).loot.types.some(isMedicine);
}

/**
 * To the nearest large place that suits them. Null if they do not know of any, have given up on it,
 * cannot get there, or are inside one.
 */
function wayTo(ctx: Context, suits: (site: VisibleSite) => boolean): Way | null {
  const { mind, view } = ctx;
  if (view.scene && isLarge(view.scene.placeKind)) return null;
  const isOpen = ({ id, position }: VisibleSite) => !mind.finishedSites.includes(id) && !isClosing(ctx, position);
  const sites = view.sites.filter((site) => isLarge(site.kind) && !isHeldBySoldiers(site.kind) && isOpen(site) && suits(site));
  if (sites.length === 0) return null;
  const reach = lookAround(ctx, RULES.steps);
  const index = nearest(reach, (tile) => siteAt(sites, tile) !== null);
  const site = index < 0 ? null : siteAt(sites, reach.tile(index));
  return site && { site: site.id, reach, index };
}

function carryOn(ctx: Context, visit: Visit): Decision {
  const { mind, view } = ctx;
  const scene = view.scene as Scene;
  const ending = visit.ending ?? whyLeave(ctx, visit);
  if (ending) return leaveFor(ctx, visit, ending);
  if (visit.kind === 'ambush') return lieInWait(ctx, scene);
  const lockedRoom = scene.lockedDoors.find((room) => appealOf(scene.placeKind, room) > 0);
  const opening = lockedRoom === undefined ? null : openLockedDoor(ctx, visit, lockedRoom);
  return opening ?? searchLikelyRooms(ctx, scene) ?? leaveFor(ctx, visit, because(mind.finishedRooms.includes(bestRoom(scene.placeKind)) ? 'nothing-left' : 'door-held'));
}

export function leaveFor(ctx: Context, visit: Visit, ending: Reason): Decision {
  const { mind } = ctx;
  if (visit.ending === null && ending.type === 'situation' && ending.situation === 'nothing-left') {
    mind.finishedSites = [...mind.finishedSites, visit.site];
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

/** Search what is most promising first, and leave out rooms that never hold any loot. Null once they are through. */
function searchLikelyRooms(ctx: Context, scene: Scene): Decision | null {
  const { mind, view } = ctx;
  const isDone = mind.finishedRooms.includes(scene.room);
  const better = mostPromisingDoor(ctx, scene);
  const isBetterThanHere = better !== undefined && appealOf(scene.placeKind, better) > appealOf(scene.placeKind, scene.room);
  if (!isDone && !isBetterThanHere) {
    const thing = isPassage(scene.placeKind, scene.room) ? null : unopenedIn(ctx, scene);
    if (thing !== null) return act(ctx, { type: 'inspect', thing });
    mind.finishedRooms = [...mind.finishedRooms, scene.room];
  }
  const next = better ?? view.wayBack[0];
  return next === undefined ? null : act(ctx, { type: 'go', room: next });
}

/** Wait where others are most likely to come. */
function lieInWait(ctx: Context, scene: Scene): Decision {
  const { mind } = ctx;
  const best = bestRoom(scene.placeKind);
  if (scene.room === best || scene.lockedDoors.includes(best)) return act(ctx, REST);
  mind.finishedRooms = [...mind.finishedRooms, scene.room];
  const next = mostPromisingDoor(ctx, scene);
  return act(ctx, next === undefined ? REST : { type: 'go', room: next });
}

/** What the signs over the doors promise. Undefined if they are done with all of them that may lead to anything. */
const mostPromisingDoor = ({ mind }: Context, { placeKind, doors }: Scene): number | undefined =>
  doors
    .filter((door) => !mind.finishedRooms.includes(door) && appealOf(placeKind, door) > 0)
    .sort((a, b) => appealOf(placeKind, b) - appealOf(placeKind, a))[0];

function isPassage(place: PlaceKind, room: number): boolean {
  const { plan, passages } = largePlaceOf(place);
  return passages.some((kind) => kind === roomKindsOf(plan)[room]);
}

/** How likely it is that there is loot in a room, or behind it. */
const appealOf = (place: PlaceKind, room: number): number =>
  isPassage(place, room) ? RULES.passageAppeal : lootWeights(place)[room] ?? 0;

/** The room where loot is most likely. */
function bestRoom(place: PlaceKind): number {
  const weights = lootWeights(place);
  return weights.indexOf(Math.max(...weights));
}

/** By number of the room, of all kinds of loot together. */
function lootWeights(place: PlaceKind): number[] {
  const { plan, loot } = largePlaceOf(place);
  return roomKindsOf(plan).map((kind) => Object.values(loot.weights).reduce((sum, weights) => sum + (weights[kind] ?? 0), 0));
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
