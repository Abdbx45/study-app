import { useLiveQuery } from 'dexie-react-hooks';
import { SUBJECTS } from '../content';
import { db, todayKey, type Profile } from '../db';
import { BADGES, levelInfo, levelTitle } from '../game';

const WEEKS = 18;

export default function Stats({ profile }: { profile: Profile }) {
  const days = useLiveQuery(() => db.days.toArray(), []) ?? [];
  const cards = useLiveQuery(() => db.cards.toArray(), []) ?? [];
  const byDate = new Map(days.map((d) => [d.date, d]));

  // grille : colonnes = semaines (lundi en haut), la dernière colonne contient aujourd'hui
  const today = new Date();
  const dow = (today.getDay() + 6) % 7; // 0 = lundi
  const start = new Date(today);
  start.setDate(today.getDate() - dow - (WEEKS - 1) * 7);
  const cells: { key: string; xp: number; future: boolean }[] = [];
  for (let i = 0; i < WEEKS * 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const k = todayKey(d);
    cells.push({ key: k, xp: byDate.get(k)?.xp ?? 0, future: d > today });
  }
  const goal = profile.dailyGoal;
  const lvlOf = (xp: number) => (xp === 0 ? 0 : xp < goal * 0.5 ? 1 : xp < goal ? 2 : xp < goal * 2 ? 3 : 4);

  const lvl = levelInfo(profile.xp);
  const rate = profile.answered ? Math.round((profile.correct / profile.answered) * 100) : 0;
  const activeDays = days.filter((d) => d.answered > 0).length;
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  return (
    <div>
      <h1>Statistiques</h1>
      <div className="stat-grid">
        <div className="stat">
          <b>{lvl.level}</b>
          <span>{levelTitle(lvl.level)}</span>
        </div>
        <div className="stat">
          <b>{profile.xp}</b>
          <span>XP total</span>
        </div>
        <div className="stat">
          <b>{rate}%</b>
          <span>réussite</span>
        </div>
        <div className="stat">
          <b>🔥 {profile.streak}</b>
          <span>série (record {profile.bestStreak})</span>
        </div>
        <div className="stat">
          <b>{profile.answered}</b>
          <span>réponses</span>
        </div>
        <div className="stat">
          <b>×{profile.bestCombo}</b>
          <span>meilleur combo</span>
        </div>
      </div>

      <h2>Activité</h2>
      <div className="card">
        <div className="heat">
          {cells.map((c) => (
            <i key={c.key} className={c.future ? 'future' : `l${lvlOf(c.xp)}`} title={`${c.key} : ${c.xp} XP`} />
          ))}
        </div>
        <div className="muted small" style={{ marginTop: 8 }}>
          {activeDays} jour{activeDays > 1 ? 's' : ''} de révision
        </div>
      </div>

      <h2>Maîtrise par chapitre</h2>
      {SUBJECTS.map((s) => {
        const chapters = [...new Set(s.items.map((i) => i.chapter))];
        return (
          <div className="card" key={s.id}>
            <b>{s.title}</b>
            {chapters.map((ch) => {
              const items = s.items.filter((i) => i.chapter === ch);
              const seen = items.filter((i) => cardMap.has(i.id)).length;
              const mastered = items.filter((i) => (cardMap.get(i.id)?.interval ?? 0) >= 7).length;
              const title = s.chapters.find((c) => c.id === ch)?.title ?? ch;
              return (
                <div key={ch} style={{ marginTop: 12 }}>
                  <div className="row between small">
                    <span>{title}</span>
                    <span className="muted">
                      {mastered}/{items.length} maîtrisés · {seen} vus
                    </span>
                  </div>
                  <div className="bar" style={{ marginTop: 6, position: 'relative' }}>
                    <span style={{ width: `${(seen / items.length) * 100}%`, opacity: 0.35, position: 'absolute' }} />
                    <span style={{ width: `${(mastered / items.length) * 100}%`, position: 'absolute' }} />
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}

      <h2>
        Badges <span className="muted small">{Object.keys(profile.badges).length}/{BADGES.length}</span>
      </h2>
      <div className="badges">
        {BADGES.map((b) => (
          <div key={b.id} className={`badge ${profile.badges[b.id] ? '' : 'locked'}`} title={b.desc}>
            <div className="i">{b.icon}</div>
            <div className="n">{b.name}</div>
            <div className="muted" style={{ fontSize: '0.68rem' }}>
              {b.desc}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
