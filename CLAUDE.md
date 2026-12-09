# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Jeu de rôle roguelite façon D&D en 3D low-poly (Vite + three.js + Firebase), entièrement en français : textes du jeu,
commentaires et messages de commit. Le `README.md` décrit en détail les règles, le pipeline Blender et les mesures de performance.

## Commandes

```powershell
npm run dev          # http://localhost:5173 ; sans .env.local, tout tourne en mode local (localStorage)
npm test             # node --test tests/engine.test.js (moteurs des deux modes, runs simulés)
npm run e2e          # compile en mode « e2e » (.env.e2e, sans Firebase) dans dist-e2e/, joue le parcours dans Edge/Chrome
npm run check        # test + e2e : à lancer avant chaque déploiement
npm run simulate     # équilibrage du mode crawler (bot sur des centaines de runs)
npm run build        # dist/
npx firebase deploy --only hosting
```

- Pour lancer un seul test : `node --test --test-name-pattern="Maître du donjon" tests/engine.test.js`.
- L'e2e tourne dans un contexte de téléphone en paysage (844×390, tactile). Il échoue au moindre écran bloqué ou à la moindre erreur dans la console.
- Autres outils, à lancer avec `node tools/…` :
  - `scenery.mjs` : captures et statistiques de rendu par biome, sur mobile et sur ordinateur ;
  - `thumbs.mjs` : vignettes du mode Maître du donjon dans `public/icons/dm/`.
- Paramètres d'URL :
  - `?fps` affiche images/s, appels de dessin, triangles et lumières ;
  - `?turbo` (Maître du donjon) résout chaque nuit en quelques images, sans effets, et expose `window.__dm` en lecture seule pour le bot de test.

## Architecture

Deux jeux partagent le même compte joueur, le même backend et les mêmes modèles 3D. Après la connexion, l'écran
`modes` (`renderModes` dans `src/ui/menu.js`) propose l'un ou l'autre.

**Donjon crawler** (mode principal, solo ou multijoueur) :
- `src/core/engine.js` contient les règles pures, sans DOM ni réseau ; le contenu vient de `src/data/*.js`.
- L'aléatoire est déterministe : `Rng` à graine, à partir de la graine du run, de la salle et du tour.
- Multijoueur : l'état d'un salon est un seul objet. Chaque joueur n'écrit que ses propres champs (classe, vote, prêt). **L'hôte fait autorité** : lui seul appelle `resolveChoice()` / `advance()` et écrit l'état `game` ; les autres clients se contentent de l'afficher.
- `src/main.js` est le contrôleur :
  - `app.screen` choisit l'écran ;
  - un objet `actions` est appelé par délégation d'événements sur les attributs `data-action` ;
  - il gère aussi la boucle de l'hôte et la sauvegarde du profil.
- `src/ui/*.js` renvoie des gabarits HTML sous forme de chaînes, un fichier par écran ; `views.js` les réexporte.

**Maître du donjon** (`src/dm/`) : un jeu de défense de donjon autonome, ouvert par `openDungeonMaster(ctx)`.
- `data.js` : cartes (monstres, pièges, objets), héros des vagues et leurs compagnons (`HERO_PETS`), déblocages, difficultés (`DIFFS`).
- `engine.js` :
  - la partie : nuits, boutique, fusions (3 cartes identiques donnent ★+1), Cœur ;
  - l'assaut : une simulation **déterministe à pas fixe** (`DT = 0.1`, `stepAssault`). Même graine, même assaut, ce qui rend possibles les replays et les **raids** (on attaque les donjons publiés par les autres joueurs).
- `game.js` : le contrôleur du mode. Il a son propre écran, gère ses boutons `data-act` et fait avancer la simulation dans `lair.onFrame`.
- `ui.js` : les gabarits HTML du mode.
- Les changements d'équilibrage se vérifient dans `tests/engine.test.js`.

**Backend** (`src/net/index.js`) : il choisit `firebase.js` si `.env.local` configure Firebase, sinon `local.js`, qui offre la même
interface en localStorage et permet le multijoueur entre onglets. Les données en ligne :
- Firebase Auth : comptes anonymes, liables à un compte Google ;
- Realtime Database : salons ;
- Firestore : profils, classement, donjons publiés pour les raids ;
- les règles de sécurité sont dans `database.rules.json` et `firestore.rules`.

**Scènes three.js** (`src/scene/`) :
- `dungeon.js` : le donjon du crawler ;
- `lair.js` : le repaire du Maître du donjon, vu en coupe ;
- `kit.js` : charge les `.glb` de `public/models/` et fusionne les maillages ; s'il échoue, la scène retombe sur des formes simples ;
- `anim.js` : animations décrites comme des données (pièces rigides articulées `<modèle>__<articulation>`) ;
- `fx.js` et `ambience.js` : effets visuels et ambiance.

Les modèles sont construits dans `blender/*.blend` (scripts dans `blender/scripts/`) et exportés en `.glb`, avec un nœud nommé
par pièce. Le README détaille les conventions d'export.

## Contraintes à respecter

- **Mobile d'abord.** Le jeu est surtout joué sur téléphone en paysage :
  - rendu limité à 30 i/s dans le donjon et 40 i/s dans le repaire (`FRAME_MS`) ;
  - sur écran tactile : pas d'ombres ni d'antialias, et une résolution adaptative ;
  - un petit pool fixe de vraies lumières, les autres étant virtuelles (`FakeLight`) ;
  - n'ajoutez pas de vraies lumières, et mesurez les appels de dessin et les triangles (`?fps` ou `tools/scenery.mjs`) avant et après un changement visuel.
- Les fichiers source contiennent des fins de ligne CRLF : préservez-les quand vous les modifiez par script.
- Les fichiers `blender/*.blend` et `*.blend1` sont souvent modifiés par l'utilisateur en dehors de vos tâches : ne les commitez pas sauf demande explicite.
- Ne poussez pas et ne déployez pas sans l'accord explicite de l'utilisateur, demandé à chaque fois.
