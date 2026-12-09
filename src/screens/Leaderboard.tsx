import { useEffect, useState } from 'react';
import { saveProfile, type Profile } from '../db';
import { fetchLeaderboard, joinGroup, leaderboardEnabled, syncScores, type LeaderRow } from '../leaderboard';

export default function Leaderboard({ profile }: { profile: Profile }) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState(profile.displayName);
  const [code, setCode] = useState(profile.groupCode);
  const [loading, setLoading] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  const refresh = async () => {
    if (!leaderboardEnabled || !profile.groupCode || !navigator.onLine) return;
    setLoading(true);
    setError('');
    try {
      await syncScores();
      setRows(await fetchLeaderboard());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.groupCode, online]);

  if (!leaderboardEnabled) {
    return (
      <div>
        <h1>Classement</h1>
        <div className="card stack">
          <p style={{ margin: 0 }}>Le classement entre amis n'est pas encore activé : l'app fonctionne entièrement hors ligne en attendant.</p>
          <p className="muted small" style={{ margin: 0 }}>
            Pour l'activer : crée un projet Supabase gratuit, exécute <code>supabase/schema.sql</code>, active la connexion anonyme, puis
            renseigne <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> dans un fichier <code>.env</code> et relance le build. Tout
            est détaillé dans le README.
          </p>
        </div>
      </div>
    );
  }

  const join = async () => {
    if (!name.trim() || code.trim().length < 3) return;
    setLoading(true);
    setError('');
    try {
      await joinGroup(code, name);
      await saveProfile({ ...profile, displayName: name.trim(), groupCode: code.trim().toUpperCase() });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1>Classement</h1>
      {!profile.groupCode ? (
        <div className="card stack">
          <p style={{ margin: 0 }}>Rejoins un groupe avec tes amis : choisissez le même code de groupe. Aucun compte ni e-mail n'est demandé.</p>
          <input className="input" placeholder="Ton pseudo" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} />
          <input
            className="input"
            placeholder="Code du groupe (ex. BIO-L1-TOURS)"
            maxLength={32}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button className="btn primary block" disabled={loading || !online || !name.trim() || code.trim().length < 3} onClick={join}>
            {online ? 'Rejoindre' : 'Hors ligne'}
          </button>
        </div>
      ) : (
        <>
          <div className="row between" style={{ marginBottom: 10 }}>
            <span className="muted small">
              Groupe <b>{profile.groupCode}</b> · 7 derniers jours
            </span>
            <button className="btn ghost" onClick={refresh} disabled={loading || !online}>
              {loading ? '…' : '↻'}
            </button>
          </div>
          {!online && <p className="muted small">Hors ligne : tes points seront envoyés dès le retour du réseau.</p>}
          <div className="card">
            {rows && rows.length > 0 ? (
              <table className="lb">
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.user_id} className={r.is_me ? 'me' : ''}>
                      <td style={{ width: 36 }}>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</td>
                      <td>{r.display_name}</td>
                      <td style={{ textAlign: 'right' }}>
                        {r.xp_week} XP
                        <div className="muted small">{r.xp_total} au total</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted" style={{ margin: 0 }}>{loading ? 'Chargement…' : 'Personne pour l’instant.'}</p>
            )}
          </div>
          <button className="btn ghost block" style={{ marginTop: 12 }} onClick={() => saveProfile({ ...profile, groupCode: '' })}>
            Changer de groupe
          </button>
        </>
      )}
      {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
    </div>
  );
}
