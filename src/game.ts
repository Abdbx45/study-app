import type { AdaptiveState, Profile } from './db';

// ---------- Difficulté adaptative ----------

export const MAX_LEVEL = 5;

export function newAdaptive(): AdaptiveState {
  return { level: 1, run: 0, misses: 0, recent: [] };
}

/** 3 bonnes réponses d'affilée : niveau +1. 2 erreurs d'affilée : niveau -1. */
export function updateAdaptive(s: AdaptiveState, correct: boolean): { state: AdaptiveState; change: -1 | 0 | 1 } {
  const st: AdaptiveState = { ...s, recent: [...s.recent, correct].slice(-20) };
  let change: -1 | 0 | 1 = 0;
  if (correct) {
    st.run += 1;
    st.misses = 0;
    if (st.run >= 3 && st.level < MAX_LEVEL) {
      st.level += 1;
      st.run = 0;
      change = 1;
    }
  } else {
    st.misses += 1;
    st.run = 0;
    if (st.misses >= 2 && st.level > 1) {
      st.level -= 1;
      st.misses = 0;
      change = -1;
    }
  }
  return { state: st, change };
}

export function successRate(s: AdaptiveState, n = 10): number | null {
  const r = s.recent.slice(-n);
  if (r.length < 5) return null;
  return r.filter(Boolean).length / r.length;
}

/**
 * Difficulté visée pour la prochaine question. On vise ~80 % de réussite :
 * si on réussit moins de 70 % des 10 dernières, on donne un cran plus facile ;
 * au-dessus de 90 %, un cran plus dur.
 */
export function targetDifficulty(s: AdaptiveState): number {
  const rate = successRate(s);
  let t = s.level;
  if (rate !== null && rate < 0.7) t -= 1;
  else if (rate !== null && rate > 0.9) t += 1;
  return Math.max(1, Math.min(MAX_LEVEL, t));
}

// ---------- XP, combos, niveaux ----------

export function comboMultiplier(combo: number): number {
  if (combo >= 10) return 3;
  if (combo >= 6) return 2;
  if (combo >= 3) return 1.5;
  return 1;
}

export function xpFor(difficulty: number, correct: boolean, combo: number, partial = 1): number {
  if (!correct) return 1; // on récompense quand même l'effort
  return Math.round((5 + 5 * difficulty) * comboMultiplier(combo) * partial);
}

/** XP total nécessaire pour atteindre le niveau L (niveau 1 = 0 XP, 2 = 100, 3 = 300, 4 = 600…). */
export function xpForLevel(L: number) {
  return 50 * L * (L - 1);
}

export function levelInfo(xp: number) {
  let L = 1;
  while (xp >= xpForLevel(L + 1)) L++;
  const base = xpForLevel(L);
  const next = xpForLevel(L + 1);
  return { level: L, into: xp - base, span: next - base, progress: (xp - base) / (next - base) };
}

export const LEVEL_TITLES = ['Graine', 'Pousse', 'Plantule', 'Tige', 'Bourgeon', 'Fleur', 'Fruit', 'Arbre', 'Forêt', 'Biosphère'];
export function levelTitle(L: number) {
  return LEVEL_TITLES[Math.min(L - 1, LEVEL_TITLES.length - 1)];
}

// ---------- Coffres ----------

export type ChestReward = { kind: 'xp'; amount: number; rarity: 'commun' | 'rare' | 'épique' } | { kind: 'freeze' };

/** Chance d'ouvrir un coffre après une bonne réponse (augmente avec le combo). */
export function rollChest(combo: number, freezes: number, rnd = Math.random): ChestReward | null {
  const chance = Math.min(0.25, 0.06 + 0.015 * combo);
  if (rnd() > chance) return null;
  const r = rnd();
  if (r < 0.15 && freezes < 3) return { kind: 'freeze' };
  if (r < 0.25) return { kind: 'xp', amount: 150, rarity: 'épique' };
  if (r < 0.5) return { kind: 'xp', amount: 60, rarity: 'rare' };
  return { kind: 'xp', amount: 20 + Math.floor(rnd() * 20), rarity: 'commun' };
}

// ---------- Badges ----------

export interface BadgeDef {
  id: string;
  icon: string;
  name: string;
  desc: string;
  test: (p: Profile, ctx: { combo: number; hour: number }) => boolean;
}

export const BADGES: BadgeDef[] = [
  { id: 'first', icon: '🌱', name: 'Premier pas', desc: 'Répondre à une première question', test: (p) => p.answered >= 1 },
  { id: 'q100', icon: '📚', name: 'Centurion', desc: '100 réponses', test: (p) => p.answered >= 100 },
  { id: 'q500', icon: '🏛️', name: 'Encyclopédie', desc: '500 réponses', test: (p) => p.answered >= 500 },
  { id: 'combo5', icon: '🔥', name: 'En feu', desc: 'Combo de 5', test: (_p, c) => c.combo >= 5 },
  { id: 'combo15', icon: '⚡', name: 'Inarrêtable', desc: 'Combo de 15', test: (_p, c) => c.combo >= 15 },
  { id: 'streak3', icon: '📅', name: 'Régulier', desc: 'Série de 3 jours', test: (p) => p.streak >= 3 },
  { id: 'streak7', icon: '🗓️', name: 'Une semaine', desc: 'Série de 7 jours', test: (p) => p.streak >= 7 },
  { id: 'streak30', icon: '🏆', name: 'Un mois', desc: 'Série de 30 jours', test: (p) => p.streak >= 30 },
  { id: 'xp1000', icon: '💎', name: 'Mille', desc: '1 000 XP au total', test: (p) => p.xp >= 1000 },
  { id: 'chest', icon: '🎁', name: 'Chanceux', desc: 'Ouvrir un coffre', test: (p) => p.chestsOpened >= 1 },
  { id: 'perfect', icon: '✨', name: 'Sans faute', desc: 'Finir une session à 100 %', test: (p) => p.perfectSessions >= 1 },
  { id: 'night', icon: '🦉', name: 'Oiseau de nuit', desc: 'Réviser après 23 h', test: (_p, c) => c.hour >= 23 || c.hour < 4 },
  { id: 'lvl5', icon: '🌸', name: 'Floraison', desc: 'Atteindre le niveau 6', test: (p) => levelInfo(p.xp).level >= 6 }
];
