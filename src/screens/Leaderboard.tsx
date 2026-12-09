import { useEffect, useState } from 'react';
import type { Profile } from '../db';
import { connectAccount, disconnectAccount, fetchLeaderboard, leaderboardEnabled, syncProgress, type LeaderRow } from '../leaderboard';

type Mode = 'register' | 'login';

export default function Leaderboard({ profile, toast }: { profile: Profile; toast: (t: string) => void }) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<Mode>('register');
  const [name, setName] = useState(profile.displayName);
  const [code, setCode] = useState(profile.groupCode);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [loading, setLoading] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const connected = Boolean(profile.playerId);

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
    if (!leaderboardEnabled || !connected || !navigator.onLine) return;
    setLoading(true);
    setError('');
    try {
      await syncProgress(true);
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
  }, [profile.playerId, online]);

  if (!leaderboardEnabled) {
    return (
      <div>
        <h1>Classement</h1>
        <div className="card stack">
          <p style={{ margin: 0 }}>Le classement entre amis n'est pas encore activé : l'app fonctionne entièrement hors ligne en attendant.</p>
          <p className="muted small" style={{ margin: 0 }}>
            Pour l'activer, suis la section « Classement en ligne » du README.
          </p>
        </div>
      </div>
    );
  }

  const pinOk = /^\d{4}$/.test(pin) && (mode === 'login' || pin === pin2);
  const canSubmit = online && !loading && name.trim().length >= 2 && code.trim().length >= 3 && pinOk;

  const submit = async () => {
    if (!canSubmit) return;
    setLoading(true);
    setError('');
    try {
      const r = await connectAccount(mode, code, name, pin);
      toast(r === 'restored' ? '✅ Progression récupérée !' : '✅ Compte créé');
      setPin('');
      setPin2('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const pinInput = (value: string, set: (v: string) => void, placeholder: string) => (
    <input
      className="input"
      type="password"
      inputMode="numeric"
      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
      pattern="[0-9]*"
      maxLength={4}
      placeholder={placeholder}
      value={value}
      onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 4))}
      onKeyDown={(e) => e.key === 'Enter' && submit()}
      style={{ letterSpacing: '0.4em', textAlign: 'center', fontSize: '1.2rem' }}
    />
  );

  return (
    <div>
      <h1>Classement</h1>
      {!connected ? (
        <div className="card stack">
          <div className="chips">
            <button className={`chip ${mode === 'register' ? 'on' : ''}`} onClick={() => { setMode('register'); setError(''); }}>
              Nouveau joueur
            </button>
            <button className={`chip ${mode === 'login' ? 'on' : ''}`} onClick={() => { setMode('login'); setError(''); }}>
              J'ai déjà un compte
            </button>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            {mode === 'register'
              ? 'Choisis un pseudo (unique dans le groupe) et un PIN à 4 chiffres. Avec eux, tu retrouves ta progression sur n’importe quel appareil.'
              : 'Entre le même groupe, pseudo et PIN que lors de ton inscription pour retrouver ta progression.'}
          </p>
          <input
            className="input"
            placeholder="Code du groupe (ex. BIO-L1-TOURS)"
            maxLength={32}
            autoCapitalize="characters"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <input className="input" placeholder="Pseudo" maxLength={24} autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />
          {pinInput(pin, setPin, 'PIN (4 chiffres)')}
          {mode === 'register' && pinInput(pin2, setPin2, 'Confirme le PIN')}
          {mode === 'register' && pin.length === 4 && pin2.length === 4 && pin !== pin2 && (
            <p className="small" style={{ color: 'var(--bad)', margin: 0 }}>Les deux PIN ne correspondent pas.</p>
          )}
          <button className="btn primary block" disabled={!canSubmit} onClick={submit}>
            {!online ? 'Hors ligne' : loading ? '…' : mode === 'register' ? 'Créer mon compte' : 'Me reconnecter'}
          </button>
          {mode === 'register' && <p className="muted small" style={{ margin: 0 }}>Retiens bien ton PIN : il ne peut pas être récupéré.</p>}
        </div>
      ) : (
        <>
          <div className="row between" style={{ marginBottom: 10 }}>
            <span className="muted small">
              <b>{profile.displayName}</b> · groupe <b>{profile.groupCode}</b> · 7 derniers jours
            </span>
            <button className="btn ghost" onClick={refresh} disabled={loading || !online} aria-label="Actualiser">
              {loading ? '…' : '↻'}
            </button>
          </div>
          {!online && <p className="muted small">Hors ligne : ta progression sera sauvegardée dès le retour du réseau.</p>}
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
          <p className="muted small">Ta progression est sauvegardée en ligne automatiquement.</p>
          <button className="btn ghost block" onClick={() => disconnectAccount()}>
            Se déconnecter
          </button>
        </>
      )}
      {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
    </div>
  );
}
