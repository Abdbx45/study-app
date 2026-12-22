# Banque de contenu : Biochimie

Même schéma que `../biologie-vegetale/README.md`. Tout est tiré uniquement de `Braquage-InshAllahh 2.pdf`
(« Potentiel question de Biochimie, partie 1 et 3 », 17 pages de contenu). Chaque item cite `{file, page}`.

- `ch1` à `ch11` reprennent la numérotation du cours (`ch1` regroupe les chapitres 1 à 3). `ch5` (protéines
  membranaires) est vide dans le document : il s'affiche « bientôt ».
- `ch12` à `ch17` correspondent à la « Partie Meta » (métabolisme), découpée selon les titres du document.

## Priorités (`priority`)

Le document est une liste de questions potentielles, sans fréquence d'apparition. Les niveaux sont donc une estimation :

| priority | affichage | critère |
|---|---|---|
| 3 | ⭐ priorité haute | question marquée d'un point rouge dans le document, ou thème qui y revient plusieurs fois |
| 2 | ⭐ question probable | question posée dans le document |
| absent | | détail de cours |

Les libellés sont dans `chapters.json` (`subject.priority`).

## Limites du document

- Erreurs corrigées et signalées dans l'explication : lien thioester (et non éther) entre E1 et l'ubiquitine, rôle de la
  vitamine C, localisation de la PDI, titre « post-transcriptionnelle », ligand des récepteurs membranaires.
- Réponses absentes du document, donc non inventées : structures à dessiner, effet d'un inhibiteur compétitif sur le
  graphe, cofacteurs de la pyruvate déshydrogénase, enzyme qui déphosphoryle le glucose 6-phosphate.

Ids : `bc-chN-fc-XXX` / `bc-chN-q-XXX`, jamais renumérotés.
