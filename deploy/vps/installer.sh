#!/usr/bin/env bash
# Installation complète de ZAHFIT sur un VPS Ubuntu 24.04 (ou plus récent) neuf.
# Usage, en root : bash installer.sh <domaine> <e-mail Let's Encrypt>
#   ex. bash installer.sh app.zahfit.ci contact@zahdigit.ci
#
# Les mots de passe et secrets sont générés SUR le serveur et n'en sortent pas.
# Relancer le script est sans danger : ce qui existe déjà est conservé.
set -euo pipefail

DOMAINE="${1:-}"
EMAIL="${2:-}"
DEPOT="${DEPOT:-https://github.com/ZAHBI-SIMA/zahfitApp.git}"
ENV_FILE=/etc/zahfit/zahfit.env
APP=/srv/zahfit/app

etape() { printf '\n==> %s\n' "$*"; }
arreter() { echo "Erreur : $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || arreter "à lancer en root (sudo bash installer.sh …)."
[[ -n "$DOMAINE" && -n "$EMAIL" ]] || arreter "usage : bash installer.sh <domaine> <e-mail>"
[[ "$DOMAINE" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || arreter "domaine invalide (minuscules, sans https://) : $DOMAINE"
# shellcheck source=/dev/null
. /etc/os-release
[[ "$ID" == "ubuntu" ]] && dpkg --compare-versions "$VERSION_ID" ge 24.04 ||
  arreter "Ubuntu 24.04 ou plus récent requis (trouvé : $PRETTY_NAME)."

etape "Paquets système"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get -y upgrade
apt-get install -y ca-certificates curl gnupg git openssl nginx postgresql \
  ufw certbot python3-certbot-nginx

etape "Node.js 24 et pnpm"
if ! command -v node >/dev/null || (($(node -p 'process.versions.node.split(".")[0]') < 24)); then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key |
    gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
    >/etc/apt/sources.list.d/nodesource.list
  apt-get update
  apt-get install -y nodejs
fi
npm install -g corepack@latest
corepack enable

etape "Mémoire d'échange (la compilation consomme 2 à 3 Go)"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

etape "Utilisateur système zahfit"
id zahfit &>/dev/null || useradd --system --create-home --home-dir /srv/zahfit --shell /bin/bash zahfit
chmod 750 /srv/zahfit

etape "Base PostgreSQL et secrets"
if [[ -f "$ENV_FILE" ]]; then
  echo "$ENV_FILE existe déjà : rôles et secrets conservés."
else
  owner_pw="$(openssl rand -hex 24)"
  app_pw="$(openssl rand -hex 24)"
  # Deux rôles (README) : zahfit_owner pour les migrations et les sauvegardes,
  # zahfit_app pour l'application, toujours soumis au RLS. Le superutilisateur
  # `postgres` ne sert qu'ici, par le socket local, et n'a pas de mot de passe.
  # Les mots de passe passent par l'entrée standard, pas par la ligne de commande.
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
\set owner_pw '${owner_pw}'
\set app_pw '${app_pw}'
CREATE ROLE zahfit_owner LOGIN CREATEDB BYPASSRLS PASSWORD :'owner_pw';
CREATE ROLE zahfit_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'app_pw';
CREATE DATABASE zahfit OWNER zahfit_owner;
GRANT CONNECT ON DATABASE zahfit TO zahfit_app;
SQL

  install -d -m 750 -o root -g zahfit /etc/zahfit
  (
    umask 027
    cat >"$ENV_FILE" <<ENV
# ZAHFIT — variables de production (généré par installer.sh).
# Lisible par root et zahfit uniquement. À sauvegarder HORS du serveur : sans
# INTEGRATIONS_KEY, les clés d'API saisies par les salles sont illisibles.

DATABASE_URL="postgresql://zahfit_app:${app_pw}@127.0.0.1:5432/zahfit"
MIGRATE_DATABASE_URL="postgresql://zahfit_owner:${owner_pw}@127.0.0.1:5432/zahfit"

BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
BETTER_AUTH_URL="https://${DOMAINE}"
APP_URL="https://${DOMAINE}"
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

# À compléter (docs/DEPLOIEMENT_VPS.md), puis : sudo systemctl restart zahfit
RESEND_API_KEY=""
MAIL_FROM="ZAHFIT <no-reply@${DOMAINE}>"
WHATSAPP_TOKEN=""
WHATSAPP_PHONE_NUMBER_ID=""
WHATSAPP_API_VERSION="v21.0"
WHATSAPP_TEMPLATE_LANGUAGE="fr"
WHATSAPP_APP_SECRET=""
WHATSAPP_VERIFY_TOKEN="$(openssl rand -hex 16)"
WHATSAPP_COST_XOF="25"
SMS_COST_XOF="20"
ENV
  )
  chown root:zahfit "$ENV_FILE"
  chmod 640 "$ENV_FILE"

  # Sauvegardes : pg_dump lit le mot de passe du rôle propriétaire ici.
  printf '127.0.0.1:5432:zahfit:zahfit_owner:%s\n' "$owner_pw" >/srv/zahfit/.pgpass
  chown zahfit:zahfit /srv/zahfit/.pgpass
  chmod 600 /srv/zahfit/.pgpass
  unset owner_pw app_pw
fi

etape "Code de l'application"
if [[ ! -d "$APP/.git" ]]; then
  sudo -u zahfit -H git clone --branch main "$DEPOT" "$APP"
fi
version="$(sudo -u zahfit -H git -C "$APP" rev-parse --short HEAD)"
sed -i "s/^APP_VERSION=.*/APP_VERSION=\"${version}\"/" "$ENV_FILE"

etape "Dépendances, migrations, compilation (plusieurs minutes)"
executer() { bash "$APP/deploy/vps/executer.sh" "$@"; }
executer pnpm install --frozen-lockfile
# Migrations AVANT la compilation : une page pré-rendue peut lire la base.
executer pnpm db:deploy
executer pnpm build

etape "Service zahfit"
cp "$APP/deploy/vps/zahfit.service" /etc/systemd/system/zahfit.service
systemctl daemon-reload
systemctl enable zahfit
systemctl restart zahfit

etape "Nginx"
# Écrit une seule fois : Certbot complète ensuite ce fichier avec HTTPS.
if [[ ! -f /etc/nginx/sites-available/zahfit ]]; then
  sed "s/__DOMAINE__/${DOMAINE}/g" "$APP/deploy/vps/nginx.conf" >/etc/nginx/sites-available/zahfit
fi
ln -sf /etc/nginx/sites-available/zahfit /etc/nginx/sites-enabled/zahfit
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

etape "Pare-feu : SSH, HTTP et HTTPS uniquement"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

etape "Certificat HTTPS (Let's Encrypt)"
https_ok=true
if ! certbot --nginx -d "$DOMAINE" -m "$EMAIL" --agree-tos --no-eff-email --redirect -n; then
  https_ok=false
fi

etape "Tâches planifiées et sauvegarde quotidienne"
cp "$APP/deploy/vps/zahfit.cron" /etc/cron.d/zahfit
chmod 644 /etc/cron.d/zahfit

etape "Vérification"
for _ in $(seq 1 30); do
  curl -fsS -o /dev/null http://127.0.0.1:3100/api/sante && break
  sleep 2
done
curl -fsS http://127.0.0.1:3100/api/sante || arreter "le site ne répond pas : journalctl -u zahfit -n 100"
echo

if [[ "$https_ok" == true ]]; then
  echo "ZAHFIT est en ligne : https://${DOMAINE}"
else
  echo "ATTENTION : certificat HTTPS non obtenu. Vérifiez que le domaine ${DOMAINE}"
  echo "pointe vers ce serveur (enregistrement A), puis relancez ce script."
fi
cat <<'SUITE'

Étape suivante : créer le compte Super Admin (le mot de passe est demandé sans s'afficher) :
  sudo bash /srv/zahfit/app/deploy/vps/executer.sh pnpm admin:creer <e-mail> "<Nom>"
SUITE
