#!/usr/bin/env bash
# Installation complète de ZAHFIT avec Docker sur un VPS neuf
# (Ubuntu 22.04 ou plus récent, ou Debian 12 ou plus récent).
#
# Usage, en root : bash installer.sh <domaine> <e-mail Let's Encrypt>
#   ex. bash installer.sh app.zahfit.ci contact@zahdigit.ci
#
# Les mots de passe et secrets sont générés SUR le serveur et n'en sortent pas.
# Relancer le script est sans danger : ce qui existe déjà est conservé.
set -euo pipefail

main() {
  local DOMAINE="${1:-}" EMAIL="${2:-}"
  local DEPOT="${DEPOT:-https://github.com/ZAHBI-SIMA/zahfitApp.git}"
  local APP=/srv/zahfit/app SECRETS=/etc/zahfit SAUVEGARDES=/srv/zahfit/sauvegardes

  [[ $EUID -eq 0 ]] || arreter "à lancer en root (sudo bash installer.sh …)."
  [[ -n "$DOMAINE" && -n "$EMAIL" ]] || arreter "usage : bash installer.sh <domaine> <e-mail>"
  [[ "$DOMAINE" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] ||
    arreter "domaine invalide (minuscules, sans https://) : $DOMAINE"
  # shellcheck source=/dev/null
  . /etc/os-release
  [[ "$ID" == "ubuntu" || "$ID" == "debian" ]] || arreter "Ubuntu ou Debian requis (trouvé : $PRETTY_NAME)."

  etape "Paquets système"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update
  apt-get install -y ca-certificates curl git openssl ufw

  etape "Docker (dépôt officiel)"
  if ! command -v docker >/dev/null; then
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" \
      >/etc/apt/sources.list.d/docker.list
    apt-get update
    apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  systemctl enable --now docker

  etape "Mémoire d'échange (la compilation consomme 2 à 3 Go)"
  if ! swapon --show | grep -q .; then
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    echo '/swapfile none swap sw 0 0' >>/etc/fstab
  fi

  etape "Code de l'application"
  if [[ ! -d "$APP/.git" ]]; then
    install -d -m 755 /srv/zahfit
    git clone --branch main "$DEPOT" "$APP"
  fi

  etape "Secrets (/etc/zahfit, lisibles par root uniquement)"
  install -d -m 700 "$SECRETS"
  install -d -m 700 "$SAUVEGARDES"
  if [[ -f "$SECRETS/docker.env" ]]; then
    echo "$SECRETS/docker.env existe déjà : mots de passe et secrets conservés."
  else
    ecrire_secrets "$DOMAINE" "$EMAIL" "$SECRETS"
  fi
  local version
  version="$(git -C "$APP" rev-parse --short HEAD)"
  sed -i "s/^APP_VERSION=.*/APP_VERSION=\"${version}\"/" "$SECRETS/zahfit.env"

  etape "Commandes : « docker compose » depuis $APP, et « zahfit »"
  # .env (ignoré par Git) : Docker Compose le lit seul depuis ce dossier.
  ln -sfn "$SECRETS/docker.env" "$APP/.env"
  printf '#!/bin/sh\nexec bash %s/deploy/docker/zahfit "$@"\n' "$APP" >/usr/local/bin/zahfit
  chmod 755 /usr/local/bin/zahfit
  cd "$APP"

  etape "Construction de l'image (5 à 15 minutes)"
  docker compose build app

  etape "Base de données et migrations"
  docker compose up -d --wait postgres
  docker compose run --rm -T migrate

  etape "Démarrage du site, de HTTPS et du planificateur"
  docker compose up -d --wait --wait-timeout 300

  etape "Pare-feu : SSH, HTTP et HTTPS uniquement"
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp
  ufw --force enable

  etape "Vérification"
  local https_ok=false
  for _ in $(seq 1 20); do
    if curl -fsS -o /dev/null "https://${DOMAINE}/api/sante"; then https_ok=true && break; fi
    sleep 6
  done

  echo
  if [[ "$https_ok" == true ]]; then
    echo "ZAHFIT est en ligne : https://${DOMAINE}"
  else
    echo "ATTENTION : https://${DOMAINE} ne répond pas encore. Vérifiez que le domaine pointe"
    echo "vers ce serveur (enregistrement A), puis consultez : zahfit logs caddy"
  fi
  cat <<'SUITE'

Étape suivante : créer le compte Super Admin (le mot de passe est demandé sans s'afficher) :
  cd /srv/zahfit/app && docker compose run --rm outils pnpm admin:creer <e-mail> "Équipe ZahDigit"

Mises à jour, ensuite (depuis /srv/zahfit/app) :
  git pull && docker compose build app && docker compose run --rm migrate && docker compose up -d app

Les secrets sont dans /etc/zahfit : copiez ce dossier HORS du serveur. Sans
INTEGRATIONS_KEY, les clés d'API saisies par les salles deviennent illisibles.
SUITE
}

ecrire_secrets() {
  local domaine="$1" email="$2" dossier="$3"
  local pg_pw owner_pw app_pw
  pg_pw="$(openssl rand -hex 24)"
  owner_pw="$(openssl rand -hex 24)"
  app_pw="$(openssl rand -hex 24)"
  umask 077

  # Lu par docker compose : création de la base et HTTPS.
  cat >"$dossier/docker.env" <<ENV
# ZAHFIT — secrets de l'infrastructure Docker (généré par installer.sh).
DOMAINE="${domaine}"
ACME_EMAIL="${email}"
POSTGRES_PASSWORD="${pg_pw}"
ZAHFIT_OWNER_PASSWORD="${owner_pw}"
ZAHFIT_APP_PASSWORD="${app_pw}"

# Permet de lancer « docker compose » directement depuis /srv/zahfit/app
# (le lien .env de ce dossier pointe vers ce fichier).
COMPOSE_FILE="deploy/docker/compose.yml"
ENV

  # Lu par le site. Le rôle zahfit_app est soumis au RLS ; le rôle
  # propriétaire n'est jamais donné au site (seulement au service « outils »).
  cat >"$dossier/zahfit.env" <<ENV
# ZAHFIT — variables de production (généré par installer.sh).
DATABASE_URL="postgresql://zahfit_app:${app_pw}@postgres:5432/zahfit"

BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
BETTER_AUTH_URL="https://${domaine}"
APP_URL="https://${domaine}"
ENFORCE_2FA="true"

# Vide : aucun simulateur en production. Les adhérents paient sur le compte
# Wave de leur salle (clé saisie dans Paramètres).
PAYMENT_PROVIDER=""
CRON_SECRET="$(openssl rand -hex 32)"
ACCESS_QR_SECRET="$(openssl rand -hex 32)"
INTEGRATIONS_KEY="$(openssl rand -base64 32)"
MESSAGING_SECRET="$(openssl rand -hex 32)"

ZAHDIGIT_LEGAL="ZahDigit — Abidjan, Côte d'Ivoire"
SUPPORT_EMAIL=""
APP_VERSION=""

# À compléter (docs/DEPLOIEMENT_DOCKER.md), puis : zahfit up -d app
RESEND_API_KEY=""
MAIL_FROM="ZAHFIT <no-reply@${domaine}>"
WHATSAPP_TOKEN=""
WHATSAPP_PHONE_NUMBER_ID=""
WHATSAPP_API_VERSION="v21.0"
WHATSAPP_TEMPLATE_LANGUAGE="fr"
WHATSAPP_APP_SECRET=""
WHATSAPP_VERIFY_TOKEN="$(openssl rand -hex 16)"
WHATSAPP_COST_XOF="25"
SMS_COST_XOF="20"
ENV

  # Sauvegardes : pg_dump lit ici le mot de passe du rôle propriétaire.
  printf 'postgres:5432:zahfit:zahfit_owner:%s\n' "$owner_pw" >"$dossier/pgpass"
  chmod 600 "$dossier"/*
}

etape() { printf '\n==> %s\n' "$*"; }
arreter() { echo "Erreur : $*" >&2; exit 1; }

main "$@"
