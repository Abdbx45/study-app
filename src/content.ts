import type { Chapter, Item, PriorityInfo, Subject } from './types';

/**
 * Charge toutes les matières depuis content/<matiere>/*.json au moment du build.
 * - chapters.json : { subject: {id, title, priority?}, chapters: [...] } (optionnel)
 * - tout autre .json : { items: [...] } ou directement un tableau d'items
 * Les fichiers sont intégrés au bundle, donc disponibles hors ligne.
 */
const files = import.meta.glob('/content/*/*.json', { eager: true, import: 'default' }) as Record<
  string,
  unknown
>;

const VALID_TYPES = new Set(['flashcard', 'qcm', 'qrm', 'vrai_faux', 'texte_a_trous', 'ouverte']);

type Raw = Record<string, unknown>;

/** Utilisé par les cours dont les priorités viennent des annales (pas de subject.priority). */
const DEFAULT_PRIORITY: PriorityInfo = {
  note: 'questions tirées des annales et des questions fréquentes',
  labels: { 3: 'très fréquent', 2: 'fréquent', 1: 'déjà tombé' }
};

function normalizeItem(raw: Raw, subject: string): Item | null {
  const type = String(raw.type ?? '');
  if (!VALID_TYPES.has(type) || typeof raw.id !== 'string') return null;
  const diff = Number(raw.difficulty ?? raw.niveau ?? 2);
  const base = {
    id: raw.id,
    subject,
    chapter: String(raw.chapter ?? 'general'),
    section: raw.section ? String(raw.section) : undefined,
    difficulty: Math.min(5, Math.max(1, Number.isFinite(diff) ? Math.round(diff) : 2)),
    priority: Number(raw.priority) > 0 ? Number(raw.priority) : undefined,
    tags: Array.isArray(raw.tags) ? (raw.tags as string[]) : [],
    source: Array.isArray(raw.source) ? (raw.source as Item['source']) : [],
    explanation: String(raw.explanation ?? '')
  };
  const q = String(raw.question ?? '');
  switch (type) {
    case 'flashcard':
      if (!raw.front || !raw.back) return null;
      return {
        ...base,
        type: 'flashcard',
        front: String(raw.front),
        back: String(raw.back),
        isTerm: typeof raw.reversible === 'boolean' ? raw.reversible : looksLikeTerm(String(raw.front))
      };
    case 'qcm':
    case 'qrm': {
      const choices = Array.isArray(raw.choices) ? (raw.choices as string[]).map(String) : [];
      const correct = Array.isArray(raw.correct) ? (raw.correct as number[]).map(Number) : [];
      if (choices.length < 2 || correct.length === 0) return null;
      return { ...base, type: type as 'qcm' | 'qrm', question: q, choices, correct };
    }
    case 'vrai_faux':
      if (typeof raw.answer !== 'boolean') return null;
      return { ...base, type: 'vrai_faux', question: q, answer: raw.answer };
    case 'texte_a_trous': {
      const blanks = Array.isArray(raw.blanks) ? (raw.blanks as { answers: string[] }[]) : [];
      if (!raw.text || blanks.length === 0) return null;
      return { ...base, type: 'texte_a_trous', question: q || 'Complète le texte.', text: String(raw.text), blanks };
    }
    case 'ouverte':
      return {
        ...base,
        type: 'ouverte',
        question: q,
        model_answer: String(raw.model_answer ?? raw.explanation ?? ''),
        key_points: Array.isArray(raw.key_points) ? (raw.key_points as string[]).map(String) : []
      };
  }
  return null;
}

/**
 * Une flashcard est un « terme » (inversable) si son recto est un mot ou une courte expression,
 * pas une question ni une consigne (« Rôles de… », « A vs B », « Café : origine… »).
 * Le champ JSON optionnel `reversible: true/false` force le choix.
 */
const NOT_TERM_START = /^(définition|rôles?|règles?|types?|les |nombre|origine|organes?|exemples?|taille|équation|croissance|terminaisons?|classification|part |premier|unité|ressources?)/i;
export function looksLikeTerm(front: string) {
  const f = front.trim();
  if (/[?:]/.test(f) || /\svs\.?\s/i.test(f)) return false;
  if (NOT_TERM_START.test(f)) return false;
  return f.split(/\s+/).length <= 4;
}

function prettify(id: string) {
  const s = id.replace(/[-_]/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function load(): Subject[] {
  const bySubject = new Map<string, Subject>();
  const get = (id: string) => {
    let s = bySubject.get(id);
    if (!s) {
      s = { id, title: prettify(id), priority: DEFAULT_PRIORITY, chapters: [], items: [] };
      bySubject.set(id, s);
    }
    return s;
  };
  const seen = new Set<string>();

  for (const [path, data] of Object.entries(files)) {
    const folder = path.split('/')[2];
    const subject = get(folder);
    const file = path.split('/').pop();
    if (file === 'chapters.json' && data && typeof data === 'object' && !Array.isArray(data)) {
      const d = data as Raw;
      const meta = d.subject as Raw | undefined;
      if (meta?.title) subject.title = String(meta.title);
      if (meta?.priority) subject.priority = { ...DEFAULT_PRIORITY, ...(meta.priority as Partial<PriorityInfo>) };
      if (Array.isArray(d.chapters)) subject.chapters = d.chapters as Chapter[];
      continue;
    }
    const list = Array.isArray(data) ? data : Array.isArray((data as Raw)?.items) ? ((data as Raw).items as Raw[]) : [];
    for (const raw of list as Raw[]) {
      const item = normalizeItem(raw, folder);
      if (!item) {
        console.warn(`[contenu] item ignoré dans ${path}`, raw);
        continue;
      }
      if (seen.has(item.id)) {
        console.warn(`[contenu] id en double ignoré : ${item.id}`);
        continue;
      }
      seen.add(item.id);
      subject.items.push(item);
    }
  }
  return [...bySubject.values()].filter((s) => s.items.length > 0).sort((a, b) => a.title.localeCompare(b.title));
}

export const SUBJECTS: Subject[] = load();
export const ITEMS_BY_ID = new Map<string, Item>(SUBJECTS.flatMap((s) => s.items.map((i) => [i.id, i] as const)));

export function chapterTitle(subject: Subject, chapterId: string) {
  return subject.chapters.find((c) => c.id === chapterId)?.title ?? chapterId;
}
