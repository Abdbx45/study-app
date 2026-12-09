import type { CardState } from './db';
import type { Grade } from './types';

const DAY = 86_400_000;

export function newCard(id: string, subject: string): CardState {
  return { id, subject, due: 0, ease: 2.5, interval: 0, reps: 0, lapses: 0, last: 0 };
}

/**
 * Algorithme SM-2 (SuperMemo 2) adapté à 4 notes.
 * Grade 1 = raté, 2 = difficile, 3 = bien, 4 = facile.
 */
export function review(card: CardState, grade: Grade, now = Date.now()): CardState {
  const q = { 1: 1, 2: 3, 3: 4, 4: 5 }[grade]; // note SM-2 sur 5
  const c = { ...card, last: now };
  if (q < 3) {
    c.reps = 0;
    c.lapses += 1;
    c.interval = 0;
    c.due = now + 10 * 60 * 1000; // revoir dans 10 min
  } else {
    c.reps += 1;
    if (c.reps === 1) c.interval = grade === 4 ? 3 : 1;
    else if (c.reps === 2) c.interval = grade === 4 ? 8 : 6;
    else c.interval = Math.round(c.interval * c.ease * (grade === 2 ? 0.6 : grade === 4 ? 1.3 : 1));
    c.interval = Math.max(1, Math.min(c.interval, 365));
    c.due = now + c.interval * DAY;
  }
  c.ease = Math.max(1.3, c.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  return c;
}

/** Intervalle prévu pour chaque note (affiché sous les boutons des flashcards). */
export function previewIntervals(card: CardState): Record<Grade, string> {
  const out = {} as Record<Grade, string>;
  for (const g of [1, 2, 3, 4] as Grade[]) {
    const r = review(card, g, 0);
    out[g] = r.interval === 0 ? '10 min' : r.interval === 1 ? '1 j' : r.interval < 30 ? `${r.interval} j` : `${Math.round(r.interval / 30)} mois`;
  }
  return out;
}
