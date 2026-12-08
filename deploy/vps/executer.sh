#!/usr/bin/env bash
# Lance une commande dans /srv/zahfit/app, en tant que `zahfit`, avec les
# variables de production. Exemples :
#   sudo bash /srv/zahfit/app/deploy/vps/executer.sh pnpm db:deploy
#   sudo bash /srv/zahfit/app/deploy/vps/executer.sh pnpm admin:creer contact@exemple.ci "Équipe ZahDigit"
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "À lancer avec sudo." >&2
  exit 1
fi
if [[ $# -eq 0 ]]; then
  echo "Usage : sudo bash executer.sh <commande…>" >&2
  exit 2
fi

# NODE_ENV n'est volontairement pas fixé ici : `pnpm install` doit installer les
# outils de compilation, et `next build` passe de lui-même en production.
exec sudo -u zahfit -H env COREPACK_ENABLE_DOWNLOAD_PROMPT=0 bash -c '
  set -a
  . /etc/zahfit/zahfit.env
  set +a
  cd /srv/zahfit/app
  exec "$@"
' zahfit "$@"
