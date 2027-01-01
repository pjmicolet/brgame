import { appearanceOf } from '../appearance.ts';
import { required } from '../assert.ts';
import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { memoriesOfKind } from '../memories.ts';
import type { Npc } from '../factors.ts';
import { companionsInSight, record } from '../groups.ts';
import { qualityOf } from '../qualities.ts';
import { isVisibleTo, learnOf } from '../knowledge.ts';
import { goalToAskAbout, personIn } from '../player-goals.ts';
import { weighAnswering } from '../talking.ts';
import type { Contact, ContestantId, DraftState, GameEvent, Question, Reason, Talk, Testimony } from '../types.ts';
import { isAtBase } from '../violence.ts';
import { giveWarning, warningFrom } from '../warnings.ts';
import { change, encounterIn, npcIn, playerIn, tell, type Told } from './basics.ts';
import { shareFood } from './sharing.ts';

const RULES = CONFIG.encounters;

export function ask(draft: DraftState, question: Question): GameEvent {
  const { other, asked } = encounterIn(draft);
  change(draft, { asked: [...asked, question] });
  return tell(draft, other, answer(draft, npcIn(draft, other), question));
}

function answer(draft: DraftState, me: Npc, question: Question): Told {
  if (question === 'ask-food') return shareFood(draft, me);
  const verdict = weighAnswering(me, playerIn(draft), question === 'ask-name' ? 'name' : 'seen', draft.time);
  if (!verdict.isYes) return keepQuiet(draft, me, question, verdict.reasons);
  if (question === 'ask-seen') {
    const seen = testify(draft, me);
    learn(draft, seen);
    return { type: 'told-seen', seen };
  }
  const others = draft.acquaintances.filter(({ id }) => id !== me.id);
  draft.acquaintances = [...others, { id: me.id, isNamed: true }];
  return { type: 'told-name', name: me.name };
}

function keepQuiet(draft: DraftState, me: Npc, question: 'ask-name' | 'ask-seen', reasons: readonly Reason[]): Told {
  record(draft, me.id, 'kept-quiet', [draft.playerId], reasons);
  if (question === 'ask-seen') learn(draft, 'refused');
  return { type: 'would-not-say', question };
}

/** Keep what they said for the rest of the conversation, if there is one. */
function learn(draft: DraftState, news: Talk['news']): void {
  const talk = draft.encounter?.talk;
  if (talk) change(draft, { talk: { ...talk, news } });
}

/** The most useful thing they know and are willing to tell. */
function testify(draft: DraftState, me: Npc): Testimony {
  const warning = warningFrom(draft, me.id);
  if (warning !== null) return giveWarning(draft, me.id, warning);
  return (
    tellOfKiller(draft, me) ?? tellOfAttacker(draft, me) ?? showHiddenPlace(draft, me) ?? tellOfPerson(draft, me) ?? tellOfSearch(draft, me) ?? { kind: 'nothing' }
  );
}

function tellOfAttacker(draft: DraftState, me: Npc): Testimony | null {
  const violence = memoriesOfKind(me.mind, ['attacked', 'attacked-companion', 'killed-companion']).findLast(
    ({ who }) => who !== draft.playerId,
  );
  if (!violence) return null;
  const who = personIn(draft, required(violence.who, `Contestant ${me.id} remembers '${violence.kind}' by nobody`));
  return { kind: 'attacker', ...appearanceOf(who), hasKilled: violence.kind === 'killed-companion', time: violence.time };
}

function showHiddenPlace(draft: DraftState, me: Npc): Testimony | null {
  if (qualityOf(me.mind, 'generous') < RULES.talk.placesFromGenerous) return null;
  const player = playerIn(draft);
  const place = draft.sites.find(
    (site) => me.discovered.includes(site.id) && !me.mind.finishedSites.includes(site.id) && !isVisibleTo(player, site),
  );
  if (!place) return null;
  learnOf(draft, player.id, place);
  return { kind: 'hidden-place', site: place.id, siteKind: place.kind, position: place.position };
}

function tellOfKiller(draft: DraftState, me: Npc): Testimony | null {
  const seen = lastContact(draft, me, (contact) => isNews(draft, contact) && personIn(draft, otherThan(me.id, contact)).isKiller === true);
  return seen && describe(draft, me, seen);
}

const isNews = ({ time }: DraftState, contact: Contact): boolean => contact.time >= time - hoursToTicks(RULES.newsHours);

function tellOfPerson(draft: DraftState, me: Npc): Testimony | null {
  const seen = lastContact(draft, me, (contact) => !contact.between.includes(draft.playerId) && isNews(draft, contact));
  return seen && describe(draft, me, seen);
}

function tellOfSearch(draft: DraftState, me: Npc): Testimony | null {
  const searched = draft.sites.find(({ id, kind }) => kind === 'lot' && id === me.mind.finishedSites.at(-1));
  return searched ? { kind: 'searched-building', site: searched.id, position: searched.position } : null;
}

interface Seen extends Pick<Contact, 'position' | 'time'> {
  who: ContestantId;
}

/** Leaves out the base, since everyone saw everyone leave there. */
function lastContact(draft: DraftState, me: Npc, fits: (contact: Contact) => boolean): Seen | null {
  const contact = draft.contacts.findLast(
    (one) => one.noticedBy.includes(me.id) && fits(one) && !isAtBase(draft, one.position),
  );
  return contact ? { who: otherThan(me.id, contact), position: contact.position, time: contact.time } : null;
}

const otherThan = (id: ContestantId, { between: [a, b] }: Contact): ContestantId => (a === id ? b : a);

/** They say what someone looks like, without knowing who it is. The game keeps who it was. */
function describe(draft: DraftState, me: Npc, seen: Seen): Testimony {
  draft.heard = [...draft.heard, { ...seen, from: me.id }];
  return { kind: 'person', ...appearanceOf(personIn(draft, seen.who)), position: seen.position, time: seen.time };
}

/** Whether they have seen anyone who fits the description that the player was given. */
export function askMissing(draft: DraftState, me: Npc): Told {
  const verdict = weighAnswering(me, playerIn(draft), 'seen', draft.time);
  if (!verdict.isYes) return keepQuiet(draft, me, 'ask-seen', verdict.reasons);
  const { told, ruledOut } = required(goalToAskAbout(draft, me.id), `There is nobody to ask contestant ${me.id} about`);
  const fits = (id: ContestantId): boolean => {
    const { sex, apparentAge } = appearanceOf(personIn(draft, id));
    return id !== draft.playerId && !ruledOut.includes(id) && sex === told.sex && apparentAge === told.apparentAge;
  };
  const companion = companionsInSight(draft, me.id).find(({ id }) => fits(id));
  const seen = companion
    ? { who: companion.id, position: companion.position, time: draft.time }
    : lastContact(draft, me, (contact) => fits(otherThan(me.id, contact)));
  const news: Testimony = seen ? describe(draft, me, seen) : { kind: 'nothing' };
  learn(draft, news);
  return { type: 'told-seen', seen: news };
}
