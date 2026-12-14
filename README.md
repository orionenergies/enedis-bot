# enedis-bot

Bot HTTP déclenché par **Make** pour déposer une demande de raccordement Enedis (instruction `demand`), prévu pour **Google Cloud Run** + Playwright.

## Secrets (environnement)

| Variable | Rôle |
|---|---|
| `ENEDIS_USERNAME` | Email de connexion Enedis (`#UserName`) |
| `ENEDIS_PASSWORD` | Mot de passe Enedis (`#Password`) |
| `MAKE_WEBHOOK_SECRET` | Jeton choisi pour authentifier Make (`X-Make-Secret`) — **à saisir** |
| Secret GCP / Cloud Run | **Fourni ultérieurement** (déploiement) |

Ne jamais committer ces valeurs. Voir aussi `.env.example`.

## Endpoint Make

`POST /make/demand`

Headers :

- `Content-Type: application/json`
- `X-Make-Secret: <MAKE_WEBHOOK_SECRET>` (ou `Authorization: Bearer …`)

Body (extrait) : `instruction` doit être `"demand"`. Tous les champs listés sont obligatoires sauf `plant.batteryInverter` et `otherPlant`.

### Parsers

- **Adresse** `plant.address` : `"rue, code postal commune"` → rue + commune  
  Ex. `"12 rue de la Paix, 75002 Paris"`
- **GPS** `plant.gps` : `"latitude, longitude"` (décimal)  
  Ex. `"48.8566, 2.3522"`

### Coordonnées géodésiques

`plant.coordinates` : **4 points**. Chaque point :

```json
{
  "xx": 48, "yy": 51, "zz": 8.4, "direction": "N",
  "lonXx": 2, "lonYy": 21, "lonZz": 7.12, "lonDirection": "E"
}
```

(`lon*` = longitude DMS ; nécessaires car le formulaire a lat **et** lon pour chaque point.)

### Onduleurs

Chaque élément de `plant.inverters` :

```json
{
  "model": "SMA …",
  "maxPower": 50,
  "number": 2,
  "manual": "https://…/manuel.pdf",
  "nominalPower": 45,
  "current": 72.5
}
```

## Parcours automatisé

1. Ouvre le suivi de dossier Enedis  
2. Login si demandé (session active cochée)  
3. Recherche `brouillon` → Dupliquer → Confirmer → Continuer ma demande  
4. Coordonnées → Localisation → Production → (Consommation si batterie) → Construction → Documents → Valider  

## Dev local

```bash
cp .env.example .env   # renseigner les secrets
npm install
npx playwright install chromium
npm run typecheck
npm test
npm run dev
```

Healthcheck : `GET /healthz`

## Docker / Cloud Run

```bash
docker build -t enedis-bot .
docker run --rm -p 8080:8080 \
  -e ENEDIS_USERNAME=… \
  -e ENEDIS_PASSWORD=… \
  -e MAKE_WEBHOOK_SECRET=… \
  enedis-bot
```

Sur Cloud Run : timeout recommandé **≥ 900 s**, mémoire **≥ 2 GiB**, 1 CPU min (Chromium). Le secret GCP sera branché au déploiement.

## Structure

```
src/
  server.ts           # Express + webhook Make
  types.ts            # Schéma Zod du body
  parsers.ts          # Adresse / GPS / DMS
  files.ts            # Download URL → fichier temp
  browser/            # Étapes Playwright
```
