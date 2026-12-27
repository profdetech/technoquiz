# Cahier des charges — Quiz Classe (V1)

## 1. Contexte & objectifs
- **Objectif** : application web de quiz interactive en **groupe classe piloté par le professeur**.
- **Hébergement** : statique et gratuit via **GitHub Pages** (`HTML/CSS/JS` natif, ES Modules, sans serveur dédié ni build).
- **Banques de questions** : fichiers `.json` versionnés dans le dépôt GitHub, catalogués par `data/manifest.json`.
- **Gratuité** : conçu pour fonctionner intégralement sur le plan **Firebase Spark** (sans Cloud Functions, sans carte bancaire).
- **Écrans** :
  - **Écran Professeur** : pilotage en mode **plein écran** adapté au vidéoprojecteur (PIN géant, progression, révélation, podium).
  - **Écran Élève** : autonome et complet (énoncé, média/image avec zoom, timer, propositions) pour jouer sur ordinateur loin du vidéoprojecteur.

---

## 2. Périmètre strict V1
**Inclus en V1 :**
- Connexion Google via Firebase Auth (compte professeur vs comptes élèves du domaine établissement).
- Aucun nom de domaine scolaire ni email professeur affiché en clair dans le HTML/JS public.
- Assemblage **multi-JSON** avec tirage aléatoire (par quota ou pool global) et snapshot figé en session.
- 8 types de questions extensibles via le champ `type` dans le JSON.
- **11 modes de jeu** configurables avant le lancement.
- Calcul des scores gratuit côté client/prof + synchronisation temps réel précise (`serverTimestamp` + `performance.now()`).
- Anti-triche **niveau 1** (`firestore.rules`, création unique des réponses, fenêtre temporelle, mélange).
- Reconnexion transparente (F5 / micro-coupure), gestion des retardataires, déblocage prof, départage des égalités, accessibilité clavier/médias, modération des pseudos, garde-fou JSON + anti-cache GitHub.

**Hors périmètre V1 :**
- Export CSV des résultats.
- Cloud Functions / serveur backend.
- Détection de perte de focus (`visibilitychange`) et obfuscation/hash des corrigés JSON.

---

## 3. Authentification, rôles & modération
- **Authentification** : Firebase Authentication (`GoogleAuthProvider`).
- **Confidentialité côté dépôt** : aucun domaine scolaire ni adresse professeur codés en dur dans les pages HTML/JS. Les libellés restent neutres (*« Connexion avec votre compte établissement »*).
- **Rôle Professeur** : réservé au compte Google professeur (contrôlé dans `firestore.rules`).
- **Rôle Élève** : restreint aux comptes Google vérifiés du domaine scolaire (contrôlé dans `firestore.rules`).
- **Entrée en session** :
  - **Code PIN** (4 à 6 caractères/chiffres) + **Pseudo (1 à 10 caractères max)**.
  - Normalisation automatique (suppression des espaces multiples/caractères invisibles) et unicité dans la session.
  - L'email de l'élève reste **invisible au vidéoprojecteur** mais consultable discrètement côté prof (infobulle/panneau modération) pour identifier un pseudo inapproprié.
  - Bouton **Expulser** disponible côté prof dans le lobby et en cours de partie.

---

## 4. Gestion des banques de questions (Multi-JSON)
- **Catalogue `data/manifest.json`** : référence chaque banque avec un `id` unique (`bankId`), `title`, `level`, `file`, `count`.
- **Chargement** : `Promise.allSettled` avec anti-cache (`?v=${Date.now()}` ou `cache: 'no-store'`). Si une banque JSON a une erreur de syntaxe, afficher une alerte claire sans bloquer les autres.
- **Identifiants uniques sans collision** : composite `${bankId}:${question.id}`.
- **Résolution des médias** : les chemins relatifs (`images/schema.svg`) sont résolus par rapport au dossier de la banque lors de l'assemblage.
- **Stratégies de tirage au sort** :
  1. **Par banque (quota)** : filtrage optionnel (difficulté/tag) → mélange (*Fisher-Yates*) → `N` questions par banque.
  2. **Pool global** : fusion des banques cochées → mélange → `N` questions.
  3. Options : *Mélanger l'ordre final* et *Mélanger les propositions QCM*.
- **Snapshot figé** : au clic sur *Créer la session*, le tableau `selectedQuestions` est écrit **une seule fois** dans `sessions/{pin}`. Tous les élèves jouent exactement les mêmes questions, même si le dépôt GitHub est modifié pendant le cours.

### Types de questions supportés
1. `qcm_single` : QCM à 1 bonne réponse (2 à 6 choix).
2. `qcm_multi` : QCM à choix multiples (tout ou rien ou partiel).
3. `true_false` : Vrai / Faux.
4. `short_text` : texte court (insensible à la casse/accents, liste de réponses acceptées).
5. `numeric` : valeur numérique avec **tolérance** (`valeur ± tolérance` + unité optionnelle).
6. `ordering` : remise en ordre d'éléments.
7. `matching` : appariement de paires.
8. `fill_blank` : texte à trous.
- *Champs transversaux* : `media` (image/SVG), `timerSec`, `points`, `difficulty`, `tags`, `explanation`.

---

## 5. Modes de jeu (11 modes)
1. **Normal (type Kahoot)** : `base * (0.5 + 0.5 * speedFactor)`.
2. **Bonus rapidité pur** : `base * speedFactor`.
3. **Mort subite** : 1 erreur = éliminé (option : continuer en entraînement sans points).
4. **Mode 3 vies** : 3 cœurs au départ, -1 par erreur/hors délai (option : continuer en entraînement).
5. **Mode Pari** : l'élève mise une part de ses points (`+mise` si bon, `-mise` si faux, borné à `>= 0`).
6. **Combo / Série (Streak)** : multiplicateur progressif (`1 + min(streak, 6) * 0.15`), remis à `x1` sur erreur.
7. **Défi du Précis (Zéro vitesse)** : exactitude pure + scores partiels sur multi/ordre/appariement.
8. **All-in / Question Boss** : dernière question (ou périodique) en `x2` ou `x3`.
9. **Élimination douce / Remontada** : tout le monde joue jusqu'au bout + badges finaux (meilleure progression, meilleur combo, plus rapide).
10. **Mode Équipe** : 2 à 4 équipes, score d'équipe calculé sur la **moyenne** des membres.
11. **Hybride Série + Vitesse** : `(base * (0.6 + 0.4 * speedFactor)) * streakMult`.

*Départage des égalités* : temps moyen de réponse le plus bas.

---

## 6. Architecture Firestore (Plan Spark gratuit)
```text
sessions/{pin}
  - ownerUid, status ('lobby'|'question'|'reveal'|'finished')
  - gameMode, modeConfig { allowLateJoin, allowPracticeAfterOut, shuffleAnswers, startingLives }
  - currentIndex, timerSec, questionStartedAt (serverTimestamp)
  - selectedQuestions [ ...snapshot figé... ]

sessions/{pin}/players/{uid}
  - pseudo (1..10 car.), email (prof uniquement), team
  - score, lives, streak, eliminated, avgResponseMs, joinedAt

sessions/{pin}/answers/{questionIndex}_{uid}
  - uid, questionIndex, value, clientElapsedMs, betAmount
  - submittedAt (serverTimestamp)
```

### Synchronisation & rapidité
- Un unique listener `onSnapshot` sur `sessions/{pin}` pilote la transition `lobby → question → reveal → finished`.
- Dès le rendu effectif de la question (après chargement éventuel de l'image), le client démarre `performance.now()` et envoie `clientElapsedMs` + `submittedAt: serverTimestamp()`.
- **Stratégie quotas Spark** :
  - Le prof n'écoute que les réponses de la **question courante** (`where('questionIndex', '==', currentIndex)`).
  - Aucune écriture Firestore à chaque tick de timer (le compte à rebours est 100 % local).
  - Au passage en `reveal`, le prof calcule les points via `js/scoring.js` et met à jour les joueurs en `writeBatch`.
  - **Seuil de grâce** (150–300 ms) pour absorber la latence Wi-Fi de la salle.

### Rôle de `firestore.rules` (Anti-triche niveau 1)
- Bloque tout accès non authentifié ou non vérifié.
- Restreint la création/modification de `sessions` et la mise à jour des scores au seul compte professeur.
- Restreint les joueurs au domaine établissement autorisé et au `pseudo` de 1 à 10 caractères.
- Empêche un élève de modifier son propre score/vies.
- Impose **`create` uniquement** sur `answers/{questionIndex}_{uid}` (pas d'`update`/`delete`) et uniquement quand `status == 'question'`.

---

## 7. Robustesse classe & UX
- **Mode plein écran prof** (`Fullscreen API`) + raccourcis clavier (`Espace`/`→` pour avancer, `F` pour plein écran).
- **Reconnexion transparente** : sauvegarde `pin` et `pseudo` dans `sessionStorage`. Si `F5` / coupure réseau, reprise directe à la question en cours sans perdre le score ni les vies.
- **Politique retardataires** : interrupteur prof *Autoriser l'arrivée en cours de partie* (démarrage à la question suivante, score `0`).
- **Déblocage prof** : bouton *Forcer la clôture* de la question à tout moment (si un poste est bloqué) + choix clôture auto ou manuelle quand le timer atteint `0`.
- **Accessibilité** : zoom au clic (*lightbox*) sur les images/SVG élèves, validation par touche `Entrée`, bouton *Valider* désactivé instantanément après clic.

---

## 8. Structure du dépôt GitHub
```text
/
├── index.html             # Connexion Google + redirection prof / élève
├── prof.html              # Pilotage prof, assemblage multi-JSON, plein écran
├── eleve.html             # Interface joueur élève autonome
├── css/
│   └── style.css          # Thème responsive, lisibilité vidéoprojecteur
├── js/
│   ├── firebase-config.js # Config publique Firebase
│   ├── auth.js            # Google Auth (sans domaine en clair)
│   ├── bank-loader.js     # manifest.json + multi-JSON + snapshot
│   ├── scoring.js         # Fonction unique des 11 modes de jeu
│   ├── prof.js            # Logique temps réel prof + writeBatch
│   └── eleve.js           # Logique temps réel élève + rendus par type
├── data/
│   ├── manifest.json      # Catalogue des banques
│   ├── exemple-quiz.json  # Modèle couvrant tous les types
│   └── images/            # Médias SVG/PNG
└── firestore.rules        # Règles de sécurité Firestore (Spark)
```
