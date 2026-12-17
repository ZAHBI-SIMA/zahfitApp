# Déploiement Docker, pas à pas (un seul fichier `docker-compose.yml`)

Cette méthode installe ZAHFIT à la main, étape par étape, avec **un seul fichier `docker-compose.yml`** à copier sur le VPS. Elle ne demande pas de cloner le dépôt : l'image du site est construite directement depuis GitHub. Pour une installation automatique, voir [DEPLOIEMENT_DOCKER.md](DEPLOIEMENT_DOCKER.md).

## Ce qui sera créé

**4 conteneurs permanents**

| Conteneur | Image | Rôle | Port ouvert à Internet |
|---|---|---|---|
| `zahfit-postgres` | `postgres:16-alpine` | base de données | non |
| `zahfit-app` | `zahfit-app:latest` (construite sur le VPS) | le site ZAHFIT (Next.js, port interne 3100) | non |
| `zahfit-caddy` | `caddy:2-alpine` | HTTPS automatique (Let's Encrypt), renvoie vers le site | **80 et 443** |
| `zahfit-planificateur` | `postgres:16-alpine` | tâches planifiées et sauvegarde de 2 h 30 (UTC) | non |

**2 conteneurs à la demande** (lancés par `docker compose run --rm`, supprimés après usage) : `migrate` (migrations de la base) et `outils` (création du Super Admin).

**3 volumes Docker**

| Volume | Contenu | À savoir |
|---|---|---|
| `zahfit_postgres` | **toutes les données** | ne jamais supprimer : `docker compose down -v` les efface |
| `zahfit_caddy_data` | certificats HTTPS | |
| `zahfit_caddy_config` | configuration interne de Caddy | |

**1 dossier sur le VPS** : `/srv/zahfit/sauvegardes` (les sauvegardes de la base, 30 jours).

**Fichiers dans `/srv/zahfit`** : `docker-compose.yml` (le fichier fourni), `.env` (domaine et mots de passe de l'infrastructure) et `zahfit.env` (variables du site).

## Ce qu'il vous faut

- Un VPS **Ubuntu 22.04 ou plus récent** (ou Debian 12), **2 Go de RAM minimum** (4 Go conseillés), 20 Go de disque.
- Un **nom de domaine** avec un enregistrement **A** qui pointe vers l'adresse IP du VPS, créé **avant** l'étape 6 (sinon le certificat HTTPS échoue).
- Les ports **80 et 443** libres sur le VPS (aucun Nginx ou Apache déjà installé).

## Étape 1. Se connecter au VPS

Depuis PowerShell, sur votre PC (remplacez par l'IP du VPS) :

```powershell
ssh root@203.0.113.10
```

## Étape 2. Installer Docker

Sur le VPS :

```bash
apt-get update && apt-get install -y ca-certificates curl openssl ufw
```

```bash
curl -fsSL https://get.docker.com | sh
```

Vérification : la commande doit afficher deux versions.

```bash
docker --version && docker compose version
```

## Étape 3. Créer le dossier et récupérer le fichier `docker-compose.yml`

```bash
mkdir -p /srv/zahfit/sauvegardes && cd /srv/zahfit
```

```bash
curl -fsSL -o docker-compose.yml https://raw.githubusercontent.com/ZAHBI-SIMA/zahfitApp/main/deploy/docker/compose.autonome.yml
```

(Vous pouvez aussi créer le fichier avec `nano docker-compose.yml` et coller le contenu de [compose.autonome.yml](../deploy/docker/compose.autonome.yml).)

## Étape 4. Générer les mots de passe et secrets

Modifiez **uniquement les deux premières lignes** (votre domaine et votre e-mail), puis collez tout le bloc dans le terminal du VPS :

```bash
cd /srv/zahfit
DOMAINE="app.zahfit.ci"
ACME_EMAIL="contact@zahdigit.ci"

umask 077
PG_PW="$(openssl rand -hex 24)"
OWNER_PW="$(openssl rand -hex 24)"
APP_PW="$(openssl rand -hex 24)"
CRON="$(openssl rand -hex 32)"

# Infrastructure : lu par Docker Compose
cat > .env <<EOF
DOMAINE=${DOMAINE}
ACME_EMAIL=${ACME_EMAIL}
POSTGRES_PASSWORD=${PG_PW}
ZAHFIT_OWNER_PASSWORD=${OWNER_PW}
ZAHFIT_APP_PASSWORD=${APP_PW}
CRON_SECRET=${CRON}
EOF

# Le site : lu par le conteneur « app » seulement (rôle zahfit_app, jamais le propriétaire)
cat > zahfit.env <<EOF
DATABASE_URL="postgresql://zahfit_app:${APP_PW}@postgres:5432/zahfit"
BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
BETTER_AUTH_URL="https://${DOMAINE}"
APP_URL="https://${DOMAINE}"
ENFORCE_2FA="true"
PAYMENT_PROVIDER=""
CRON_SECRET="${CRON}"
ACCESS_QR_SECRET="$(openssl rand -hex 32)"
INTEGRATIONS_KEY="$(openssl rand -base64 32)"
MESSAGING_SECRET="$(openssl rand -hex 32)"
ZAHDIGIT_LEGAL="ZahDigit — Abidjan, Côte d'Ivoire"
SUPPORT_EMAIL=""
APP_VERSION=""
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
EOF

unset PG_PW OWNER_PW APP_PW CRON
ls -l .env zahfit.env
```

Les deux fichiers doivent s'afficher avec les droits `-rw-------`. Les mots de passe sont générés sur le serveur et ne s'affichent nulle part.

Vérifiez que le fichier de composition est valide (aucune erreur attendue) :

```bash
docker compose config --quiet && echo "docker-compose.yml valide"
```

## Étape 5. Construire l'image du site

```bash
docker compose build app
```

Compter 5 à 15 minutes (téléchargement du code depuis GitHub, installation des dépendances, compilation).

## Étape 6. Démarrer la base, appliquer les migrations, démarrer le site

```bash
docker compose up -d --wait postgres
```

```bash
docker compose run --rm migrate
```

La dernière ligne doit être `All migrations have been successfully applied.`

```bash
docker compose up -d --wait --wait-timeout 300
```

## Étape 7. Ouvrir le pare-feu

```bash
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
```

## Étape 8. Vérifier

```bash
docker compose ps
```

Les quatre conteneurs doivent être `running` (ou `healthy`). Puis :

```bash
curl -fsS https://app.zahfit.ci/api/sante
```

(avec votre domaine). La réponse contient `"database":{"up":true`. Dans le journal du site, cherchez la ligne `✓ ZAHFIT : base joignable` :

```bash
docker compose logs app | grep ZAHFIT
```

Si le certificat n'est pas encore obtenu, le domaine ne pointe probablement pas encore vers le VPS : `docker compose logs caddy`.

## Étape 9. Créer le compte Super Admin

Le mot de passe est demandé deux fois, sans s'afficher (12 caractères minimum) :

```bash
docker compose run --rm outils pnpm admin:creer superadmin@votre-domaine.ci "Équipe ZahDigit"
```

La commande affiche la base visée et attend `oui`. Connectez-vous ensuite sur `https://votre-domaine/connexion` : la double authentification vous sera demandée (application Google Authenticator ou équivalent).

> N'exécutez **jamais** `pnpm db:seed` en production : il crée les comptes de démonstration, dont le mot de passe est public.

## Étape 10. Copier les secrets hors du serveur

Depuis PowerShell, sur votre PC :

```powershell
scp root@203.0.113.10:/srv/zahfit/.env "$HOME\zahfit-vps.env"
```

```powershell
scp root@203.0.113.10:/srv/zahfit/zahfit.env "$HOME\zahfit-site.env"
```

Gardez ces copies hors de tout dépôt Git. Sans `INTEGRATIONS_KEY`, les clés d'API saisies par les salles deviennent illisibles.

---

## Mettre à jour (à chaque nouvelle version)

```bash
cd /srv/zahfit
docker compose exec planificateur sh /zahfit/sauvegarde.sh
docker compose build app
docker compose run --rm migrate
docker compose up -d app
```

La première ligne sauvegarde la base avant la migration. Le site reste en ligne pendant la construction ; il n'est remplacé qu'à la dernière commande.

## Commandes utiles

| Commande (dans `/srv/zahfit`) | Effet |
|---|---|
| `docker compose ps` | état des conteneurs |
| `docker compose logs -f app` | journal du site (Ctrl+C pour quitter) |
| `docker compose logs planificateur` | journal des tâches et des sauvegardes |
| `docker compose restart app` | redémarre le site |
| `docker compose exec planificateur sh /zahfit/sauvegarde.sh` | sauvegarde immédiate |
| `docker compose exec planificateur sh /zahfit/tache.sh planning` | lance une tâche à la main |
| `docker compose stop` / `docker compose up -d` | arrêter / redémarrer l'ensemble (données conservées) |

## E-mails et WhatsApp (facultatif)

```bash
nano /srv/zahfit/zahfit.env
```

Renseignez `RESEND_API_KEY`, `SUPPORT_EMAIL` et, si besoin, les variables `WHATSAPP_*`. Enregistrez (Ctrl+O, Entrée, Ctrl+X), puis :

```bash
docker compose up -d app
```

## Sauvegardes et restauration

- Chaque nuit à 2 h 30 (UTC), dans `/srv/zahfit/sauvegardes`, conservées 30 jours.
- Les copier hors du serveur (depuis PowerShell) :

  ```powershell
  scp -r root@203.0.113.10:/srv/zahfit/sauvegardes "$HOME\zahfit-sauvegardes"
  ```

- Restaurer une sauvegarde (**remplace toutes les données actuelles**) :

  ```bash
  cd /srv/zahfit
  docker compose stop app planificateur
  docker compose exec -T postgres pg_restore -U postgres -d zahfit --clean --if-exists --no-owner --role=zahfit_owner < sauvegardes/zahfit-AAAAMMJJ-HHMMSS.dump
  docker compose up -d
  ```

## En cas de problème

| Symptôme | Commande | Piste |
|---|---|---|
| Le site ne s'ouvre pas | `docker compose ps` | un conteneur arrêté ou `unhealthy` : lire son journal |
| Erreur de certificat | `docker compose logs caddy` | domaine mal pointé, ou ports 80 et 443 bloqués par l'hébergeur |
| Page d'erreur ZAHFIT | `docker compose logs app` | lire la ligne `⨯ ZAHFIT …` |
| Tâches non exécutées | `docker compose logs planificateur` | `ÉCHEC` : lire le journal du site au même moment |
| Construction interrompue | `free -h` | mémoire insuffisante : VPS de 2 Go minimum |
