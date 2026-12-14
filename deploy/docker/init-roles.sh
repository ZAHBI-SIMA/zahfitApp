#!/bin/sh
# Exécuté UNE seule fois par l'image postgres, à la création du volume de données.
#
# Deux rôles (README) :
#   zahfit_owner  propriétaire des tables : migrations et sauvegardes seulement
#   zahfit_app    rôle du site, jamais propriétaire, toujours soumis au RLS
# Le superutilisateur `postgres` ne sert qu'ici. Les mots de passe sont lus dans
# l'environnement par psql (\getenv) : ils n'apparaissent dans aucune commande.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<'SQL'
\getenv owner_pw ZAHFIT_OWNER_PASSWORD
\getenv app_pw ZAHFIT_APP_PASSWORD
CREATE ROLE zahfit_owner LOGIN CREATEDB BYPASSRLS PASSWORD :'owner_pw';
CREATE ROLE zahfit_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'app_pw';
CREATE DATABASE zahfit OWNER zahfit_owner;
GRANT CONNECT ON DATABASE zahfit TO zahfit_app;
SQL
