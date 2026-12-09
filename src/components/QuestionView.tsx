import { useMemo, useState } from 'react';
import type { CardState } from '../db';
import { newCard, previewIntervals } from '../srs';
import type { Flashcard, Grade, Item, Ouverte, Qcm, TexteATrous, VraiFaux } from '../types';

/** Le composant appelle onGrade une seule fois, au moment où la réponse est validée. */
interface Props<T extends Item = Item> {
  item: T;
  card?: CardState;
  revealed: boolean;
  onGrade: (grade: Grade, partial?: number) => void;
  /** Flashcards « terme » : montrer la définition et faire retrouver le mot. */
  reverseFlash?: boolean;
}

/** Masque le terme dans sa définition pour ne pas donner la réponse (« Zoogamie » → « … »). */
export function maskTerm(text: string, term: string) {
  const core = term.replace(/\(.*?\)/g, '').replace(/[«»"]/g, '').trim();
  if (core.length < 3) return text;
  const esc = core.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return text.replace(new RegExp(esc, 'gi'), '…');
}

export function normalize(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[.,;:!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function QuestionView(props: Props) {
  const { item } = props;
  switch (item.type) {
    case 'flashcard':
      return <FlashcardView {...(props as Props<Flashcard>)} />;
    case 'qcm':
    case 'qrm':
      return <ChoiceView {...(props as Props<Qcm>)} />;
    case 'vrai_faux':
      return <TrueFalseView {...(props as Props<VraiFaux>)} />;
    case 'texte_a_trous':
      return <BlanksView {...(props as Props<TexteATrous>)} />;
    case 'ouverte':
      return <OpenView {...(props as Props<Ouverte>)} />;
  }
}

function FlashcardView({ item, card, revealed, onGrade, reverseFlash }: Props<Flashcard>) {
  const [flipped, setFlipped] = useState(false);
  const iv = previewIntervals(card ?? newCard(item.id, item.subject));
  const reversed = Boolean(reverseFlash && item.isTerm);
  return (
    <div>
      <div className="card flash" onClick={() => setFlipped(true)} role="button" tabIndex={0}>
        {reversed ? (
          <>
            <div className="muted small" style={{ marginBottom: 10 }}>Quel est le terme ?</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>{flipped ? item.back : maskTerm(item.back, item.front)}</div>
            {flipped ? (
              <div className="back front">{item.front}</div>
            ) : (
              <div className="muted small" style={{ marginTop: 16 }}>Trouve le mot, puis touche pour vérifier</div>
            )}
          </>
        ) : (
          <>
            <div className="front">{item.front}</div>
            {flipped ? <div className="back">{item.back}</div> : <div className="muted small" style={{ marginTop: 16 }}>Touche pour retourner</div>}
          </>
        )}
      </div>
      {!flipped && (
        <div className="sticky-bottom">
          <button className="btn primary block" onClick={() => setFlipped(true)}>
            Afficher la réponse
          </button>
        </div>
      )}
      {flipped && !revealed && (
        <div className="grades">
          <button className="btn bad" onClick={() => onGrade(1)}>
            Raté<small>{iv[1]}</small>
          </button>
          <button className="btn" onClick={() => onGrade(2)}>
            Difficile<small>{iv[2]}</small>
          </button>
          <button className="btn good" onClick={() => onGrade(3)}>
            Bien<small>{iv[3]}</small>
          </button>
          <button className="btn" onClick={() => onGrade(4)}>
            Facile<small>{iv[4]}</small>
          </button>
        </div>
      )}
    </div>
  );
}

function ChoiceView({ item, revealed, onGrade }: Props<Qcm>) {
  // on remélange les choix à chaque affichage (en gardant la correspondance)
  const order = useMemo(() => {
    const idx = item.choices.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return idx;
  }, [item]);
  const [sel, setSel] = useState<number[]>([]);
  const multi = item.type === 'qrm';

  const submit = (picked: number[]) => {
    const ok = picked.length === item.correct.length && picked.every((p) => item.correct.includes(p));
    onGrade(ok ? 3 : 1);
  };

  const click = (i: number) => {
    if (revealed) return;
    if (!multi) {
      setSel([i]);
      submit([i]);
    } else setSel((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
  };

  return (
    <div>
      <div className="qtext">{item.question}</div>
      {multi && !revealed && <p className="muted small" style={{ marginTop: -8 }}>Plusieurs réponses possibles.</p>}
      {order.map((i, k) => {
        const isRight = item.correct.includes(i);
        const picked = sel.includes(i);
        const cls = revealed ? (isRight ? (multi && !picked ? 'right missed' : 'right') : picked ? 'wrong' : '') : picked ? 'sel' : '';
        return (
          <button key={i} className={`choice ${cls}`} onClick={() => click(i)} disabled={revealed}>
            <span className="key">{revealed && isRight ? '✓' : revealed && picked ? '✗' : String.fromCharCode(65 + k)}</span>
            <span>{item.choices[i]}</span>
          </button>
        );
      })}
      {multi && !revealed && (
        <div className="sticky-bottom">
          <button className="btn primary block" disabled={sel.length === 0} onClick={() => submit(sel)}>
            Valider
          </button>
        </div>
      )}
    </div>
  );
}

function TrueFalseView({ item, revealed, onGrade }: Props<VraiFaux>) {
  const [pick, setPick] = useState<boolean | null>(null);
  const opt = (v: boolean, label: string) => {
    const cls = revealed ? (item.answer === v ? 'right' : pick === v ? 'wrong' : '') : '';
    return (
      <button
        className={`choice ${cls}`}
        disabled={revealed}
        onClick={() => {
          setPick(v);
          onGrade(v === item.answer ? 3 : 1);
        }}
        style={{ justifyContent: 'center', fontWeight: 700 }}
      >
        {label}
      </button>
    );
  };
  return (
    <div>
      <div className="qtext">{item.question}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {opt(true, 'Vrai')}
        {opt(false, 'Faux')}
      </div>
    </div>
  );
}

function BlanksView({ item, revealed, onGrade }: Props<TexteATrous>) {
  const [vals, setVals] = useState<string[]>(() => item.blanks.map(() => ''));
  const parts = useMemo(() => item.text.split(/(\{\{\d+\}\})/g), [item.text]);
  const isOk = (i: number) => item.blanks[i]?.answers.some((a) => normalize(a) === normalize(vals[i] ?? '')) ?? false;

  const submit = () => {
    const okCount = item.blanks.filter((_, i) => isOk(i)).length;
    const ratio = okCount / item.blanks.length;
    onGrade(ratio === 1 ? 3 : ratio >= 0.5 ? 2 : 1, ratio === 1 ? undefined : ratio);
  };

  return (
    <div>
      <div className="qtext">{item.question}</div>
      <div className="card blank-text">
        {parts.map((p, k) => {
          const m = p.match(/^\{\{(\d+)\}\}$/);
          if (!m) return <span key={k}>{p}</span>;
          const i = Number(m[1]) - 1;
          const ok = revealed && isOk(i);
          return (
            <span key={k}>
              <input
                className={`blank ${revealed ? (ok ? 'right' : 'wrong') : ''}`}
                value={vals[i] ?? ''}
                disabled={revealed}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label={`Trou ${i + 1}`}
                onChange={(e) => setVals((v) => v.map((x, j) => (j === i ? e.target.value : x)))}
                onKeyDown={(e) => e.key === 'Enter' && !revealed && submit()}
              />
              {revealed && !ok && <span className="fix"> → {item.blanks[i]?.answers[0]}</span>}
            </span>
          );
        })}
      </div>
      {!revealed && (
        <div className="sticky-bottom">
          <button className="btn primary block" onClick={submit}>
            Valider
          </button>
        </div>
      )}
    </div>
  );
}

function OpenView({ item, revealed, onGrade }: Props<Ouverte>) {
  const [text, setText] = useState('');
  const [shown, setShown] = useState(false);
  const [checked, setChecked] = useState<boolean[]>(() => item.key_points.map(() => false));

  const submit = () => {
    const n = item.key_points.length;
    const ratio = n === 0 ? 1 : checked.filter(Boolean).length / n;
    onGrade(ratio >= 0.99 ? 3 : ratio >= 0.5 ? 2 : 1, Math.max(ratio, 0.01));
  };

  return (
    <div>
      <div className="qtext">{item.question}</div>
      <textarea
        className="input"
        placeholder="Écris ta réponse (facultatif, mais ça aide à mémoriser)…"
        value={text}
        disabled={shown}
        onChange={(e) => setText(e.target.value)}
      />
      {!shown ? (
        <div className="sticky-bottom">
          <button className="btn primary block" onClick={() => setShown(true)}>
            Voir la réponse modèle
          </button>
        </div>
      ) : (
        <div style={{ marginTop: 14 }}>
          <div className="card">
            <b>Réponse modèle</b>
            <p style={{ margin: '6px 0 0' }}>{item.model_answer}</p>
          </div>
          {item.key_points.length > 0 && (
            <>
              <h2 style={{ fontSize: '1rem' }}>Coche les points que tu avais :</h2>
              {item.key_points.map((kp, i) => (
                <label key={i} className="check">
                  <input
                    type="checkbox"
                    checked={checked[i]}
                    disabled={revealed}
                    onChange={() => setChecked((c) => c.map((x, j) => (j === i ? !x : x)))}
                  />
                  <span>{kp}</span>
                </label>
              ))}
            </>
          )}
          {!revealed && (
            <div className="sticky-bottom">
              <button className="btn primary block" onClick={submit}>
                Valider mon auto-évaluation
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
