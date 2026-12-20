# ACCAD TRACE PRO — applications (GitHub Pages)

Sept espaces installables, un seul hébergement :

| Dossier | Usage |
|---|---|
| `paiement-amicongo`, `paiement-jokas`, `paiement-hors-entrepot`, `paiement-guichet` | encaissement, reçu 58 mm, historique, contrôle interne, dépôt de caisse |
| `verification-kasindi`, `verification-cinq` | vérification officielle des reçus (scan QR ou numéro) |
| `dashboard` | supervision et administration (comptes ADM uniquement) |

## Publication
Importer le contenu de ce dossier à la racine du dépôt → Settings → Pages → branche `main`, dossier `/ (root)`.

## Organisation
- `shared/` : code commun (`api.js`, `session.js`, `payment.js`, `verification.js`, reçu, scanner, styles). **Une seule copie.**
- Les `index.html`, `manifest.json` et `sw.js` des six espaces spécialisés sont **générés** : modifier `tools/build-pages.js` puis `node tools/build-pages.js`.
- Adresse de l'API : `shared/config.js` (publique, ce n'est pas un secret).

## Sécurité
Aucun secret dans ce dépôt. La session est un jeton de 12 h : le code de l'agent n'est envoyé qu'à la connexion et n'est jamais stocké.
