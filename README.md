# Studingo : app de flashcards et quiz (PWA hors ligne)

App de révision mobile, en français, qui marche sans connexion une fois installée.
Les questions viennent **uniquement** des documents de cours (dossier `content/`), et chaque explication cite le PDF et la page.

## Lancer l'app

Prérequis : Node.js 20 ou plus (installé sur ce PC).

```powershell
cd study-app
npm install          # une seule fois
npm run dev          # mode développement : http://localhost:5173
```

Version de production (celle qui marche hors ligne) :

```powershell
npm run build        # vérifie les types puis génère dist/
npm run preview      # sert dist/ sur http://localhost:4173
```

### Sur ton téléphone

1. Lance `npm run dev -- --host` (ou `npm run preview -- --host`) : Vite affiche une adresse `Network: http://192.168.x.x:...`.
2. Ouvre cette adresse sur ton téléphone (même Wi-Fi).
3. Pour l'installer comme une vraie app et l'avoir hors ligne, il faut du HTTPS : le plus simple est d'héberger le dossier `dist/` gratuitement (Netlify Drop, Vercel, Cloudflare Pages, GitHub Pages), puis « Ajouter à l'écran d'accueil ».

### En ligne (GitHub Pages)

Chaque `git push` sur `main` déclenche `.github/workflows/deploy.yml`, qui vérifie le contenu, construit l'app sous `/<nom-du-depot>/` et la publie sur GitHub Pages.
Les clés Supabase sont lues dans les secrets du dépôt `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (Settings > Secrets and variables > Actions).

## Fonctionnalités

- **6 types de questions** : flashcard, QCM, QRM, vrai/faux, texte à trous, question ouverte (réponse modèle + auto-évaluation des points clés).
- **Explication après chaque réponse**, avec la source (fichier + page).
- **Répétition espacée SM-2** : chaque item a sa date de prochaine révision ; les cartes ratées reviennent dans 10 min et ~4 questions plus tard dans la session.
- **Difficulté adaptative** (1 à 5, par matière) : 3 bonnes réponses d'affilée = niveau +1, 2 erreurs d'affilée = niveau −1, et le choix des questions vise ~80 % de réussite sur les 10 dernières réponses.
- **Gamification** : XP selon la difficulté, combos (×1,5 dès 3, ×2 dès 6, ×3 dès 10), coffres aléatoires (XP bonus ou protection de série), objectif quotidien, série de jours avec protections (🧊, une offerte par semaine de série, 3 max), niveaux, 13 badges.
- **Stats** : heatmap d'activité sur 18 semaines, maîtrise par chapitre, réussite, records.
- **Sauvegarde** : tout est stocké sur l'appareil (IndexedDB) ; export/import JSON dans Réglages.
- **Mode sombre** par défaut, mode clair disponible.
- **Classement entre amis** (optionnel, voir plus bas).

## Ajouter ou mettre à jour des questions

Les questions sont dans `content/<matiere>/` :

- `chapters.json` : nom de la matière et des chapitres ;
- n'importe quel autre `.json` (`flashcards.json`, `questions.json`…) au format `{ "items": [ ... ] }`.

Le format détaillé est décrit dans [`content/biologie-vegetale/README.md`](content/biologie-vegetale/README.md).
Pour un nouveau cours, crée un nouveau dossier (ex. `content/chimie/`) avec les mêmes fichiers : il apparaît automatiquement dans « 1. Cours » sur l'écran d'accueil, avec ses chapitres à cocher dans « 2. Chapitres » (dans l'ordre de `chapters.json` ; un chapitre sans questions s'affiche « bientôt »). Les ids des items doivent être uniques sur tous les cours (préfixe conseillé : `chim-ch1-q-001`).

Après une modification :

```powershell
npm run check-content   # vérifie les ids, les bonnes réponses, les trous…
npm run build
```

Ne renumérote jamais un `id` existant : l'historique de révision y est attaché.

## Classement en ligne (Supabase, optionnel)

Sans configuration, l'app fonctionne entièrement hors ligne et l'onglet Classement explique comment l'activer.

1. Crée un compte et un projet gratuits sur [supabase.com](https://supabase.com).
2. Dans **SQL Editor**, colle et exécute `supabase/schema.sql` (tables `groups`, `profiles`, `scores`, règles de sécurité et fonctions du classement).
3. Dans **Authentication > Sign In / Providers**, active **Allow anonymous sign-ins** (aucun e-mail n'est demandé aux joueurs).
4. Copie `.env.example` en `.env` et renseigne `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (Project Settings > API).
5. Relance `npm run build`.

Dans l'app, chacun choisit un pseudo et le même **code de groupe**. Les XP de chaque jour sont envoyés à Supabase dès qu'il y a du réseau (au démarrage, au retour de la connexion et quand l'app passe en arrière-plan) ; hors ligne, ils attendent dans IndexedDB. Le classement affiche les XP des 7 derniers jours.

## Structure

```
study-app/
├── content/                 banque de questions (JSON, intégrée au build)
├── supabase/schema.sql      base du classement
├── scripts/check-content.mjs
└── src/
    ├── content.ts           chargement et normalisation des JSON
    ├── db.ts                IndexedDB (Dexie) : cartes, jours, journal, profil
    ├── srs.ts               répétition espacée SM-2
    ├── game.ts              difficulté adaptative, XP, combos, coffres, badges
    ├── engine.ts            choix des questions, enregistrement des réponses, série
    ├── leaderboard.ts       Supabase (anonyme, synchro hors ligne)
    ├── components/          QuestionView (6 types), toasts
    └── screens/             Accueil, Session, Stats, Classement, Réglages
```
