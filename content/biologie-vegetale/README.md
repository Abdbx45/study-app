# Banque de contenu : Biologie végétale (BIOLJ102)

Contenu de révision pour l'app (PWA). Tout est rédigé **uniquement** à partir des deux documents du cours :

- `Syllabus_BIOLJ102__261102_130628.pdf` (syllabus, 253 p.)
- `Chapitre 1 _ Introduction Au Monde Végétal .pdf` (notes de cours scannées, 151 p.)

Chaque item cite sa source (fichier + page). **Les numéros de page sont ceux du lecteur PDF** (page 1 = première page du fichier), pas ceux imprimés en bas de page.

## Fichiers

| Fichier | Contenu |
|---|---|
| `chapters.json` | Matière, chapitres et sections (structure tirée du syllabus). `status: "available"` = du contenu existe, `"planned"` = pas encore. |
| `flashcards.json` | Cartes recto/verso. |
| `questions.json` | QCM, QRM, vrai/faux, texte à trous, questions ouvertes. |

Les deux fichiers d'items ont la forme `{ "subject": "biologie-vegetale", "version": 1, "items": [ ... ] }`.

## Champs communs à tous les items

| Champ | Type | Description |
|---|---|---|
| `id` | string | Identifiant stable et unique (ex. `bv-ch1-q-012`). À utiliser comme clé pour FSRS / historique. |
| `type` | string | `flashcard`, `qcm`, `qrm`, `vrai_faux`, `texte_a_trous`, `ouverte` |
| `chapter` | string | Id du chapitre (`ch1`), voir `chapters.json` |
| `section` | string | Id de la section (`ch1.2`, `ch1.3.3`…) |
| `difficulty` | int 1-5 | 1 = définition simple, 2 = rappel avec détail, 3 = distinguer des notions proches, 4 = appliquer / comparer, 5 = synthèse ou piège |
| `tags` | string[] | Mots-clés (pour filtres et révisions ciblées) |
| `source` | `{file, page}[]` | Une ou plusieurs références vers les PDF |

## Champs par type

**`flashcard`** : `front` (recto), `back` (verso).

**`qcm`** (une seule bonne réponse) et **`qrm`** (plusieurs bonnes réponses) :
- `question`, `choices` (string[]), `correct` (indices dans `choices`, à partir de 0 ; 1 seul pour un QCM, 2 ou plus pour un QRM), `explanation`.
- L'ordre des choix est déjà mélangé ; l'app peut quand même les remélanger (en remappant `correct`).

**`vrai_faux`** : `question` (l'affirmation), `answer` (boolean), `explanation`.

**`texte_a_trous`** : `question` (consigne), `text` avec des marqueurs `{{1}}`, `{{2}}`… ; `blanks[i].answers` = réponses acceptées pour le trou `i+1` (comparer sans tenir compte de la casse ni des accents). `explanation` peut être vide.

**`ouverte`** : `question`, `model_answer` (réponse modèle), `key_points` (points attendus, à cocher en auto-évaluation ou à donner à un correcteur IA), `explanation` (= réponse modèle).

`explanation` peut être une chaîne vide quand la réponse se suffit à elle-même.

## Exemple

```json
{
  "id": "bv-ch1-q-029",
  "type": "qcm",
  "chapter": "ch1",
  "section": "ch1.2",
  "difficulty": 2,
  "tags": ["nomenclature"],
  "question": "Quelle est l'abréviation correcte de Lactuca biennis ?",
  "choices": ["Lactuca b.", "L. biennis", "L. b.", "biennis"],
  "correct": [1],
  "explanation": "On abrège le genre mais jamais l'adjectif spécifique…",
  "source": [{ "file": "Syllabus_BIOLJ102__261102_130628.pdf", "page": 5 }]
}
```

## État

Les 7 chapitres sont disponibles : 537 flashcards et 925 questions (651 QCM, 62 QRM, 129 vrai/faux, 23 textes à trous, 60 questions ouvertes). Quand le syllabus et les notes se contredisent, l'explication le signale.

## Ajouter un chapitre

Mettre `status: "available"` dans `chapters.json` et ajouter les items dans `flashcards.json` / `questions.json` avec des ids `bv-chN-fc-XXX` / `bv-chN-q-XXX`. Ne jamais réutiliser ni renuméroter un id existant (l'historique de révision en dépend).
