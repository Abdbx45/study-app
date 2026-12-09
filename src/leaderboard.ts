import type { SupabaseClient } from '@supabase/supabase-js';
import { db, getProfile } from './db';

// On retire espaces, retours à la ligne et caractères invisibles (BOM…) qu'un copier-coller peut ajouter :
// ils feraient échouer fetch() (« non ISO-8859-1 code point »).
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/[^\x21-\x7e]/g, '') : '');
const URL = clean(import.meta.env.VITE_SUPABASE_URL);
const KEY = clean(import.meta.env.VITE_SUPABASE_ANON_KEY);

/** Le classement n'est actif que si les deux variables d'environnement sont définies. */
export const leaderboardEnabled = Boolean(URL && KEY);

let clientPromise: Promise<SupabaseClient> | null = null;

/** Import dynamique : supabase-js n'est chargé que si le classement est configuré. */
async function client(): Promise<SupabaseClient> {
  if (!leaderboardEnabled) throw new Error('Classement non configuré');
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(URL!, KEY!, { auth: { persistSession: true, autoRefreshToken: true } })
    );
  }
  return clientPromise;
}

/** Connexion anonyme (aucun compte, aucun e-mail). */
async function ensureSession(sb: SupabaseClient) {
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session.user.id;
  const { data: d, error } = await sb.auth.signInAnonymously();
  if (error || !d.user) throw error ?? new Error('Connexion anonyme impossible');
  return d.user.id;
}

/** Rejoint (ou crée) un groupe par son code et met à jour le pseudo. */
export async function joinGroup(code: string, displayName: string) {
  const sb = await client();
  await ensureSession(sb);
  const { error } = await sb.rpc('join_group', { p_code: code.trim().toUpperCase(), p_display_name: displayName.trim() });
  if (error) throw error;
}

let syncing = false;

/** Envoie les jours non synchronisés (file d'attente hors ligne). */
export async function syncScores(): Promise<number> {
  if (!leaderboardEnabled || syncing || !navigator.onLine) return 0;
  const p = await getProfile();
  if (!p.groupCode) return 0;
  syncing = true;
  try {
    const sb = await client();
    const uid = await ensureSession(sb);
    const pending = await db.days.where('synced').equals(0).toArray();
    if (pending.length === 0) return 0;
    const rows = pending.map((d) => ({ user_id: uid, day: d.date, xp: d.xp, answered: d.answered, correct: d.correct }));
    const { error } = await sb.from('scores').upsert(rows, { onConflict: 'user_id,day' });
    if (error) throw error;
    // ne marquer synchronisé que si le jour n'a pas bougé entre-temps
    await db.transaction('rw', db.days, async () => {
      for (const d of pending) {
        const cur = await db.days.get(d.date);
        if (cur && cur.xp === d.xp) await db.days.update(d.date, { synced: 1 });
      }
    });
    return pending.length;
  } finally {
    syncing = false;
  }
}

export interface LeaderRow {
  user_id: string;
  display_name: string;
  xp_week: number;
  xp_total: number;
  is_me: boolean;
}

export async function fetchLeaderboard(): Promise<LeaderRow[]> {
  const p = await getProfile();
  if (!p.groupCode) return [];
  const sb = await client();
  await ensureSession(sb);
  const { data, error } = await sb.rpc('group_leaderboard', { p_code: p.groupCode });
  if (error) throw error;
  return (data ?? []) as LeaderRow[];
}

/** Synchronise à la reconnexion et au démarrage. */
export function startAutoSync() {
  if (!leaderboardEnabled) return;
  const run = () => syncScores().catch((e) => console.warn('[classement] synchro reportée', e));
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') run();
  });
  run();
}
