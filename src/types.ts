export interface SourceRef {
  file: string;
  page?: number;
}

interface BaseItem {
  id: string;
  subject: string;
  chapter: string;
  section?: string;
  difficulty: number; // 1..5
  /** Probabilité de tomber à l'examen d'après les annales : 3 très fréquent, 2 fréquent, 1 tombé une fois. */
  priority?: number;
  tags: string[];
  source: SourceRef[];
  explanation: string;
}

export interface Flashcard extends BaseItem {
  type: 'flashcard';
  front: string;
  back: string;
  /** Carte « terme / définition » : on peut l'afficher à l'envers (définition → retrouver le terme). */
  isTerm: boolean;
}
export interface Qcm extends BaseItem {
  type: 'qcm' | 'qrm';
  question: string;
  choices: string[];
  correct: number[];
}
export interface VraiFaux extends BaseItem {
  type: 'vrai_faux';
  question: string;
  answer: boolean;
}
export interface TexteATrous extends BaseItem {
  type: 'texte_a_trous';
  question: string;
  text: string;
  blanks: { answers: string[] }[];
}
export interface Ouverte extends BaseItem {
  type: 'ouverte';
  question: string;
  model_answer: string;
  key_points: string[];
}

export type Item = Flashcard | Qcm | VraiFaux | TexteATrous | Ouverte;
export type ItemType = Item['type'];

export interface Chapter {
  id: string;
  number?: number;
  title: string;
  status?: string;
  sections?: { id: string; title: string }[];
}

export interface Subject {
  id: string;
  title: string;
  chapters: Chapter[];
  items: Item[];
}

/** Note donnée à une réponse : 1 = raté, 2 = difficile, 3 = bien, 4 = facile */
export type Grade = 1 | 2 | 3 | 4;

export const TYPE_LABELS: Record<ItemType, string> = {
  flashcard: 'Flashcard',
  qcm: 'QCM',
  qrm: 'QRM',
  vrai_faux: 'Vrai / faux',
  texte_a_trous: 'Texte à trous',
  ouverte: 'Question ouverte'
};
