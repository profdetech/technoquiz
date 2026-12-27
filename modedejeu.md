# Mode de jeu et scoring — Quiz Classe V1

Ce document décrit le fonctionnement global de l'application et le détail du calcul des scores par mode de jeu.


## 1. Scoring

Le calcul des scores est centralisé dans `js/scoring.js` : fonction `computeScoreUpdate({ mode, question, answer, player, modeConfig })`.

### 2.1 Entrées communes

- `basePoints` : `question.points` (défaut 1000)
- `speedFactor` : `1 − elapsed/duration`, borné entre 0 et 1, avec un seuil de grâce `graceMs` (défaut 250 ms) pour absorber la latence Wi-Fi
- `accuracy` : proportion de bonnes parties (1 pour un QCM simple, partiel pour `qcm_multi`/`ordering`/`matching`)
- `streak` : série de bonnes réponses consécutives, multiplicateur `1 + min(streak, 6) * 0.15`

### 1.2 Les 11 modes de jeu

| # | Mode | Formule / règle |
|---|------|-----------------|
| 1 | **Normal** (type Kahoot) | `base × (0.5 + 0.5 × speedFactor)` si bonne réponse, sinon 0 |
| 2 | **Speed** (bonus rapidité pur) | `base × speedFactor` si bonne réponse, sinon 0 |
| 3 | **Sudden death** (mort subite) | Bonne réponse : `base × (0.7 + 0.3 × speedFactor)`. Mauvaise réponse : 0 vie, éliminé |
| 4 | **3 vies** | Bonne réponse : `base × (0.7 + 0.3 × speedFactor)`. Mauvaise réponse : −1 vie, éliminé à 0 vie |
| 5 | **Pari (bet)** | L'élève mise une part de ses points. Bonne réponse : `+mise`. Mauvaise : `−mise` (borné à ≥ 0) |
| 6 | **Combo (streak)** | `base × streakMult` si bonne réponse, sinon 0 ; streak remis à 0 sur erreur |
| 7 | **Précis (zero vitesse)** | `base × accuracy` (vitesse ignorée, exactitude pure) |
| 8 | **Boss** (all-in / question boss) | Dernière question (ou périodique selon `bossEveryN`) : `base × (0.5 + 0.5 × speedFactor) × bossMultiplier` (défaut ×2) si bonne réponse |
| 9 | **Comeback** (élimination douce / remontada) | Bonne réponse : `base × (0.5 + 0.5 × speedFactor) × 1.25` si score = 0, sinon ×1. Mauvaise : 0 |
| 10 | **Équipe** | Score individuel comme le mode normal ; classement d'équipe sur la **moyenne** des scores des membres |
| 11 | **Hybride série + vitesse** | `base × (0.6 + 0.4 × speedFactor) × streakMult` si bonne réponse |

### 1.3 Détail par type de question

La fonction `evaluateQuestion(question, submittedValue)` détermine `isCorrect` et `accuracy` :

- **qcm_single** : exact si l'index choisi correspond à `question.answer`.
- **true_false** : exact si la valeur booléenne correspond.
- **qcm_multi** : exact si l'ensemble des choix cochés correspond exactement aux bonnes réponses ; accuracy partielle `(hits − wrong) / nbAttendu`.
- **short_text / fill_blank** : normalisation (suppression accents, casse, espaces multiples) puis comparaison avec `acceptedAnswers`.
- **numeric** : exact si `|valeur − réponse| ≤ tolerance`.
- **ordering** : exact si l'ordre correspond ; accuracy = nombre de positions bien placées / total.
- **matching** : exact si toutes les paires `left:right` correspondent ; accuracy = paires justes / total.

### 1.4 Mise à jour du joueur

À chaque révélation, `computeScoreUpdate` retourne :

| Champ | Signification |
|-------|---------------|
| `score` | Score cumulé (jamais négatif, `Math.max(0, prevScore + pointsDelta)`) |
| `lives` | Vies restantes (modes 3 vies / sudden death) |
| `streak` | Série en cours (0 après une erreur) |
| `eliminated` | Joueur éliminé ou non |
| `answersCount` | Nombre de questions répondues |
| `avgResponseMs | Temps moyen de réponse (départage des égalités) |

### 1.5 Classement

- **Individuel** : tri par `éliminé` (non éliminés d'abord), puis `score` décroissant, puis `avgResponseMs` croissant.
- **Équipes** : score d'équipe = moyenne des scores des membres ; tri par moyenne décroissante, puis temps moyen croissant.

### 1.6 Cas particuliers

- Joueur éliminé sans `allowPracticeAfterOut` : `pointsDelta = 0`, score gelé, streak remis à 0.
- Joueur éliminé avec entraînement autorisé : il continue à répondre mais `pointsDelta = 0`.
- Pas de réponse dans le délai : considéré comme une mauvaise réponse (speedFactor = 0, isCorrect = false).


