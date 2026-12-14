# enedis-bot

Bot HTTP déclenché par **Make** pour déposer une demande de raccordement Enedis (`instruction: "demand"`).  
Déploiement Cloud Run géré par un autre agent ; ce dépôt = logique métier + Playwright.

## Secrets

| Variable | Où | Rôle |
|---|---|---|
| `ENEDIS_USERNAME` | env Cloud Run / Cloud Agent | Email portail Enedis |
| `ENEDIS_PASSWORD` | env Cloud Run / Cloud Agent | Mot de passe portail |
| `GCP_SA_KEY` | Cloud Agent (déjà présent) | SA GCP `orion-bots` (infra) |

L’auth de l’appel Make → service repose sur les **identifiants Cloud Run** dans la requête (IAM / jeton). Les champs JSON supplémentaires sont acceptés (passthrough Zod).

## Endpoint

`POST /make/demand` — body : voir `examples/demand.sample.json`

Parsers :

- `plant.address` : `"rue, code postal commune"`
- `plant.gps` : `"latitude, longitude"`

`plant.coordinates` : 4 points, chacun avec lat (`xx/yy/zz/direction`) + lon (`lonXx/lonYy/lonZz/lonDirection`).

## Parcours automatisé

1. Ouvre le suivi dossier → accepte cookies si besoin  
2. Login (`#user-mail` / `#user-password`, `#save-session`, Connexion)  
3. Ferme le modal d’info s’il apparaît (`Fermer`)  
4. Recherche `brouillon` (filtre client-side) → Dupliquer → Confirmer → Continuer ma demande  
5. Coordonnées → Localisation → Production → Consommation (si `batteryInverter`) → Construction → Documents → Valider  

En cas d’erreur d’étape : screenshot dans `.tmp/screenshots/`.

## Dev

```bash
cp .env.example .env
npm install
npx playwright install chromium
npm run typecheck
npm test
npm run smoke:login   # sélecteurs login (sans credentials)
npm run smoke:auth    # login réel + présence de brouillons
npm run dev
```

## Docker

```bash
docker build -t enedis-bot .
docker run --rm -p 8080:8080 \
  -e ENEDIS_USERNAME=… \
  -e ENEDIS_PASSWORD=… \
  enedis-bot
```

Cloud Run : timeout ≥ 900 s, mémoire ≥ 2 GiB.
