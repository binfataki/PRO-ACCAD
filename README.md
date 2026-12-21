# ACCAD TRACE PRO — PWA

Ces quatre dossiers sont les PWA propres au nouveau système ACCAD TRACE PRO.
Ils ne dépendent pas des anciens projets présents dans `CENTRAL_ACCAD`.

## Applications installables

### Paiement — 4 PWA séparées

- `paiement-amicongo/` : limité au site `617B001` ;
- `paiement-jokas/` : limité au site `617B002` ;
- `paiement-hors-entrepot/` : limité au site `617B000` ;
- `paiement-guichet/` : guichet général, non limité à un seul site.

Chaque PWA de paiement crée le reçu QR après confirmation et envoie l’identifiant du site à l’API.

Amicongo et Jokas disposent en plus d’un contrôle interne : le QR peut être scanné sur place pour vérifier localement un reçu payé au guichet ou sur un autre site. Ce contrôle ne crée pas de ligne dans `VERIFICATIONS` et n’envoie aucun événement de vérification au serveur.

### Vérification — 2 PWA séparées

- `verification-kasindi/` : lieu imposé à `KASINDI` ;
- `verification-cinq/` : lieu imposé à `CINQ`.

### Supervision — 1 dashboard

- `dashboard/` : consultation globale des données. Il ne reçoit pas de service worker actif et ne conserve pas de cache applicatif.

Chaque application possède son propre manifeste. Les PWA paiement, reçu et vérification peuvent fonctionner avec leur copie locale. Le dashboard ne reçoit volontairement aucun service worker et ne conserve donc pas de cache applicatif.

Les dossiers génériques `paiement/`, `recu/` et `verification/` servent uniquement de modèles internes ; les dossiers à publier sont les sept dossiers nommés ci-dessus.

## Configuration

Renseigner l’URL de déploiement de l’API ACCAD TRACE PRO dans `shared/config.js` :

```js
apiUrl: 'URL_DE_DEPLOIEMENT_DE_API_CODE_GS'
```

Les quatre PWA utilisent le même contrat : `sync`, `payment.create` et `verification.create`.

## Publication

Publier le dossier `pwa/` comme racine du dépôt GitHub Pages. Il s’agit d’un seul hébergement contenant les sept espaces. La page racine `index.html` sert de portail de sélection ; chaque sous-dossier reste une PWA installable séparément.

Les adresses internes seront :

```text
/paiement-amicongo/
/paiement-jokas/
/paiement-hors-entrepot/
/paiement-guichet/
/verification-kasindi/
/verification-cinq/
/dashboard/
```
