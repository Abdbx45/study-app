import { db, DEFAULT_PROFILE, getProfile, saveProfile, type CardState, type DayStat, type Profile } from './db';

/** Progression complète envoyée au serveur (le journal détaillé reste local). */
export interface ProgressSnapshot {
  v: 1;
  savedAt: number;
  profile: Profile;
  cards: CardState[];
  days: Omit<DayStat, 'synced'>[];
}

const ACCOUNT_KEYS = ['displayName', 'groupCode', 'playerId', 'theme', 'flashReverse'] as const;

export async function snapshot(): Promise<ProgressSnapshot> {
  const [profile, cards, days] = await Promise.all([getProfile(), db.cards.toArray(), db.days.toArray()]);
  return {
    v: 1,
    savedAt: Date.now(),
    profile,
    cards,
    days: days.map(({ synced: _s, ...d }) => d)
  };
}

function laterDate(a: string | null, b: string | null) {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

/**
 * Fusionne la progression du serveur avec celle de l'appareil, sans rien perdre :
 * - cartes : on garde la révision la plus récente de chaque carte ;
 * - jours : on garde la valeur la plus haute de chaque jour ;
 * - profil : on part de celui qui a le plus d'XP, badges réunis, records au maximum.
 */
export async function mergeRemote(remote: ProgressSnapshot | null | undefined) {
  if (!remote || remote.v !== 1) return;
  await db.transaction('rw', db.cards, db.days, db.kv, async () => {
    const local = await getProfile();

    const localCards = new Map((await db.cards.toArray()).map((c) => [c.id, c]));
    const cards = (remote.cards ?? []).filter((c) => {
      const l = localCards.get(c.id);
      return !l || (c.last ?? 0) > (l.last ?? 0);
    });
    await db.cards.bulkPut(cards);

    const localDays = new Map((await db.days.toArray()).map((d) => [d.date, d]));
    const days: DayStat[] = [];
    for (const d of remote.days ?? []) {
      const l = localDays.get(d.date);
      if (!l || d.xp > l.xp) days.push({ ...d, synced: 0 });
    }
    await db.days.bulkPut(days);

    const r: Profile = { ...DEFAULT_PROFILE, ...remote.profile };
    const base = r.xp >= local.xp ? r : local;
    const merged: Profile = {
      ...base,
      bestCombo: Math.max(r.bestCombo, local.bestCombo),
      bestStreak: Math.max(r.bestStreak, local.bestStreak),
      chestsOpened: Math.max(r.chestsOpened, local.chestsOpened),
      perfectSessions: Math.max(r.perfectSessions, local.perfectSessions),
      lastGoalDate: laterDate(r.lastGoalDate, local.lastGoalDate),
      badges: { ...r.badges, ...local.badges },
      adaptive: { ...r.adaptive, ...base.adaptive }
    };
    for (const k of ACCOUNT_KEYS) (merged as unknown as Record<string, unknown>)[k] = local[k];
    await saveProfile(merged);
  });
}
