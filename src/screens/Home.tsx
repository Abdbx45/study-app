import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { SUBJECTS } from '../content';
import { db, todayKey, type Profile } from '../db';
import { countDue, inSelection, loadCards, type Mode, type SessionFilter } from '../engine';
import { levelInfo, levelTitle, newAdaptive } from '../game';

const MODES: { id: Mode; label: string }[] = [
  { id: 'mix', label: '🎲 Tout mélangé' },
  { id: 'flashcards', label: '🃏 Flashcards' },
  { id: 'quiz', label: '✅ Quiz' },
  { id: 'ouvertes', label: '✍️ Questions ouvertes' }
];

const SEL_KEY = 'studingo-selection';

interface Selection {
  subject: string;
  chapters: Record<string, string[]>; // par cours : chapitres cochés ([] = tous)
  mode: Mode;
  exam?: boolean;
}

function loadSelection(): Selection {
  try {
    const s = JSON.parse(localStorage.getItem(SEL_KEY) ?? '') as Selection;
    if (SUBJECTS.some((x) => x.id === s.subject)) return { subject: s.subject, chapters: s.chapters ?? {}, mode: s.mode ?? 'mix', exam: !!s.exam };
  } catch {
    /* première visite */
  }
  return { subject: SUBJECTS[0].id, chapters: {}, mode: 'mix' };
}

export default function Home({ profile, onStart }: { profile: Profile; onStart: (f: SessionFilter) => void }) {
  const [sel, setSel] = useState<Selection>(loadSelection);
  useEffect(() => localStorage.setItem(SEL_KEY, JSON.stringify(sel)), [sel]);

  const subject = SUBJECTS.find((s) => s.id === sel.subject) ?? SUBJECTS[0];
  const picked = sel.chapters[subject.id] ?? [];
  const mode = sel.mode;
  const prioCount = useMemo(() => subject.items.filter((i) => (i.priority ?? 0) > 0).length, [subject]);
  const exam = !!sel.exam && prioCount > 0;

  const today = useLiveQuery(() => db.days.get(todayKey()), []);
  const cards = useLiveQuery(() => loadCards(subject.id), [subject.id]);

  /** Chapitres dans l'ordre du cours ; ceux sans questions apparaissent comme « bientôt ». */
  const chapters = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of subject.items) counts.set(i.chapter, (counts.get(i.chapter) ?? 0) + 1);
    const list = subject.chapters.map((c, k) => ({ id: c.id, title: c.title, num: c.number ?? k + 1, count: counts.get(c.id) ?? 0 }));
    for (const [id, count] of counts) if (!list.some((c) => c.id === id)) list.push({ id, title: id, num: list.length + 1, count });
    return list;
  }, [subject]);

  const pool = useMemo(() => subject.items.filter((i) => inSelection(i, { subject: subject.id, chapters: picked, mode, exam })), [subject, picked, mode, exam]);
  const counts = cards ? countDue(pool, cards) : { due: 0, fresh: 0 };

  const lvl = levelInfo(profile.xp);
  const todayXp = today?.xp ?? 0;
  const goalPct = Math.min(100, Math.round((todayXp / profile.dailyGoal) * 100));
  const adaptive = profile.adaptive[subject.id] ?? newAdaptive();

  const setPicked = (list: string[]) => setSel((s) => ({ ...s, chapters: { ...s.chapters, [subject.id]: list } }));
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);

  return (
    <div>
      <div className="row between">
        <h1>Studingo</h1>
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

      <h2>1. Cours</h2>
      <div className="courses">
        {SUBJECTS.map((s) => (
          <button key={s.id} className={`course ${s.id === subject.id ? 'on' : ''}`} onClick={() => setSel((x) => ({ ...x, subject: s.id }))}>
            <b>{s.title}</b>
            <span className="muted small">
              {new Set(s.items.map((i) => i.chapter)).size} chap. · {s.items.length} questions
            </span>
          </button>
        ))}
      </div>

      <div className="row between" style={{ marginTop: 20 }}>
        <h2 style={{ margin: 0 }}>2. Chapitres</h2>
        <span className="muted small">{picked.length === 0 ? 'tous' : `${picked.length} choisi${picked.length > 1 ? 's' : ''}`}</span>
      </div>
      <div className="chapters">
        <button className={`chapter ${picked.length === 0 ? 'on' : ''}`} onClick={() => setPicked([])}>
          <span className="tick">{picked.length === 0 ? '✓' : ''}</span>
          <span className="grow">Tous les chapitres</span>
          <span className="muted small">{subject.items.length}</span>
        </button>
        {chapters.map((c) => {
          const on = picked.includes(c.id);
          return (
            <button key={c.id} className={`chapter ${on ? 'on' : ''}`} disabled={c.count === 0} onClick={() => toggle(c.id)}>
              <span className="tick">{on ? '✓' : ''}</span>
              <span className="grow">
                {c.num}. {c.title}
              </span>
              <span className="muted small">{c.count === 0 ? 'bientôt' : c.count}</span>
            </button>
          );
        })}
      </div>

      <h2>3. Mode</h2>
      <div className="chips">
        {MODES.map((m) => (
          <button key={m.id} className={`chip ${mode === m.id ? 'on' : ''}`} onClick={() => setSel((x) => ({ ...x, mode: m.id }))}>
            {m.label}
          </button>
        ))}
      </div>
      {prioCount > 0 && (
        <div className="chips" style={{ marginTop: 8 }}>
          <button className={`chip ${exam ? 'on' : ''}`} onClick={() => setSel((x) => ({ ...x, exam: !x.exam }))}>
            ⭐ Priorité examen {exam ? '(activé)' : ''}
          </button>
          <span className="muted small" style={{ alignSelf: 'center' }}>
            {prioCount} questions tirées des annales et des questions fréquentes
          </span>
        </div>
      )}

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
          onClick={() => onStart({ subject: subject.id, chapters: picked, mode, exam })}
        >
          {pool.length === 0 ? 'Aucune question pour ce choix' : counts.due > 0 ? `Réviser (${counts.due} à revoir)` : 'Commencer une session'}
        </button>
      </div>
    </div>
  );
}
