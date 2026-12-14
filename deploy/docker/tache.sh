#!/bin/sh
# Appelle une tâche planifiée de ZAHFIT par le réseau interne Docker.
# Usage (dans le conteneur planificateur) : sh tache.sh paiements|notifications|planning|facturation
set -eu

tache="${1:-}"
case "$tache" in
  paiements | notifications | planning | facturation) ;;
  *) echo "Tâche inconnue : '$tache'" >&2; exit 2 ;;
esac

secret="$(grep -E '^CRON_SECRET=' /zahfit/zahfit.env | cut -d= -f2- | tr -d '"')"
if [ -z "$secret" ]; then
  echo "CRON_SECRET absent de zahfit.env" >&2
  exit 1
fi

horodatage() { date -u +%Y-%m-%dT%H:%M:%SZ; }
# Requête interne (app:3100) : elle ne passe ni par Internet ni par Caddy.
if wget -q -O /dev/null -T 300 --header "Authorization: Bearer ${secret}" "http://app:3100/api/cron/${tache}"; then
  echo "$(horodatage) tâche ${tache} : ok"
else
  echo "$(horodatage) tâche ${tache} : ÉCHEC" >&2
  exit 1
fi
