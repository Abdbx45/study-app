import type { SupabaseClient } from '@supabase/supabase-js';
import { db, getProfile, saveProfile } from './db';
import { mergeRemote, snapshot, type ProgressSnapshot } from './progress';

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
      createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } })
    );
  }
  return clientPromise;
}

/** Connexion anonyme de l'appareil (aucun e-mail). Le compte joueur est relié par pseudo + PIN. */
async function ensureSession(sb: SupabaseClient) {
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session.user.id;
  const { data: d, error } = await sb.auth.signInAnonymously();
  if (error || !d.user) throw error ?? new Error('Connexion anonyme impossible');
  return d.user.id;
}

const MESSAGES: Record<string, string> = {
  pseudo_pris: 'Ce pseudo est déjà pris dans ce groupe. Si c’est toi, choisis « J’ai déjà un compte ».',
  inconnu: 'Aucun joueur avec ce pseudo dans ce groupe. Vérifie l’orthographe ou crée un compte.',
  bloque: 'Trop de PIN faux : ce compte est bloqué 10 minutes.',
  pin_invalide: 'Le PIN doit faire exactement 4 chiffres.',
  pseudo_invalide: 'Le pseudo doit faire entre 2 et 24 caractères.',
  code_invalide: 'Le code du groupe doit faire entre 3 et 32 caractères.',
  pas_de_compte: 'Cet appareil n’est plus relié à ton compte : reconnecte-toi.',
  non_connecte: 'Connexion au serveur impossible, réessaie.'
};

function explain(res: { error?: string; remaining?: number }) {
  if (res.error === 'pin_faux') {
    const n = res.remaining ?? 0;
    return `PIN incorrect. Encore ${n} essai${n > 1 ? 's' : ''} avant blocage de 10 minutes.`;
  }
  return MESSAGES[res.error ?? ''] ?? `Erreur : ${res.error}`;
}

interface RpcResult {
  ok?: boolean;
  error?: string;
  remaining?: number;
  player_id?: string;
  pseudo?: string;
  progress?: ProgressSnapshot | null;
}

/** Crée un compte (mode 'register') ou reconnecte un compte existant (mode 'login'). */
export async function connectAccount(mode: 'register' | 'login', code: string, pseudo: string, pin: string) {
  const sb = await client();
  await ensureSession(sb);
  const { data, error } = await sb.rpc(mode === 'register' ? 'register_player' : 'login_player', {
    p_code: code.trim().toUpperCase(),
    p_pseudo: pseudo.trim(),
    p_pin: pin
  });
  if (error) throw error;
  const res = data as RpcResult;
  if (!res?.ok) throw new Error(explain(res ?? {}));

  // on récupère la progression du compte, puis on renvoie tout l'historique local
  await mergeRemote(res.progress);
  await db.days.toCollection().modify({ synced: 0 });
  const p = await getProfile();
  await saveProfile({ ...p, playerId: res.player_id!, displayName: res.pseudo!, groupCode: code.trim().toUpperCase() });
  await syncProgress(true);
  return res.progress ? 'restored' : 'new';
}

export async function disconnectAccount() {
  const p = await getProfile();
  await saveProfile({ ...p, playerId: '', groupCode: '' });
  if (leaderboardEnabled) (await client()).auth.signOut().catch(() => {});
}

let syncing = false;

/**
 * Sauvegarde en ligne : on relit la progression du serveur (autre appareil), on fusionne,
 * puis on envoie le tout avec les scores des jours pas encore synchronisés.
 */
export async function syncProgress(force = false): Promise<boolean> {
  if (!leaderboardEnabled || syncing || !navigator.onLine) return false;
  const p = await getProfile();
  if (!p.playerId) return false;
  const pending = await db.days.where('synced').equals(0).toArray();
  if (!force && pending.length === 0) return false;
  syncing = true;
  try {
    const sb = await client();
    await ensureSession(sb);
    const remote = await sb.rpc('load_progress');
    if (!remote.error && remote.data) await mergeRemote(remote.data as ProgressSnapshot);

    const snap = await snapshot();
    const days = await db.days.where('synced').equals(0).toArray();
    const scores = days.map((d) => ({ day: d.date, xp: d.xp, answered: d.answered, correct: d.correct }));
    const { data, error } = await sb.rpc('save_progress', { p_progress: snap, p_scores: scores });
    if (error) throw error;
    const res = data as RpcResult;
    if (res?.error === 'pas_de_compte') {
      // la session anonyme a été perdue : il faut se reconnecter avec pseudo + PIN
      await saveProfile({ ...(await getProfile()), playerId: '' });
      return false;
    }
    if (!res?.ok) throw new Error(explain(res ?? {}));
    // ne marquer synchronisé que si le jour n'a pas bougé entre-temps
    await db.transaction('rw', db.days, async () => {
      for (const d of days) {
        const cur = await db.days.get(d.date);
        if (cur && cur.xp === d.xp) await db.days.update(d.date, { synced: 1 });
      }
    });
    return true;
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
  if (!p.groupCode || !p.playerId) return [];
  const sb = await client();
  await ensureSession(sb);
  const { data, error } = await sb.rpc('group_leaderboard', { p_code: p.groupCode });
  if (error) throw error;
  return (data ?? []) as LeaderRow[];
}

/** Synchronise au démarrage, à la reconnexion, quand l'app passe en arrière-plan et en fin de session. */
export function requestSync() {
  syncProgress().catch((e) => console.warn('[classement] synchro reportée', e));
}

export function startAutoSync() {
  if (!leaderboardEnabled) return;
  window.addEventListener('online', requestSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') requestSync();
  });
  requestSync();
}
