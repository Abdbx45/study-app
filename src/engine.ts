import { db, dayDiff, getProfile, saveProfile, todayKey, type CardState, type Profile } from './db';
import { BADGES, levelInfo, newAdaptive, rollChest, targetDifficulty, updateAdaptive, xpFor, type ChestReward } from './game';
import { newCard, review } from './srs';
import type { Grade, Item, ItemType } from './types';

export type Mode = 'mix' | 'flashcards' | 'quiz' | 'ouvertes';

export const MODE_TYPES: Record<Mode, ItemType[]> = {
  mix: ['flashcard', 'qcm', 'qrm', 'vrai_faux', 'texte_a_trous', 'ouverte'],
  flashcards: ['flashcard'],
  quiz: ['qcm', 'qrm', 'vrai_faux', 'texte_a_trous'],
  ouvertes: ['ouverte']
};

export interface SessionFilter {
  subject: string;
  chapters: string[]; // [] = tous les chapitres
  mode: Mode;
  /** Seulement les questions marquées prioritaires (déjà tombées / fréquentes aux examens). */
  exam?: boolean;
}

/** Une question fait-elle partie de la sélection (chapitres, mode, priorité examen) ? */
export function inSelection(i: Item, f: SessionFilter) {
  return (f.chapters.length === 0 || f.chapters.includes(i.chapter)) && MODE_TYPES[f.mode].includes(i.type) && (!f.exam || (i.priority ?? 0) > 0);
}

export async function loadCards(subject: string): Promise<Map<string, CardState>> {
  const rows = await db.cards.where('subject').equals(subject).toArray();
  return new Map(rows.map((r) => [r.id, r]));
}

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/**
 * Choisit la prochaine question :
 * 1. une carte à revoir (échéance passée), de difficulté proche du niveau visé ;
 * 2. sinon une nouvelle carte, la plus proche possible de la difficulté visée ;
 * 3. sinon la carte dont l'échéance est la plus proche (révision en avance).
 */
export function pickNext(pool: Item[], cards: Map<string, CardState>, exclude: Set<string>, target: number, avoidType?: string, now = Date.now()): Item | null {
  const avail = pool.filter((i) => !exclude.has(i.id));
  if (avail.length === 0) return null;

  const due = avail.filter((i) => {
    const c = cards.get(i.id);
    return c && c.due <= now;
  });
  if (due.length) {
    const near = due.filter((i) => Math.abs(i.difficulty - target) <= 1);
    const list = (near.length ? near : due).sort((a, b) => cards.get(a.id)!.due - cards.get(b.id)!.due);
    return list[0];
  }

  const fresh = avail.filter((i) => !cards.has(i.id));
  if (fresh.length) {
    const best = Math.min(...fresh.map((i) => Math.abs(i.difficulty - target)));
    // à distance égale, on préfère le plus facile
    const cands = fresh.filter((i) => Math.abs(i.difficulty - target) === best);
    const minD = Math.min(...cands.map((i) => i.difficulty));
    const easiest = cands.filter((i) => i.difficulty === minD);
    // varier les types : éviter d'enchaîner deux fois le même si possible
    const varied = easiest.filter((i) => i.type !== avoidType);
    return shuffle(varied.length ? varied : easiest)[0];
  }

  return avail.sort((a, b) => cards.get(a.id)!.due - cards.get(b.id)!.due)[0];
}

export function countDue(pool: Item[], cards: Map<string, CardState>, now = Date.now()) {
  let due = 0;
  let fresh = 0;
  for (const i of pool) {
    const c = cards.get(i.id);
    if (!c) fresh++;
    else if (c.due <= now) due++;
  }
  return { due, fresh };
}

export interface AnswerResult {
  xp: number;
  correct: boolean;
  chest: ChestReward | null;
  levelUp: number | null;
  adaptiveChange: -1 | 0 | 1;
  adaptiveLevel: number;
  newBadges: string[];
  goalReached: boolean;
}

/** Enregistre une réponse : SRS, journal, stats du jour, XP, série, badges, coffre. */
export async function recordAnswer(item: Item, grade: Grade, combo: number, partial?: number): Promise<AnswerResult> {
  const correct = grade >= 2;
  const now = Date.now();
  const date = todayKey();
  return db.transaction('rw', db.cards, db.days, db.log, db.kv, async () => {
    const p = await getProfile();
    const card = (await db.cards.get(item.id)) ?? newCard(item.id, item.subject);
    await db.cards.put(review(card, grade, now));

    let xp = xpFor(item.difficulty, correct, combo, partial ?? (grade === 2 ? 0.5 : 1));
    const chest = correct ? rollChest(combo, p.freezes) : null;
    if (chest?.kind === 'xp') xp += chest.amount;
    if (chest?.kind === 'freeze') p.freezes += 1;
    if (chest) p.chestsOpened += 1;

    const before = levelInfo(p.xp).level;
    p.xp += xp;
    p.answered += 1;
    if (correct) p.correct += 1;
    p.bestCombo = Math.max(p.bestCombo, combo);

    const ad = updateAdaptive(p.adaptive[item.subject] ?? newAdaptive(), correct);
    p.adaptive = { ...p.adaptive, [item.subject]: ad.state };

    const day = (await db.days.get(date)) ?? { date, xp: 0, answered: 0, correct: 0, synced: 0 as const };
    const wasBelow = day.xp < p.dailyGoal;
    day.xp += xp;
    day.answered += 1;
    if (correct) day.correct += 1;
    day.synced = 0;
    await db.days.put(day);

    let goalReached = false;
    if (wasBelow && day.xp >= p.dailyGoal && p.lastGoalDate !== date) {
      goalReached = true;
      const gap = p.lastGoalDate ? dayDiff(p.lastGoalDate, date) : null;
      p.streak = gap === 1 ? p.streak + 1 : 1;
      p.lastGoalDate = date;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      if (p.streak % 7 === 0 && p.freezes < 3) p.freezes += 1; // une protection offerte chaque semaine
    }

    await db.log.add({ itemId: item.id, subject: item.subject, ts: now, correct, grade, xp });

    const ctx = { combo: correct ? combo + 1 : 0, hour: new Date().getHours() };
    const newBadges = BADGES.filter((b) => !p.badges[b.id] && b.test(p, ctx)).map((b) => b.id);
    for (const id of newBadges) p.badges[id] = now;

    await saveProfile(p);
    const after = levelInfo(p.xp).level;
    return {
      xp,
      correct,
      chest,
      levelUp: after > before ? after : null,
      adaptiveChange: ad.change,
      adaptiveLevel: ad.state.level,
      newBadges,
      goalReached
    };
  });
}

export async function finishSession(total: number, correct: number): Promise<string[]> {
  if (total < 5 || correct !== total) return [];
  const p = await getProfile();
  p.perfectSessions += 1;
  const b = BADGES.find((x) => x.id === 'perfect')!;
  const got: string[] = [];
  if (!p.badges[b.id]) {
    p.badges[b.id] = Date.now();
    got.push(b.id);
  }
  await saveProfile(p);
  return got;
}

/**
 * Au lancement : si des jours ont été manqués, on utilise les protections de série
 * (une par jour manqué). S'il n'y en a pas assez, la série retombe à 0.
 */
export async function checkStreak(): Promise<{ usedFreezes: number; lost: boolean }> {
  const p: Profile = await getProfile();
  const today = todayKey();
  if (!p.lastGoalDate || p.streak === 0) return { usedFreezes: 0, lost: false };
  const gap = dayDiff(p.lastGoalDate, today);
  if (gap <= 1) return { usedFreezes: 0, lost: false };
  const missed = gap - 1;
  if (p.freezes >= missed) {
    p.freezes -= missed;
    const y = new Date();
    y.setDate(y.getDate() - 1);
    p.lastGoalDate = todayKey(y);
    await saveProfile(p);
    return { usedFreezes: missed, lost: false };
  }
  p.streak = 0;
  await saveProfile(p);
  return { usedFreezes: 0, lost: true };
}

export { targetDifficulty };
