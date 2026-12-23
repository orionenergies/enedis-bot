# enedis-bot

Bot Playwright déclenché par **Make** pour déposer une demande de raccordement Enedis. Même contrat que [inpi-bot](https://github.com/orionenergies/inpi-bot) : une requête **POST** vers **Google Cloud Run en France** (`europe-west9`, Paris), dont le body porte une `instruction` et tous les arguments du traitement.

Le compte Enedis est partagé : le service tourne avec `--concurrency 1` et `--max-instances 1`.

## Contrat HTTP

| Méthode | Chemin | Usage |
|---------|--------|--------|
| `GET` | `/`, `/health`, `/healthz` | Healthcheck (public) |
| `POST` | `/` ou `/run` | Exécution (header `x-api-key` en production) |

Instructions acceptées (après trim / lower) : **`demand`**.

`plant.projectType` : **`Construction`**, **`Rénovation`** ou **`Batterie`** (casse et accents ignorés).

En production, Make envoie le header `x-api-key` (secret Secret Manager partagé `api-key`, le même que `orion-bot-enedis` et consuel). Hors production, sans `API_KEY`, le contrôle est désactivé.

Timeout Cloud Run : **900 s**. Prévoir un timeout Make au moins aussi long.

### Body `demand`

Une requête = un dossier. Champs obligatoires : `instruction`, `spv`, `plant` (dont `plant.authorization`) — voir [`examples/demand.sample.json`](examples/demand.sample.json). Optionnels : `stopBeforeValidate` (boolean, smoke UI : stop avant le clic Valider), `plant.owners` (→ `batimentProprietaire`, max 40 car.), `plant.powerComment` (→ `InformationsComplementairesProd`, 3 à 1000 car.), `plant.batteryInverter` (si présent : **tous** ses attributs requis, y compris `e4Form` / `t1Form`), `plant.powerLimitingDocument`, `plant.ownershipDocument`, `otherPlants` (alias `otherPlant`).

`plant.offerReference` alimente `NumeroLaureatAos`.

**Documents (étape Documents)** :
- `authorization` → Documents administratifs (`DocumentsAdministratifs0`)
- `ownershipDocument`, `batteryInverter.t1Form`, `batteryInverter.e4Form` → Autres documents (`AutresDocuments0…`)

Le bot attend la confirmation serveur de chaque upload (`HandleUpload`) avant de passer au champ suivant.

Le brouillon Enedis contient déjà **1** ligne/slot pour Onduleurs (`UniteProd`) et Autres documents : nombre de clics « Ajouter » = **total − 1**.

Autres installations (`CoupleAffaireContrat` / `NumeroAffaire{i}`) : avant les ajouts, le bot lit le **dernier index** déjà présent (ex. `NumeroAffaire3` → 3). L’index max final doit être `otherPlants.names.length - 1` ; nombre de clics = `max(0, cible − dernierIndex)`.

Blocs détail onduleur (`Onduleur-add`) : total attendu = `inverters.length` (+1 si `batteryInverter`) ; on n’ajoute que le **delta** par rapport aux blocs déjà présents dans le brouillon (un template réutilisé peut en avoir plusieurs).

Chaque onduleur (et `batteryInverter`) porte `power` (puissance nominale), `voltage`, `xImpedance` et `rImpedance`. Ces trois dernières alimentent le formulaire ; il n’y a plus de valeur figée.

Puissances / effectifs onduleurs : `invertersPower`, `maxInvertingPower`, `invertersNumber` (anciens noms `convertersPower` / `maxConvertingPower` / `convertersNumber` encore acceptés en entrée).

`otherPlants.names` : un **tableau de chaînes**, une entrée par champ `NumeroAffaire` de l’étape Construction. La zone de texte Production (`RefAutresDemandes`, 255 caractères) est la jointure de ce tableau par `, `. Une chaîne `"A,B,C"` est aussi acceptée et découpée sur les virgules. Le tableau est le format à utiliser dans Make : un nom qui contient une virgule resterait entier.

`otherPlants.power` : puissance Q déclarée à l’étape Construction (radio « Oui » puis champ `input.puissance-q`).

```json
{
  "instruction": "demand",
  "stopBeforeValidate": true,
  "spv": { "spvName": "…", "spvNumber": "12345678900015", "spvKbis": "https://…", "spvMandate": "https://…" },
  "plant": { "name": "…", "address": "12 rue de la Paix, 75002 Paris", "gps": "48.8566, 2.3522" }
}
```

- **Adresse** : `"rue, code postal commune"` — la commune du formulaire est recherchée **par le nom de commune seul** (sans le code postal). **Ne pas** remplir code postal ni code INSEE : la sélection de la commune les met à jour.
- Smoke UI : `"stopBeforeValidate": true` (ou env `STOP_BEFORE_VALIDATE=true` en CLI) atteint le bouton **Valider** (Échéance) sans cliquer
- **GPS** : `"latitude, longitude"` (décimal)
- **Coordonnées** : 4 points. Format Make : `lat` / `lon` avec `deg`, `min`, `sec`, `dir`. Le format plat `xx`, `yy`, `zz`, `direction`, `lonXx`… reste accepté.
- **Documents** : un seul lien `http(s)` par champ (`spvKbis`, `spvMandate`, `offerDocument`, `electricScheme`, `situationMap`, `map`, manuels onduleurs, etc.). Plusieurs URLs collées → erreur de validation.
- **Bridage** : si `powerLimitingDocument` est fourni, le bot coche « Oui, par bridage dynamique » puis upload l’attestation.
- **SIREN** : les 9 premiers chiffres de `spv.spvNumber` et de `plant.companyNumber` doivent être identiques. Sinon la requête est refusée avant le navigateur. Une virgule finale sur le numéro est ignorée.

Réponse succès :

```json
{
  "status": "ok",
  "finalUrl": "https://…",
  "parsed": { "street": "…", "postalCode": "…", "city": "…", "latitude": 0, "longitude": 0 },
  "validation": {
    "submitted": false,
    "ok": true,
    "reachedSynthese": false,
    "invalidSteps": [],
    "steps": [{ "name": "Coordonnées", "ok": true }],
    "messages": []
  },
  "demandePdfUrl": null,
  "referenceEnedis": ""
}
```

`validation` reprend le fil d’Ariane Enedis : une étape `invalid` (icône rouge) est listée dans `invalidSteps`. `submitted` est `false` si `stopBeforeValidate`. Si `stopBeforeValidate` est `false`, après Valider le bot lit le lien PDF de la demande (`demandePdfUrl`), clique **Suivant**, puis **Transmettre ma demande**. `reachedSynthese` est `true` quand Enedis affiche « Demande de raccordement prise en compte ». Si Enedis change de page pendant cette confirmation, le bot attend la nouvelle page au lieu d’échouer. `demandePdfUrl` est `null` si `stopBeforeValidate` ou si l’écran PDF n’apparaît pas.

Après la validation, le bot revient au suivi de dossier et lit la colonne **Référence Enedis** (`referenceEnedis`, ex. `RAC-PCH-26-007152`). Si cette référence n’est pas disponible dans la seconde qui suit l’ouverture du suivi, le script s’arrête et la réponse HTTP reste **200** avec `referenceEnedis` vide.

Erreur de validation (HTTP 400) ou d'exécution (HTTP 500) :

```json
{ "status": "error", "error": "…", "url": "https://…", "screenshotBase64": "…" }
```

`screenshotBase64` est inclus si `RETURN_SCREENSHOT` est activé (défaut : `true`).

## Secrets Cloud Run

Les valeurs ne sont **pas** dans le dépôt. Elles restent dans Secret Manager (projet `orion-bots`) et sont montées sur le service `enedis-bot` à Paris :

| Variable Cloud Run | Secret Manager | Rôle |
|--------------------|----------------|------|
| `ENEDIS_USERNAME` | `enedis-username` | Email de connexion (`#user-mail`, ancien `#UserName`) |
| `ENEDIS_PASSWORD` | `enedis-password` | Mot de passe (`#Password`) |
| `API_KEY` | `api-key` | Header `x-api-key` (secret partagé, jamais écrasé par ce script) |

### Session cookie (Playwright `storageState`)

Entre deux runs, le bot tente de réutiliser les cookies de connexion :

1. Charge `ENEDIS_SESSION_PATH` s’il existe (défaut local : `.tmp/enedis-session.json`, prod : `/tmp/enedis-session.json`)
2. Si la session est valide → skip du formulaire login
3. Sinon → login avec `ENEDIS_USERNAME` / `ENEDIS_PASSWORD`
4. Après une auth réussie, le fichier est **écrasé** avec le nouvel état

Sur Cloud Run le disque est éphémère : la session aide surtout entre requêtes sur la même instance chaude, sauf si vous montez un volume persistant sur `ENEDIS_SESSION_PATH`.

Ce sont les secrets déjà utilisés par le service historique `orion-bot-enedis` (`europe-west1`). Le déploiement les **référence** (`:latest`) sur le nouveau service ; il ne les recopie pas dans l'image ni dans git. `orion-bot-enedis` n'est pas modifié.

Alternative locale, comme inpi-bot : fichier `credentials.enc` (AES-256-GCM) + `CREDENTIALS_KEY`. Les deux fichiers sont gitignorés.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# coller le résultat dans CREDENTIALS_KEY
npm run encrypt-credentials -- --username='email@example.com' --password='…'
```

## Déploiement

```bash
export GCP_PROJECT=orion-bots
export GCP_REGION=europe-west9   # Paris, défaut
npm run deploy:cloudrun
```

Le script active Cloud Run / Cloud Build / Artifact Registry / Secret Manager, vérifie que `enedis-username`, `enedis-password` et `api-key` existent, donne au compte de service d'exécution le rôle `secretmanager.secretAccessor`, puis déploie.

Mise à jour du script **sans toucher aux secrets** :

```bash
export GCP_PROJECT=orion-bots
./scripts/deploy-cloud-run.sh --preserve-env
```

Rotation des identifiants (nouvelle version Secret Manager, valeur lue depuis l'environnement, jamais affichée) :

```bash
export ENEDIS_USERNAME='…' ENEDIS_PASSWORD='…'
./scripts/deploy-cloud-run.sh
```

IP de sortie fixe (Cloud NAT, Paris), si une allowlist Enedis l'exige :

```bash
export GCP_PROJECT=orion-bots GCP_REGION=europe-west9 STATIC_EGRESS_IP=true
./scripts/deploy-cloud-run.sh
# ou, service déjà déployé :
./scripts/setup-cloudrun-static-egress.sh
```

Service en production (Paris, `europe-west9`) :

- **URL** : `https://enedis-bot-msfmfpghtq-od.a.run.app/`
- **Health** : `https://enedis-bot-msfmfpghtq-od.a.run.app/health`

Le service historique `orion-bot-enedis` (`europe-west1`) n'est pas modifié.

Dans Make, module HTTP :

- **URL** : `https://enedis-bot-msfmfpghtq-od.a.run.app/` (ou `/run`)
- **Méthode** : `POST`
- **Headers** : `Content-Type: application/json` et `x-api-key` (secret `api-key`)
- **Body** : JSON `demand` (exemple ci-dessus) ; smoke : `"stopBeforeValidate": true`
- **Timeout** : au moins 900 s

## Dev local

```bash
cp .env.example .env
npm install
npx playwright install chromium
npm run typecheck
npm test
npm run smoke:login
npm run dev
```

```bash
# JSON via stdin
npm run orchestrator < examples/demand.sample.json
```

## Parcours `demand`

1. Suivi de dossier Enedis
2. Bandeau cookies / modale « Fermer », puis connexion : cookie `storageState` si valide, sinon identifiants (`#user-mail` / `#user-password`, session active cochée). Le fichier de session est ensuite écrasé
3. Recherche `brouillon` (filtre différé : le bot attend que chaque ligne affichée soit un brouillon) → Dupliquer le **dernier** brouillon de la liste, le plus vieux → Confirmer → ouvrir la copie par URL `DemandeRaccordement/Raccordement?id=…`, avec l’identifiant de la ligne brouillon apparue. Pas de seconde recherche. La liste est affichée à 100 lignes par page pour que le plus vieux brouillon reste visible.
4. Coordonnées → Localisation → Production → Consommation si batterie → Construction → Documents → Valider. Si `stopBeforeValidate` est `false` : récupérer le lien PDF, **Suivant**, **Transmettre ma demande**, puis attendre l’écran de prise en compte. Ensuite, retour au suivi de dossier pour lire la Référence Enedis.

Les logs stderr (Cloud Run) préfixent chaque étape sensible et chaque changement d’onglet par un datetime **Europe/Paris**, ex. `[enedis 18/12/2026 12:46:01] onglet → Production`.

## Structure

```
src/
  server.ts                 # HTTP Cloud Run / Make
  index.ts                  # CLI (stdin JSON)
  orchestrator.ts           # route instruction → sous-script
  validate.ts               # contrôle du body avant le navigateur
  config.ts                 # env + lecture des identifiants
  auth.ts                   # header x-api-key
  credentials/              # AES-256-GCM (alternative locale)
  errors/                   # BotError + screenshot
  browser/                  # étapes Playwright de demand (login + session cookie)
scripts/
  deploy-cloud-run.sh
  setup-cloudrun-static-egress.sh
```

Pour une nouvelle procédure : ajouter un runner, l'enregistrer dans `VALID_INSTRUCTIONS` (`src/validate.ts`) et le brancher dans `src/orchestrator.ts`.
