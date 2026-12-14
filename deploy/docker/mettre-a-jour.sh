#!/usr/bin/env bash
# Mise à jour de ZAHFIT (Docker) : dernière version de main, sauvegarde,
# migrations, redémarrage. Usage, en root : zahfit mettre-a-jour
#
# Le site reste en ligne pendant la construction de la nouvelle image ; il
# n'est remplacé qu'après la sauvegarde et les migrations.
set -euo pipefail

# Tout le script est lu avant de s'exécuter : `git pull` peut le modifier.
main() {
  local APP="${ZAHFIT_APP:-/srv/zahfit/app}" SECRETS="${ZAHFIT_SECRETS:-/etc/zahfit}"
  [[ $EUID -eq 0 ]] || { echo "Erreur : à lancer en root." >&2; exit 1; }

  etape "Code"
  git -C "$APP" pull --ff-only
  local version
  version="$(git -C "$APP" rev-parse --short HEAD)"
  sed -i "s/^APP_VERSION=.*/APP_VERSION=\"${version}\"/" "$SECRETS/zahfit.env"

  etape "Nouvelle image (le site actuel reste en ligne)"
  zahfit build app

  etape "Sauvegarde avant migration"
  zahfit exec -T planificateur sh /zahfit/sauvegarde.sh

  etape "Migrations"
  zahfit run --rm -T migrate

  etape "Redémarrage"
  zahfit up -d --wait --wait-timeout 300
  docker image prune -f >/dev/null

  echo
  echo "ZAHFIT est à jour : version ${version}."
}

etape() { printf '\n==> %s\n' "$*"; }

main "$@"
