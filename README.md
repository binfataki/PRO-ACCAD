# ACCAD TRACE PRO — PWA

Dossier prêt pour GitHub Pages.

## Publication

1. Importer tout le contenu de ce dossier à la racine d’un dépôt GitHub.
2. Dans **Settings → Pages**, choisir **Deploy from a branch**, branche `main`, dossier `/ (root)`.
3. Ouvrir l’URL GitHub Pages du dépôt.

L’application centrale est `index.html`. Les espaces sont accessibles depuis cette même adresse : paiement, reçu, vérification et dashboard.

## Sécurité

Ce dépôt ne contient aucun `.env`, aucun jeton administrateur et aucun secret HMAC. Les secrets restent configurés dans les propriétés privées du service Apps Script.

L’URL du service Apps Script présente dans `shared/config.js` est une adresse publique de service, pas un secret d’authentification.
