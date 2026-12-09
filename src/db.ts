import Dexie, { type Table } from 'dexie';

/** État de répétition espacée (SM-2) d'un item. */
export interface CardState {
  id: string;
  subject: string;
  due: number; // timestamp ms
  ease: number;
  interval: number; // jours
  reps: number;
  lapses: number;
  last: number;
}

/** Résumé d'une journée (heatmap, série, classement). */
export interface DayStat {
  date: string; // YYYY-MM-DD (heure locale)
  xp: number;
  answered: number;
  correct: number;
  synced: 0 | 1;
}

export interface LogEntry {
  id?: number;
  itemId: string;
  subject: string;
  ts: number;
  correct: boolean;
  grade: number;
  xp: number;
}

export interface AdaptiveState {
  level: number; // 1..5
  run: number; // bonnes réponses d'affilée
  misses: number; // erreurs d'affilée
  recent: boolean[]; // 20 dernières réponses
}

export interface Profile {
  xp: number;
  answered: number;
  correct: number;
  bestCombo: number;
  streak: number;
  bestStreak: number;
  lastGoalDate: string | null;
  freezes: number;
  dailyGoal: number;
  chestsOpened: number;
  perfectSessions: number;
  badges: Record<string, number>; // id -> date d'obtention
  adaptive: Record<string, AdaptiveState>; // par matière
  displayName: string;
  groupCode: string;
  playerId: string; // compte en ligne (vide = pas connecté)
  theme: 'dark' | 'light';
  /** Sens des flashcards « terme » : true = on montre la définition, il faut retrouver le mot. */
  flashReverse: boolean;
}

export const DEFAULT_PROFILE: Profile = {
  xp: 0,
  answered: 0,
  correct: 0,
  bestCombo: 0,
  streak: 0,
  bestStreak: 0,
  lastGoalDate: null,
  freezes: 1,
  dailyGoal: 50,
  chestsOpened: 0,
  perfectSessions: 0,
  badges: {},
  adaptive: {},
  displayName: '',
  groupCode: '',
  playerId: '',
  theme: 'dark',
  flashReverse: true
};

class StudyDB extends Dexie {
  cards!: Table<CardState, string>;
  days!: Table<DayStat, string>;
  log!: Table<LogEntry, number>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super('study-app');
    this.version(1).stores({
      cards: 'id, subject, due',
      days: 'date, synced',
      log: '++id, itemId, subject, ts',
      kv: 'key'
    });
  }
}

export const db = new StudyDB();

export async function getProfile(): Promise<Profile> {
  const row = await db.kv.get('profile');
  return { ...DEFAULT_PROFILE, ...((row?.value as Partial<Profile>) ?? {}) };
}

export async function saveProfile(p: Profile) {
  await db.kv.put({ key: 'profile', value: p });
}

export function todayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dayDiff(a: string, b: string): number {
  const pa = new Date(a + 'T12:00:00');
  const pb = new Date(b + 'T12:00:00');
  return Math.round((pb.getTime() - pa.getTime()) / 86_400_000);
}
