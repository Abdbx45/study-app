import { useEffect, useMemo, useRef, useState } from 'react';
import { ITEMS_BY_ID, SUBJECTS, chapterTitle } from '../content';
import { db, getProfile, type CardState } from '../db';
import { finishSession, inSelection, loadCards, pickNext, recordAnswer, type AnswerResult, type SessionFilter } from '../engine';
import { BADGES, comboMultiplier, newAdaptive, targetDifficulty, type ChestReward } from '../game';
import QuestionView from '../components/QuestionView';
import { requestSync } from '../leaderboard';
import { TYPE_LABELS, type Grade, type Item } from '../types';

const SESSION_LEN = 15;

interface Props {
  filter: SessionFilter;
  onExit: () => void;
  toast: (t: string) => void;
}

export default function Session({ filter, onExit, toast }: Props) {
  const subject = SUBJECTS.find((s) => s.id === filter.subject)!;
  const pool = useMemo(
    () => subject.items.filter((i) => inSelection(i, filter)),
    [subject, filter]
  );

  const cards = useRef<Map<string, CardState>>(new Map());
  const asked = useRef<Set<string>>(new Set());
  const retry = useRef<{ id: string; at: number }[]>([]);
  const lastType = useRef<string | undefined>(undefined);
  const [item, setItem] = useState<Item | null>(null);
  const [index, setIndex] = useState(0);
  const [combo, setCombo] = useState(0);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [chest, setChest] = useState<ChestReward | null>(null);
  const [stats, setStats] = useState({ total: 0, correct: 0, xp: 0, bestCombo: 0 });
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reverseFlash, setReverseFlash] = useState(true);

  const next = async (idx: number) => {
    const p = await getProfile();
    setReverseFlash(p.flashReverse);
    const target = targetDifficulty(p.adaptive[subject.id] ?? newAdaptive());
    // une question ratée revient ~4 questions plus tard dans la session
    const r = retry.current.find((x) => x.at <= idx);
    let it: Item | null = null;
    if (r) {
      retry.current = retry.current.filter((x) => x !== r);
      it = ITEMS_BY_ID.get(r.id) ?? null;
    }
    if (!it) it = pickNext(pool, cards.current, asked.current, target, lastType.current);
    if (!it && retry.current.length) {
      const r2 = retry.current.shift()!;
      it = ITEMS_BY_ID.get(r2.id) ?? null;
    }
    if (!it) {
      setDone(true);
      return;
    }
    asked.current.add(it.id);
    lastType.current = it.type;
    setResult(null);
    setItem(it);
  };

  useEffect(() => {
    loadCards(subject.id).then((m) => {
      cards.current = m;
      next(0);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onGrade = async (grade: Grade, partial?: number) => {
    if (!item || busy) return;
    setBusy(true);
    const res = await recordAnswer(item, grade, combo, partial);
    const c = await db.cards.get(item.id);
    if (c) cards.current.set(item.id, c);
    const newCombo = res.correct ? combo + 1 : 0;
    setCombo(newCombo);
    setStats((s) => ({
      total: s.total + 1,
      correct: s.correct + (res.correct ? 1 : 0),
      xp: s.xp + res.xp,
      bestCombo: Math.max(s.bestCombo, newCombo)
    }));
    if (!res.correct && !retry.current.some((r) => r.id === item.id)) retry.current.push({ id: item.id, at: index + 4 });
    setResult(res);
    if (res.chest) setChest(res.chest);
    if (res.levelUp) toast(`🎉 Niveau ${res.levelUp} atteint !`);
    if (res.goalReached) toast('🔥 Objectif du jour atteint !');
    if (res.adaptiveChange === 1) toast(`⬆️ Difficulté ${res.adaptiveLevel}/5`);
    if (res.adaptiveChange === -1) toast(`⬇️ Difficulté ${res.adaptiveLevel}/5`);
    for (const b of res.newBadges) {
      const d = BADGES.find((x) => x.id === b);
      if (d) toast(`${d.icon} Badge : ${d.name}`);
    }
    setBusy(false);
    // les flashcards passent directement à la suite (le verso tient lieu d'explication)
    if (item.type === 'flashcard' && !res.chest) advance();
  };

  const advance = () => {
    const ni = index + 1;
    setIndex(ni);
    if (ni >= SESSION_LEN) setDone(true);
    else next(ni);
  };

  useEffect(() => {
    if (done) finishSession(stats.total, stats.correct).then((b) => {
      b.forEach(() => toast('✨ Badge : Sans faute'));
      requestSync();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  if (done) {
    const pct = stats.total ? Math.round((stats.correct / stats.total) * 100) : 0;
    return (
      <div style={{ textAlign: 'center', paddingTop: 40 }}>
        <div style={{ fontSize: '4rem' }}>{pct >= 80 ? '🏅' : pct >= 50 ? '👍' : '💪'}</div>
        <h1>Session terminée</h1>
        {stats.total === 0 && <p className="muted">Plus rien à réviser pour ce filtre. Reviens plus tard !</p>}
        <div className="stat-grid" style={{ margin: '20px 0' }}>
          <div className="stat">
            <b>{pct}%</b>
            <span>réussite</span>
          </div>
          <div className="stat">
            <b>+{stats.xp}</b>
            <span>XP</span>
          </div>
          <div className="stat">
            <b>×{stats.bestCombo}</b>
            <span>meilleur combo</span>
          </div>
        </div>
        <button className="btn primary block" onClick={onExit}>
          Retour
        </button>
      </div>
    );
  }

  if (!item) return <p className="muted">Chargement…</p>;

  const progress = (index + (result ? 1 : 0)) / SESSION_LEN;
  const mult = comboMultiplier(combo);

  return (
    <div>
      <div className="session-top">
        <button className="close" onClick={onExit} aria-label="Quitter">
          ✕
        </button>
        <div className="bar grow">
          <span style={{ width: `${progress * 100}%` }} />
        </div>
        <div key={combo} className={`combo ${combo > 0 ? 'pop' : ''}`}>
          {combo >= 2 ? `🔥${combo}${mult > 1 ? ` ×${mult}` : ''}` : ''}
        </div>
      </div>

      <div className="qmeta">
        <span className="pill">{TYPE_LABELS[item.type]}</span>
        <span className="pill">{'●'.repeat(item.difficulty)}{'○'.repeat(5 - item.difficulty)}</span>
        {item.priority ? (
          <span className="pill" title="Question fréquente aux examens (annales)">
            {item.priority >= 3 ? '⭐ très fréquent' : item.priority === 2 ? '⭐ fréquent' : '⭐ déjà tombé'}
          </span>
        ) : null}
        <span className="pill" style={{ fontWeight: 400 }}>{chapterTitle(subject, item.chapter)}</span>
      </div>

      <QuestionView key={`${item.id}-${index}`} item={item} card={cards.current.get(item.id)} revealed={!!result} onGrade={onGrade} reverseFlash={reverseFlash} />

      {result && item.type !== 'flashcard' && (
        <>
          <div className={`feedback ${result.correct ? 'good' : 'bad'}`}>
            <h3>
              {result.correct ? (item.type === 'ouverte' || item.type === 'texte_a_trous') && result.xp < 10 ? 'Presque !' : 'Bonne réponse !' : 'Pas tout à fait'}{' '}
              <span className="muted small">+{result.xp} XP</span>
            </h3>
            {explanationOf(item) && <p>{explanationOf(item)}</p>}
            {item.source.length > 0 && (
              <div className="src">
                📄 {item.source.map((s) => `${shortFile(s.file)}${s.page ? ` p.${s.page}` : ''}`).join(' · ')}
              </div>
            )}
          </div>
          <div className="sticky-bottom">
            <button className="btn primary block" onClick={advance} autoFocus>
              Continuer
            </button>
          </div>
        </>
      )}

      {chest && (
        <div className="overlay" onClick={() => closeChest()}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="chest">🎁</div>
            <h2>Coffre trouvé !</h2>
            {chest.kind === 'freeze' ? (
              <p>
                🧊 <b>Protection de série</b>
                <br />
                <span className="muted small">Elle sauve ta série si tu rates un jour.</span>
              </p>
            ) : (
              <p className={`rarity-${chest.rarity}`}>
                <b>
                  +{chest.amount} XP bonus ({chest.rarity})
                </b>
              </p>
            )}
            <button className="btn primary block" onClick={() => closeChest()}>
              Super !
            </button>
          </div>
        </div>
      )}
    </div>
  );

  function closeChest() {
    setChest(null);
    if (item?.type === 'flashcard') advance();
  }
}

function explanationOf(item: Item): string {
  if (item.type === 'ouverte') return item.explanation && item.explanation !== item.model_answer ? item.explanation : '';
  if (item.type === 'flashcard') return item.back;
  return item.explanation;
}

function shortFile(f: string) {
  if (/syllabus/i.test(f)) return 'Syllabus';
  const ch = f.match(/^Biomol_chapitre\s*(\d+)/i);
  if (ch) return `Biomol chap. ${ch[1]}`;
  if (/questions\s+frequentes/i.test(f)) return 'Questions fréquentes';
  if (/annales/i.test(f)) return 'Annales';
  return f.replace(/\.pdf$/i, '').replace(/\s*_\s*/g, ' : ').trim();
}
