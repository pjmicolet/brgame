import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { npcOf, type Npc } from '../factors.ts';
import { companionsOf, record, tellPlayer, updateMind } from '../groups.ts';
import { createItem } from '../items.ts';
import { hostilityTo, weighPlot } from '../plotting.ts';
import type { Rng } from '../rng.ts';
import type { Contestant, DraftState } from '../types.ts';
import { change, giveCharacter, playerIn } from './basics.ts';
import { campWithCompanions } from './companions.ts';

const RULES = CONFIG.scenarios.plotter;

/** Has every reason to do it, so that it does not take until the last days, but is not beyond being talked out of it. */
const PLOTTER = {
  base: 'opportunist',
  traits: { empathy: 60, aggression: 100, determinism: 100, temptation: 100 },
  value: 'own-life',
  goal: { kind: 'survive', target: null },
} as const;

/** Put the player outdoors with food and a knife, beside a hungry companion with a bat who planned to kill them some hours ago. */
export function campWithPlotter(draft: DraftState, rng: Rng, plannedHoursAgo: number, hintedHoursAgo: number): DraftState {
  const { playerId, time } = draft;
  campWithCompanions(draft, rng, 1);
  const { id } = companionsOf(draft, playerId)[0] as Contestant;
  giveCharacter(draft, id, PLOTTER);
  change(draft, id, { activity: null, fatigue: 0, items: [createItem('bat')], ties: [], nourishedUntil: time });
  change(draft, playerId, { ties: playerIn(draft).ties.filter((tie) => tie.with !== id), items: [...playerIn(draft).items, createItem('bread')] });
  updateMind(draft, id, (mind) => ({ ...mind, experiences: mind.experiences.map((one) => ({ ...one, kind: 'violent-past' })), feelings: [{ toward: playerId, ...RULES.feels }] }));

  const me = npcOf(draft, id) as Npc;
  const player = playerIn(draft);
  const { isYes, reasons } = weighPlot(draft, me, player);
  if (!isYes) throw new Error(`Seed ${draft.seed}: the companion would not plan it`);
  const hinted = { at: time - hoursToTicks(hintedHoursAgo), times: CONFIG.betrayal.hints.most };
  const since = time - hoursToTicks(plannedHoursAgo);
  const plot = { victim: playerId, since, reasons, hostility: hostilityTo(me, player, time), hinted };
  updateMind(draft, id, (mind) => ({ ...mind, plot, isHintOpen: true }));
  draft.time = since;
  record(draft, id, 'planned-to-kill', [playerId], reasons);
  draft.time = time;
  draft.history.sort((a, b) => a.time - b.time);
  if (hintedHoursAgo === 0) tellPlayer(draft, id, 'spoke-darkly', [playerId]);
  return draft;
}
