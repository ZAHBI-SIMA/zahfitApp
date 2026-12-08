#!/usr/bin/env bash
# Met en ligne la dernière version de la branche main.
# Usage : sudo bash /srv/zahfit/app/deploy/vps/mettre-a-jour.sh
#
# Le site est coupé pendant l'installation et la compilation (3 à 5 minutes) :
# compiler pendant que l'ancienne version tourne remplacerait ses fichiers
# sous ses pieds. À lancer de préférence aux heures creuses.
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "À lancer avec sudo." >&2
  exit 1
fi

ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
executer() { bash "$ici/executer.sh" "$@"; }

echo "==> Récupération du code"
# --ff-only : refuse plutôt que d'écraser une modification faite sur le serveur.
executer git pull --ff-only origin main
version="$(executer git rev-parse --short HEAD)"
sed -i "s/^APP_VERSION=.*/APP_VERSION=\"${version}\"/" /etc/zahfit/zahfit.env

echo "==> Sauvegarde avant migration"
sudo -u zahfit -H bash "$ici/sauvegarde.sh"

echo "==> Arrêt du site"
systemctl stop zahfit
trap 'echo "Échec : le site est arrêté. Corrigez la cause puis relancez ce script." >&2' ERR

echo "==> Dépendances, migrations, compilation"
executer pnpm install --frozen-lockfile
executer pnpm db:deploy
executer pnpm build

echo "==> Redémarrage"
systemctl start zahfit
cp "$ici/zahfit.cron" /etc/cron.d/zahfit

for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null http://127.0.0.1:3100/api/sante; then
    echo "Version ${version} en ligne."
    exit 0
  fi
  sleep 2
done
echo "Le site ne répond pas : journalctl -u zahfit -n 100" >&2
exit 1
