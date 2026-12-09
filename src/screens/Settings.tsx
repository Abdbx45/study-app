import { db, saveProfile, type Profile } from '../db';
import { SUBJECTS } from '../content';

const GOALS = [30, 50, 100, 200];

export default function Settings({ profile, toast }: { profile: Profile; toast: (t: string) => void }) {
  const set = (patch: Partial<Profile>) => saveProfile({ ...profile, ...patch });

  const exportData = async () => {
    const data = {
      exportedAt: new Date().toISOString(),
      profile,
      cards: await db.cards.toArray(),
      days: await db.days.toArray(),
      log: await db.log.toArray()
    };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `revisions-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importData = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      await db.transaction('rw', db.cards, db.days, db.log, db.kv, async () => {
        await Promise.all([db.cards.clear(), db.days.clear(), db.log.clear()]);
        await db.cards.bulkPut(data.cards ?? []);
        await db.days.bulkPut((data.days ?? []).map((d: { synced?: number }) => ({ ...d, synced: 0 })));
        await db.log.bulkPut(data.log ?? []);
        await saveProfile(data.profile);
      });
      toast('Sauvegarde restaurée');
    } catch {
      toast('Fichier de sauvegarde invalide');
    }
  };

  const reset = async () => {
    if (!confirm('Effacer toute ta progression sur cet appareil ? Cette action est définitive.')) return;
    await db.delete();
    location.reload();
  };

  return (
    <div>
      <h1>Réglages</h1>

      <h2>Objectif quotidien</h2>
      <div className="chips">
        {GOALS.map((g) => (
          <button key={g} className={`chip ${profile.dailyGoal === g ? 'on' : ''}`} onClick={() => set({ dailyGoal: g })}>
            {g} XP
          </button>
        ))}
      </div>
      <p className="muted small">Atteindre l'objectif chaque jour fait grandir ta série 🔥. Chaque semaine de série te rapporte une protection 🧊 (3 max).</p>

      <h2>Flashcards</h2>
      <div className="chips">
        <button className={`chip ${profile.flashReverse ? 'on' : ''}`} onClick={() => set({ flashReverse: true })}>
          Définition → mot
        </button>
        <button className={`chip ${!profile.flashReverse ? 'on' : ''}`} onClick={() => set({ flashReverse: false })}>
          Mot → définition
        </button>
      </div>
      <p className="muted small">S'applique aux cartes de vocabulaire ; les cartes-questions restent dans le même sens.</p>

      <h2>Thème</h2>
      <div className="chips">
        <button className={`chip ${profile.theme === 'dark' ? 'on' : ''}`} onClick={() => set({ theme: 'dark' })}>
          🌙 Sombre
        </button>
        <button className={`chip ${profile.theme === 'light' ? 'on' : ''}`} onClick={() => set({ theme: 'light' })}>
          ☀️ Clair
        </button>
      </div>

      <h2>Sauvegarde</h2>
      <div className="card stack">
        <p className="muted small" style={{ margin: 0 }}>
          Ta progression est stockée uniquement sur cet appareil. Exporte-la pour la transférer sur un autre téléphone.
        </p>
        <button className="btn block" onClick={exportData}>
          Exporter ma progression
        </button>
        <label className="btn block" style={{ display: 'grid', placeItems: 'center' }}>
          Importer une sauvegarde
          <input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} />
        </label>
        <button className="btn bad block" onClick={reset}>
          Tout effacer
        </button>
      </div>

      <h2>Contenu</h2>
      <div className="card small">
        {SUBJECTS.map((s) => (
          <div key={s.id} className="row between">
            <span>{s.title}</span>
            <span className="muted">{s.items.length} items</span>
          </div>
        ))}
        <p className="muted" style={{ marginBottom: 0 }}>
          Toutes les questions viennent de tes documents de cours ; chaque explication cite sa page.
        </p>
      </div>
    </div>
  );
}
