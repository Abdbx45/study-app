import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { SUBJECTS } from '../content';
import { db, todayKey, type Profile } from '../db';
import { countDue, loadCards, MODE_TYPES, type Mode, type SessionFilter } from '../engine';
import { levelInfo, levelTitle, newAdaptive } from '../game';

const MODES: { id: Mode; label: string }[] = [
  { id: 'mix', label: '🎲 Tout mélangé' },
  { id: 'flashcards', label: '🃏 Flashcards' },
  { id: 'quiz', label: '✅ Quiz' },
  { id: 'ouvertes', label: '✍️ Questions ouvertes' }
];

export default function Home({ profile, onStart }: { profile: Profile; onStart: (f: SessionFilter) => void }) {
  const [subjectId, setSubjectId] = useState(SUBJECTS[0].id);
  const [chapter, setChapter] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('mix');
  const subject = SUBJECTS.find((s) => s.id === subjectId) ?? SUBJECTS[0];

  const today = useLiveQuery(() => db.days.get(todayKey()), []);
  const cards = useLiveQuery(() => loadCards(subject.id), [subject.id]);

  const chapters = useMemo(() => {
    const ids = [...new Set(subject.items.map((i) => i.chapter))];
    return ids.map((id) => ({ id, title: subject.chapters.find((c) => c.id === id)?.title ?? id }));
  }, [subject]);

  const pool = useMemo(
    () => subject.items.filter((i) => (!chapter || i.chapter === chapter) && MODE_TYPES[mode].includes(i.type)),
    [subject, chapter, mode]
  );
  const counts = cards ? countDue(pool, cards) : { due: 0, fresh: 0 };

  const lvl = levelInfo(profile.xp);
  const todayXp = today?.xp ?? 0;
  const goalPct = Math.min(100, Math.round((todayXp / profile.dailyGoal) * 100));
  const adaptive = profile.adaptive[subject.id] ?? newAdaptive();

  return (
    <div>
      <div className="row between">
        <h1>Révisions</h1>
        <div className="row" style={{ gap: 6 }}>
          <span className="pill" title="Série de jours">🔥 {profile.streak}</span>
          <span className="pill" title="Protections de série">🧊 {profile.freezes}</span>
        </div>
      </div>

      <div className="card">
        <div className="row">
          <div className="ring" style={{ ['--p' as string]: goalPct }}>
            <div>{goalPct}%</div>
          </div>
          <div className="grow">
            <div className="row between">
              <b>
                Niv. {lvl.level} · {levelTitle(lvl.level)}
              </b>
              <span className="muted small">{profile.xp} XP</span>
            </div>
            <div className="bar" style={{ margin: '8px 0' }}>
              <span style={{ width: `${lvl.progress * 100}%` }} />
            </div>
            <div className="muted small">
              Objectif du jour : {todayXp}/{profile.dailyGoal} XP
              {todayXp >= profile.dailyGoal ? ' ✓' : ''}
            </div>
          </div>
        </div>
      </div>

      <h2>Matière</h2>
      {SUBJECTS.length > 1 && (
        <select
          className="input"
          value={subjectId}
          onChange={(e) => {
            setSubjectId(e.target.value);
            setChapter(null);
          }}
          style={{ marginBottom: 10 }}
        >
          {SUBJECTS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      )}
      {SUBJECTS.length === 1 && <div className="card" style={{ padding: 12, marginBottom: 10 }}><b>{subject.title}</b> <span className="muted small">· {subject.items.length} items</span></div>}

      {chapters.length > 1 && (
        <div className="chips" style={{ marginBottom: 6 }}>
          <button className={`chip ${!chapter ? 'on' : ''}`} onClick={() => setChapter(null)}>
            Tous les chapitres
          </button>
          {chapters.map((c) => (
            <button key={c.id} className={`chip ${chapter === c.id ? 'on' : ''}`} onClick={() => setChapter(c.id)}>
              {c.title}
            </button>
          ))}
        </div>
      )}
      {chapters.length === 1 && <p className="muted small" style={{ margin: '0 0 6px' }}>{chapters[0].title}</p>}

      <h2>Mode</h2>
      <div className="chips">
        {MODES.map((m) => (
          <button key={m.id} className={`chip ${mode === m.id ? 'on' : ''}`} onClick={() => setMode(m.id)}>
            {m.label}
          </button>
        ))}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="stat-grid">
          <div className="stat">
            <b>{counts.due}</b>
            <span>à revoir</span>
          </div>
          <div className="stat">
            <b>{counts.fresh}</b>
            <span>nouvelles</span>
          </div>
          <div className="stat">
            <b>{adaptive.level}/5</b>
            <span>difficulté</span>
          </div>
        </div>
        <button
          className="btn primary block"
          style={{ marginTop: 14 }}
          disabled={pool.length === 0}
          onClick={() => onStart({ subject: subject.id, chapter, mode })}
        >
          {pool.length === 0 ? 'Aucune question pour ce filtre' : counts.due > 0 ? `Réviser (${counts.due} à revoir)` : 'Commencer une session'}
        </button>
      </div>
    </div>
  );
}
