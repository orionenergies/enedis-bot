#!/usr/bin/env bash
# Déploie enedis-bot sur Cloud Run (build distant via --source).
# Configuration reprise d'inpi-bot : Paris, timeout 900 s, --preserve-env.
# Les secrets ne sont pas copiés dans l'image : ils restent dans Secret Manager
# et sont montés sur le service (comme le service historique orion-bot-enedis).
#
# Prérequis :
#   gcloud auth login   (ou GOOGLE_APPLICATION_CREDENTIALS=sa.json / GCP_SA_KEY)
#
# Premier déploiement (secrets déjà présents : enedis-username, enedis-password, api-key) :
#   export GCP_PROJECT=orion-bots
#   ./scripts/deploy-cloud-run.sh
#
# Redéploiement du code seul (secrets et variables du service live conservés) :
#   export GCP_PROJECT=orion-bots
#   ./scripts/deploy-cloud-run.sh --preserve-env
#
# Rotation optionnelle des identifiants Enedis (nouvelle version Secret Manager) :
#   export ENEDIS_USERNAME=… ENEDIS_PASSWORD=…
#   ./scripts/deploy-cloud-run.sh
#
# Variables optionnelles :
#   GCP_REGION=europe-west9         (Paris, défaut)
#   SERVICE_NAME=enedis-bot
#   STATIC_EGRESS_IP=true           IP de sortie fixe (Cloud NAT)
#   ALLOW_UNAUTHENTICATED=true      public par défaut pour Make.com (auth = x-api-key)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PRESERVE_ENV=0
for arg in "$@"; do
  case "$arg" in
    --preserve-env) PRESERVE_ENV=1 ;;
    -h|--help)
      sed -n '2,28p' "$0"
      exit 0
      ;;
    *)
      echo "Argument inconnu : $arg (options : --preserve-env)" >&2
      exit 1
      ;;
  esac
done

export PATH="${PATH}:/tmp/google-cloud-sdk/bin"

if [[ -n "${GCP_SA_KEY:-}" && -z "${GOOGLE_APPLICATION_CREDENTIALS:-}" ]]; then
  SA_FILE="${TMPDIR:-/tmp}/gcp-sa-enedis-bot.json"
  printf '%s\n' "$GCP_SA_KEY" > "$SA_FILE"
  chmod 600 "$SA_FILE"
  export GOOGLE_APPLICATION_CREDENTIALS="$SA_FILE"
  gcloud auth activate-service-account --key-file="$SA_FILE" --quiet
fi

GCP_PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
: "${GCP_PROJECT:?Définir GCP_PROJECT}"
GCP_REGION="${GCP_REGION:-europe-west9}"
SERVICE_NAME="${SERVICE_NAME:-enedis-bot}"
STATIC_EGRESS_IP="${STATIC_EGRESS_IP:-false}"
ALLOW_UNAUTHENTICATED="${ALLOW_UNAUTHENTICATED:-true}"

gcloud config set project "$GCP_PROJECT" --quiet

gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  --project "$GCP_PROJECT"

upsert_secret() {
  local name="$1" value="$2"
  if ! gcloud secrets describe "$name" --project "$GCP_PROJECT" >/dev/null 2>&1; then
    gcloud secrets create "$name" --replication-policy=automatic --project "$GCP_PROJECT" >/dev/null
  fi
  printf '%s' "$value" | gcloud secrets versions add "$name" --data-file=- --project "$GCP_PROJECT" >/dev/null
  echo "Secret $name mis à jour (nouvelle version, valeur non affichée)."
}

grant_secret_access() {
  local project_number runtime_sa name
  project_number="$(gcloud projects describe "$GCP_PROJECT" --format='value(projectNumber)')"
  runtime_sa="${RUNTIME_SERVICE_ACCOUNT:-${project_number}-compute@developer.gserviceaccount.com}"
  for name in enedis-username enedis-password api-key; do
    if gcloud secrets add-iam-policy-binding "$name" \
      --project "$GCP_PROJECT" \
      --member "serviceAccount:${runtime_sa}" \
      --role roles/secretmanager.secretAccessor >/dev/null 2>/tmp/enedis-iam-err; then
      echo "Accès secretmanager.secretAccessor accordé sur $name."
      continue
    fi
    # Le compte d'exécution lit déjà ces secrets (service historique).
    # setIamPolicy est souvent refusé au compte de service lui-même.
    if gcloud secrets versions access latest --secret "$name" --project "$GCP_PROJECT" >/dev/null; then
      echo "Accès déjà possible à $name (liaison IAM non modifiée : setIamPolicy refusé)."
      continue
    fi
    echo "Impossible d'accéder au secret $name." >&2
    cat /tmp/enedis-iam-err >&2
    exit 1
  done
}

if [[ "$PRESERVE_ENV" -eq 0 ]]; then
  if [[ -n "${ENEDIS_USERNAME:-}" && -n "${ENEDIS_PASSWORD:-}" ]]; then
    upsert_secret enedis-username "$ENEDIS_USERNAME"
    upsert_secret enedis-password "$ENEDIS_PASSWORD"
    unset ENEDIS_USERNAME ENEDIS_PASSWORD
  else
    for name in enedis-username enedis-password; do
      if ! gcloud secrets describe "$name" --project "$GCP_PROJECT" >/dev/null 2>&1; then
        echo "Secret $name introuvable. Exporter ENEDIS_USERNAME et ENEDIS_PASSWORD pour le créer, ou le créer dans Secret Manager." >&2
        exit 1
      fi
    done
    echo "Secrets enedis-username et enedis-password existants, conservés."
  fi

  # api-key est partagé entre les bots Orion : créé s'il manque, jamais écrasé ici.
  if ! gcloud secrets describe api-key --project "$GCP_PROJECT" >/dev/null 2>&1; then
    if [[ -z "${API_KEY:-}" ]]; then
      echo "Secret api-key introuvable : exporter API_KEY (header x-api-key)." >&2
      exit 1
    fi
    upsert_secret api-key "$API_KEY"
    unset API_KEY
  else
    echo "Secret api-key existant (partagé entre les bots), conservé."
  fi
  grant_secret_access
fi

AUTH_FLAG="--allow-unauthenticated"
if [[ "$ALLOW_UNAUTHENTICATED" != "true" ]]; then
  AUTH_FLAG="--no-allow-unauthenticated"
fi

CONFIG_ARGS=()
if [[ "$PRESERVE_ENV" -eq 1 ]]; then
  echo "Mode --preserve-env : conserve secrets et variables d'environnement du service live."
else
  CONFIG_ARGS+=(
    --set-secrets "ENEDIS_USERNAME=enedis-username:latest,ENEDIS_PASSWORD=enedis-password:latest,API_KEY=api-key:latest"
    --set-env-vars "HEADLESS=true,ACTION_TIMEOUT_MS=45000,NAVIGATION_TIMEOUT_MS=90000,RETURN_SCREENSHOT=true"
  )
fi

echo "Déploiement Cloud Run : $SERVICE_NAME ($GCP_REGION)…"

gcloud run deploy "$SERVICE_NAME" \
  --project "$GCP_PROJECT" \
  --region "$GCP_REGION" \
  --source . \
  --platform managed \
  "$AUTH_FLAG" \
  --memory 2Gi \
  --cpu 2 \
  --timeout 900 \
  --concurrency 1 \
  --min-instances 0 \
  --max-instances 1 \
  ${CONFIG_ARGS[@]+"${CONFIG_ARGS[@]}"}

if [[ "$STATIC_EGRESS_IP" == "true" ]]; then
  GCP_PROJECT="$GCP_PROJECT" GCP_REGION="$GCP_REGION" SERVICE_NAME="$SERVICE_NAME" \
    "$ROOT/scripts/setup-cloudrun-static-egress.sh"
fi

URL="$(gcloud run services describe "$SERVICE_NAME" \
  --project "$GCP_PROJECT" \
  --region "$GCP_REGION" \
  --format='value(status.url)')"

echo
echo "Service déployé : ${URL}"
echo "Health  : ${URL}/health"
echo "Make    : POST ${URL}/   (ou ${URL}/run)"
echo "Header  : x-api-key = secret Secret Manager api-key"
echo "Body    : { \"instruction\": \"demand\", \"spv\": {…}, \"plant\": {…} }"
