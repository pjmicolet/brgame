import { CONFIG } from './config.ts';
import { foodOf, fromFeelings, npcOf, type Npc } from './factors.ts';
import { isFondOf } from './feelings.ts';
import { because, fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { memoriesOf } from './memories.ts';
import { fighterIn, foesOf, handOf, isActive, isPrincipal, matesOf, opponentOf, sideOf } from './sides.ts';
import type { Contestant, ContestantId, Fight, Fighter, GameState, Melee, Memory, Reason } from './types.ts';
import {
  advantageOver, attackFactors, fromHostility, fromNumbers, lossOf, refusal, situation, weighAttacking, weighStopping, within,
} from './violence.ts';

/** How companions decide what to do in a fight of several people. See judge.ts for how they weigh things. */

const RULES = CONFIG.violence.company;

const personIn = (state: GameState, id: ContestantId): Contestant => state.contestants[id] as Contestant;
const asFighter = (fight: Fight, id: ContestantId): Fighter => fighterIn(fight, id) as Fighter;

/** Someone they would never lay a hand on, whichever side that person is on. */
export const caresAbout = ({ ties, mind }: Npc, id: ContestantId, now: number): boolean =>
  ties.some((tie) => tie.with === id && (tie.kind === 'family' || tie.kind === 'partner' || tie.kind === 'friend')) ||
  isFondOf(mind, id, now);

/** What they feel about those on their side who are still there. */
const fromMates = (state: GameState, fight: Fight, me: Npc): Factor[] =>
  fromFeelings(me, matesOf(fight, me.id).map((id) => personIn(state, id)), state.time);

/** What speaks for one thing, as something that speaks against another. */
const against = (factors: Factor[]): Factor[] => factors.map(({ points, reason }) => ({ points: -points, reason }));

/** The companions of theirs who are out of the fight. */
const downWith = (fight: Fight, me: Npc): ContestantId[] =>
  (fight.melee as Melee).people.filter(({ id, side, out }) => out !== null && side === sideOf(fight, me.id) && id !== me.id).map(({ id }) => id);

/** The companion who started it, if that was wrong in their eyes. */
function fromQuarrel(fight: Fight, me: Npc, points: number): Factor[] {
  return asFighter(fight, me.id).isAgainst ? [situation(points, 'not-their-quarrel', fight.between[0])] : [];
}

/** Whether it was right of a companion to attack someone. */
export function weighApproval(state: GameState, me: Npc, attackerId: ContestantId, victimId: ContestantId): Verdict {
  const { time } = state;
  const { value } = me.mind;
  if (caresAbout(me, victimId, time)) return refusal(because('cares-about', victimId));
  const { tolerance, noKilling, wronged } = RULES.approve;
  const wrong = wrongBy(me, victimId);
  // That it was easy does not make it right.
  const motives = attackFactors(state, me, personIn(state, victimId)).filter(({ reason }) => reason.type !== 'situation' || !ODDS.has(reason.situation));
  return judge([
    ...motives,
    situation(tolerance, 'used-to-company', attackerId),
    ...fromFeelings(me, [personIn(state, attackerId)], time),
    ...(value === 'no-killing' ? [{ points: noKilling, reason: { type: 'value', value } } as const] : []),
    ...(wrong ? [{ points: wronged, reason: { type: 'memory', memory: wrong.kind, of: victimId, time: wrong.time } } as const] : []),
  ]);
}

const ODDS: ReadonlySet<string> = new Set(['easy-target', 'outmatched', 'strength-in-numbers', 'asleep']);
const WRONGS: ReadonlySet<string> = new Set(['attacked', 'attacked-companion', 'killed-companion', 'suspected', 'stole-food', 'threatened', 'robbed-by', 'attacked-dear']);

/** What someone holds against this person, if anything. */
export const wrongBy = ({ mind }: Npc, id: ContestantId): Memory | undefined =>
  memoriesOf(mind).find(({ who, kind }) => who === id && WRONGS.has(kind));

/** Whether to strike at someone on the other side. */
export function weighStriking(state: GameState, fight: Fight, me: Npc, targetId: ContestantId): Verdict {
  const { value } = me.mind;
  if (caresAbout(me, targetId, state.time)) return refusal(because('cares-about', targetId));
  const isFirstBlow = !(fight.melee as Melee).hasStruck[sideOf(fight, me.id) === 0 ? 1 : 0];
  if (value === 'no-killing' && isFirstBlow) return refusal({ type: 'value', value });
  return judge(strikeFactors(state, fight, me, targetId));
}

function strikeFactors(state: GameState, fight: Fight, me: Npc, targetId: ContestantId): Factor[] {
  const rules = RULES.strike;
  const { mind } = me;
  const { value, goal, outlook } = mind;
  const target = personIn(state, targetId);
  const mates = matesOf(fight, me.id);
  const isDefending = sideOf(fight, me.id) === 1;
  const edge = within(advantageOver(me, target, handOf(fight, me.id), handOf(fight, targetId)) * rules.perDoubling, rules.mostFromStrength);
  const worstOff = worstOf(state, mates);
  const isForTarget =
    (goal.kind === 'score' && goal.target === targetId) || (goal.kind === 'protect' && mates.includes(goal.target ?? -1));
  return [
    situation(rules.reluctance, 'no-harm-in-it', targetId),
    fromTrait(mind, 'loyal', rules.loyalPercent),
    fromTrait(mind, 'bold', rules.boldPercent),
    ...(isDefending
      ? [situation(rules.companionAttacked, 'companion-attacked', fight.between[1])]
      : [fromTrait(mind, 'generous', rules.generousPercent), ...fromQuarrel(fight, me, rules.notTheirQuarrel)]),
    { points: rules.values[value], reason: { type: 'value', value } },
    {
      points: isForTarget ? rules.target[goal.kind as 'score' | 'protect'] : rules.goals[goal.kind],
      reason: { type: 'goal', goal: goal.kind, target: goal.target },
    },
    { points: rules.outlook[outlook], reason: { type: 'outlook', outlook } },
    ...fromMates(state, fight, me),
    ...fromHostility(me, target, state.time),
    situation(edge, edge > 0 ? 'easy-target' : 'outmatched', targetId),
    fromNumbers(fight, me.id, rules.perPerson),
    situation((lossOf(me) * rules.hurtPercent) / 100, 'badly-hurt', targetId),
    ...(worstOff ? [situation((lossOf(worstOff) * rules.inDangerPercent) / 100, 'companion-in-danger', worstOff.id)] : []),
    ...downWith(fight, me).map((id) =>
      situation(rules.companionDown + ((mind.traits.bold - 50) * rules.companionDownBoldPercent) / 100, 'companion-down', id)),
  ];
}

const worstOf = (state: GameState, ids: readonly ContestantId[]): Contestant | undefined =>
  ids.map((id) => personIn(state, id)).sort((a, b) => lossOf(b) - lossOf(a))[0];

/** Whether to get out of it. */
export function weighRunning(state: GameState, fight: Fight, me: Npc): Verdict {
  const rules = RULES.run;
  const { mind } = me;
  const { value, goal, outlook } = mind;
  const foes = foesOf(fight, me.id).map((id) => personIn(state, id));
  const edgeOver = (foe: Contestant) => advantageOver(me, foe, handOf(fight, me.id), handOf(fight, foe.id));
  const [strongest] = foes.sort((a, b) => edgeOver(a) - edgeOver(b)) as [Contestant];
  const danger = within(-edgeOver(strongest) * rules.perDoubling, rules.mostFromStrength);
  const isProtecting = goal.kind === 'protect' && matesOf(fight, me.id).includes(goal.target ?? -1);
  return judge([
    { points: rules.reluctance, reason: because('used-to-company') },
    fromTrait(mind, 'loyal', rules.loyalPercent),
    fromTrait(mind, 'bold', rules.boldPercent),
    fromTrait(mind, 'calm', rules.calmPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
    { points: isProtecting ? rules.protects : rules.goals[goal.kind], reason: { type: 'goal', goal: goal.kind, target: goal.target } },
    { points: rules.outlook[outlook], reason: { type: 'outlook', outlook } },
    ...against(fromMates(state, fight, me)),
    // Only fear drives them away. The rest of what they feel is a reason to fight.
    ...fromFeelings(me, foes, state.time)
      .filter(({ reason }) => reason.type === 'feeling' && reason.feeling === 'fear')
      .map(({ points, reason }) => ({ points: -points, reason })),
    situation(danger, danger > 0 ? 'outmatched' : 'easy-target', strongest.id),
    fromNumbers(fight, me.id, rules.perPerson),
    situation((lossOf(me) * rules.hurtPercent) / 100, 'badly-hurt', strongest.id),
    ...fromQuarrel(fight, me, rules.notTheirQuarrel),
    ...downWith(fight, me).map((id) => situation(rules.companionDown, 'companion-down', id)),
  ]);
}

/** Whether to take the blows meant for a companion. */
export function weighProtecting(state: GameState, fight: Fight, me: Npc, ward: Contestant): Verdict {
  const rules = RULES.protect;
  const { mind } = me;
  const { value, goal } = mind;
  return judge([
    situation(rules.reluctance, 'no-harm-in-it', ward.id),
    fromTrait(mind, 'loyal', rules.loyalPercent),
    fromTrait(mind, 'bold', rules.boldPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
    ...(goal.kind === 'protect' && goal.target === ward.id
      ? [{ points: rules.target, reason: { type: 'goal', goal: goal.kind, target: ward.id } } as const]
      : []),
    ...fromFeelings(me, [ward], state.time),
    situation((lossOf(ward) * rules.inDangerPercent) / 100, 'companion-in-danger', ward.id),
    situation((lossOf(me) * rules.hurtPercent) / 100, 'badly-hurt', ward.id),
    ...fromQuarrel(fight, me, rules.notTheirQuarrel),
  ]);
}

/** Whether to ask the others to stop. */
export function weighPleading(state: GameState, fight: Fight, me: Npc): Verdict {
  const rules = RULES.plead;
  const { mind } = me;
  const { value } = mind;
  const dear = foesOf(fight, me.id).find((id) => caresAbout(me, id, state.time));
  return judge([
    { points: rules.reluctance, reason: because('no-harm-in-it') },
    fromTrait(mind, 'generous', rules.generousPercent),
    fromTrait(mind, 'bold', rules.boldPercent),
    situation((me.stats.conversation - 5) * rules.perConversation, 'talked-round', me.id),
    { points: rules.values[value], reason: { type: 'value', value } },
    ...(dear === undefined ? [] : [situation(rules.caresAbout, 'cares-about', dear)]),
    ...fromQuarrel(fight, me, rules.notTheirQuarrel),
  ]);
}

/** Whether to stop as well, now that a companion has asked the others to. */
export const weighFollowing = (state: GameState, fight: Fight, me: Npc, leader: ContestantId, foe: ContestantId): Verdict =>
  weighStopping(me, personIn(state, foe), fight, state.time, [situation(RULES.follow, 'talked-round', leader)]);

/** Whether to mind that `others` have kept everything they won together. */
export function weighMinding(state: GameState, me: Npc, others: readonly Contestant[]): Verdict {
  const { readiness, generousPercent, noFood, fairness } = RULES.cheated;
  const { value } = me.mind;
  return judge([
    { points: readiness, reason: because('has-more-food', others[0]?.id) },
    fromTrait(me.mind, 'generous', generousPercent),
    ...(foodOf(me) === 0 ? [{ points: noFood, reason: { type: 'need', need: 'no-food' } } as const] : []),
    ...(value === 'fairness' ? [{ points: fairness, reason: { type: 'value', value } } as const] : []),
    ...fromFeelings(me, others, state.time).map(({ points, reason }) => ({ points: -points / 2, reason })),
  ]);
}

/**
 * Whom to go for, and what speaks for it. Someone who has stepped back is left alone, except by
 * the person who attacked them and by those who would attack them anyway. Null with the reasons why
 * nobody is worth it.
 */
export function chooseTarget(state: GameState, fight: Fight, me: Npc): { target: ContestantId | null; verdict: Verdict } {
  const { about } = asFighter(fight, me.id);
  const foes = foesOf(fight, me.id);
  const rival = isPrincipal(fight, me.id) ? opponentOf(fight, me.id) : null;
  const isFair = (id: ContestantId) => {
    if (isActive(fight, id)) return true;
    const isVictim = id === fight.between[1] && asFighter(fight, id).stance !== 'stopped';
    return isVictim || weighAttacking(state, me, personIn(state, id)).isYes;
  };
  const fair = foes.filter(isFair);
  const [first] = foes as [ContestantId];
  if (fair.length === 0) return { target: null, verdict: weighAttacking(state, me, personIn(state, first)) };
  const options = fair.map((id) => ({ id, verdict: weighStriking(state, fight, me, id) }));
  // They stay with whoever they are up against, unless there is a good reason to turn to another.
  const pull = ({ id, verdict: { score } }: (typeof options)[number]) => score + (id === (about ?? rival) ? RULES.strike.sticking : 0);
  const [best] = options.sort((a, b) => pull(b) - pull(a)) as [(typeof options)[number]];
  // The two that it began with are in it whether they like it or not.
  const isDear = caresAbout(me, best.id, state.time) && best.id !== rival;
  if (rival !== null && !isDear) return { target: best.verdict.score === Number.NEGATIVE_INFINITY && fair.includes(rival) ? rival : best.id, verdict: best.verdict };
  return { target: best.verdict.isYes ? best.id : null, verdict: best.verdict };
}

export type Choice =
  | { does: 'run' | 'plead' | 'hold-back'; reasons: readonly Reason[] }
  | { does: 'strike' | 'protect'; whom: ContestantId; reasons: readonly Reason[] };

/** What someone does about a fight that a companion got into. */
export function chooseSide(state: GameState, fight: Fight, id: ContestantId): Choice {
  const me = npcOf(state, id) as Npc;
  const { stance, hasPleaded: hasAsked } = asFighter(fight, id);
  if (stance === 'stopped') return { does: 'hold-back', reasons: [] };
  const run = weighRunning(state, fight, me);
  if (run.isYes) return { does: 'run', reasons: run.reasons };

  const { target, verdict } = chooseTarget(state, fight, me);
  const options: { choice: Choice; score: number }[] = [];
  const offer = ({ isYes, score, reasons }: Verdict, choice: Omit<Choice, 'reasons'>) => {
    if (isYes) options.push({ choice: { ...choice, reasons } as Choice, score });
  };
  if (target !== null) offer(verdict, { does: 'strike', whom: target } as Choice);
  if (target !== null || foesOf(fight, id).some((foe) => isActive(fight, foe))) {
    for (const ward of matesOf(fight, id).filter((mate) => isActive(fight, mate))) {
      // Two who shield each other shield nobody.
      if (asFighter(fight, ward).about === id && asFighter(fight, ward).stance === 'protects') continue;
      offer(weighProtecting(state, fight, me, personIn(state, ward)), { does: 'protect', whom: ward } as Choice);
    }
    if (!hasAsked) offer(weighPleading(state, fight, me), { does: 'plead' });
  }
  const [best] = options.sort((a, b) => b.score - a.score);
  return best?.choice ?? { does: 'hold-back', reasons: verdict.reasons };
}
