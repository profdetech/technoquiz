# Règles projet Quiz Classe V1
- Stack : HTML/CSS/JS natif (ES Modules), zéro bundler, zéro framework, hébergé sur GitHub Pages.
- Backend : Firebase Auth (Google) + Cloud Firestore plan Spark (GRATUIT). Interdit d'ajouter Cloud Functions.
- Périmètre strict V1 : PAS d'export CSV, PAS de détection visibilitychange, PAS d'obfuscation JSON.
- Domaines : prof = email exact dans firebase-config.js ; élèves = domaine scolaire (ex: `@moncollege.fr`) dans `firestore.rules`.
- Toujours limiter les lectures/écritures Firestore (onSnapshot ciblé, writeBatch au reveal, timer local).
- Code clair, commenté en français, découpé dans js/ selon CAHIER_DES_CHARGES.md.