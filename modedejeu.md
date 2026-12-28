# Modes de jeu — Quiz Classe V1

Ce document résume simplement les **16 modes de jeu** disponibles lors de la préparation d'une session professeur.

| # | Mode | Id technique | Principe simple | Paramètres réglables |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Normal** | `normal` | Bonne réponse = base + bonus vitesse. Mauvaise réponse = 0 pt. | Répartition Base / Vitesse (défaut 50% / 50%) |
| 2 | **Rapidité** | `speed` | Seule la vitesse compte (0% base / 100% vitesse). | — |
| 3 | **Mort subite** | `sudden_death` | 1 erreur ou non-réponse = élimination immédiate. | Vies (défaut 1), Base / Vitesse |
| 4 | **Mode 3 vies** | `three_lives` | -1 vie par erreur ou non-réponse. Éliminé à 0 vie. | Vies (défaut 3), Base / Vitesse |
| 5 | **Mode Pari** | `bet` | L'élève mise une partie de ses points : +mise si juste, -mise si faux. | Capital de départ (défaut 1 000 pts) |
| 6 | **Combo / Série** | `combo` | Chaque bonne réponse de suite augmente le bonus (+15%). Erreur = retour à 0. | Plafond de série (défaut 6) |
| 7 | **Précision** | `precision` | Zéro bonus vitesse. Points partiels possibles (ex. QCM multi). | — |
| 8 | **Boss** | `boss` | La dernière question vaut beaucoup plus cher. | Multiplicateur Boss (défaut ×2), Base / Vitesse |
| 9 | **Remontada** | `comeback` | Un élève à 0 pt reçoit un bonus ×1,25 pour revenir dans la partie. | Base / Vitesse |
| 10 | **Équipe** | `team` | Classement par moyenne d'équipe affiché à chaque question et à la fin. | Nombre d'équipes (2 à 4), Base / Vitesse |
| 11 | **Hybride** | `hybrid_streak_speed` | Combine le bonus de vitesse et le bonus de série. | Plafond de série (défaut 6), Base / Vitesse |
| 12 | **Survie** | `survival` | Comme 3 vies, éliminé à 0 vie (mode entraînement possible). | Vies (défaut 3), Base / Vitesse |
| 13 | **Sprint Blitz** | `sprint_blitz` | Timer plus court et gros bonus de vitesse. | Réduction timer (défaut 40%), Base / Vitesse |
| 14 | **Quitte ou double** | `double_or_nothing` | Sur les **2 dernières questions** : juste = `2 × points`, faux = `score ÷ 2`. | Base / Vitesse (questions précédentes) |
| 15 | **Cagnotte / Q** | `question_pool` | Chaque question vaut `question.points`, partagés entre les `k` bonnes réponses. | — |
| 16 | **Cagnotte globale** | `session_pool` | Une cagnotte totale est répartie selon la difficulté (`facile=1`, `moyen=1.5`, `difficile=2`), puis partagée entre les bonnes réponses. | Cagnotte globale (défaut 20 000 pts) |

## Règles communes
- **Classement** : trié par joueurs non éliminés, score décroissant, temps total croissant, série décroissante, puis pseudo.
- **Égalités** : deux joueurs ex-æquo partagent le même rang et la place suivante est sautée (`1, 1, 3`).
- **Thèmes visuels** : le thème (`voxel_craft` par défaut) est indépendant du mode de jeu.
