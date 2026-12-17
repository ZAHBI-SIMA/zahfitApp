# Déploiement sur un VPS avec Docker et une base PostgreSQL chez Google (Cloud SQL)

Le site, le HTTPS (Caddy) et les tâches planifiées tournent dans Docker sur votre VPS. **La base PostgreSQL est gérée par Google Cloud SQL** : sauvegardes automatiques, restauration à un instant précis, mises à jour de sécurité. Il n'y a donc pas de conteneur PostgreSQL ni de dossier de sauvegardes à gérer sur le VPS.

> **Firebase et ZAHFIT.** ZAHFIT n'utilise pas les services Firebase (Firestore, Authentification Firebase). Il lui faut une base **PostgreSQL**, que Google propose sous le nom Cloud SQL. « Firebase Data Connect » n'est qu'une couche GraphQL au-dessus de Cloud SQL, avec son propre schéma : elle est inutile ici, ZAHFIT gère son schéma avec ses migrations. On utilise donc directement l'instance Cloud SQL, dans votre projet Google `zahfitapp`.

| Où | Quoi |
|---|---|
| Google Cloud (projet `zahfitapp`) | instance PostgreSQL `zahfit-db` et base `zahfit` |
| Votre PC | `pnpm db:preparer` : rôles, migrations, vérifications, Super Admin (une seule fois) |
| VPS | 3 conteneurs : `zahfit-app`, `zahfit-caddy`, `zahfit-planificateur` |

**Coût.** Cloud SQL est un service payant, facturé à la durée de fonctionnement de l'instance (compte de facturation Google requis). Consultez la calculatrice de prix Google avant de choisir la taille de l'instance.

## Ce qu'il vous faut

- Le VPS (Ubuntu 22.04 ou plus récent, 2 Go de RAM minimum) et un domaine dont l'enregistrement **A** pointe vers l'IP du VPS.
- Un compte Google avec un compte de facturation actif sur le projet `zahfitapp`.
- Le CLI Google Cloud sur votre PC (`gcloud`, [installation](https://cloud.google.com/sdk/docs/install)), ou la console web à la place des commandes de l'étape 1.
- Le dépôt ZAHFIT sur votre PC, avec ses dépendances installées (`pnpm install`).

## Étape 1. Créer l'instance Cloud SQL (PowerShell, sur votre PC)

```powershell
gcloud auth login
```

```powershell
gcloud config set project zahfitapp
```

```powershell
gcloud services enable sqladmin.googleapis.com
```

Votre IP publique et celle du VPS (remplacez `203.0.113.10` par l'IP du VPS) :

```powershell
$ipPc = (Invoke-RestMethod https://api.ipify.org); $ipVps = "203.0.113.10"; "PC: $ipPc  VPS: $ipVps"
```

Création de l'instance (comptez 5 à 10 minutes). La région `europe-west9` (Paris) est la plus proche d'Abidjan parmi les régions européennes ; `africa-south1` (Johannesburg) existe aussi. Les connexions non chiffrées sont refusées, et seules vos deux adresses IP sont autorisées :

```powershell
gcloud sql instances create zahfit-db --database-version=POSTGRES_16 --edition=ENTERPRISE --tier=db-custom-1-3840 --region=europe-west9 --storage-size=10GB --storage-auto-increase --backup-start-time=02:00 --ssl-mode=ENCRYPTED_ONLY --authorized-networks="$ipPc/32,$ipVps/32"
```

Mot de passe de l'administrateur `postgres` : générez-en un aléatoire, **hexadécimal** (pas de caractères spéciaux à encoder). Il est copié dans le presse-papiers, collez-le dans votre gestionnaire de mots de passe :

```powershell
$pw = -join ((1..16) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) }); gcloud sql users set-password postgres --instance=zahfit-db --password=$pw; Set-Clipboard $pw; "Mot de passe copié dans le presse-papiers."
```

Base de données et adresse de l'instance :

```powershell
gcloud sql databases create zahfit --instance=zahfit-db
```

```powershell
gcloud sql instances describe zahfit-db --format="value(ipAddresses[0].ipAddress)"
```

Notez l'adresse affichée (`IP_CLOUDSQL` dans la suite).

## Étape 2. Préparer la base (PowerShell, dans le dossier du projet)

```powershell
pnpm db:preparer
```

La commande pose les questions suivantes, puis fait tout le reste :

| Question | Réponse |
|---|---|
| Adresse de l'instance | `IP_CLOUDSQL` |
| Port | Entrée (5432) |
| Compte administrateur | Entrée (`postgres`) |
| Nom de la base | Entrée (`zahfit`) |
| Connexion chiffrée | Entrée (oui) |
| Mot de passe | celui de l'étape 1 (rien ne s'affiche) |
| Adresse du site | votre domaine, sans `https://` |

Elle crée le rôle `zahfit_app` (soumis au cloisonnement entre salles, mot de passe aléatoire), applique les migrations, vérifie que le cloisonnement est actif, écrit un fichier `zahfit-production-….env` dans votre dossier personnel, puis propose de **créer le Super Admin** : répondez `O`, saisissez l'e-mail et un mot de passe **nouveau** de 12 caractères minimum.

Si une vérification échoue, la commande s'arrête avec le motif et ne met rien en ligne. Collez-moi le message, sans mot de passe.

## Étape 3. Installer Docker sur le VPS

```powershell
ssh root@203.0.113.10
```

Puis, sur le VPS :

```bash
apt-get update && apt-get install -y ca-certificates curl git ufw
```

```bash
curl -fsSL https://get.docker.com | sh
```

```bash
git clone https://github.com/ZAHBI-SIMA/zahfitApp.git /srv/zahfit/app
```

## Étape 4. Envoyer les variables du site (PowerShell, sur votre PC)

Remplacez le nom du fichier par celui affiché à l'étape 2 :

```powershell
ssh root@203.0.113.10 "mkdir -p /etc/zahfit && chmod 700 /etc/zahfit"
```

```powershell
scp "$HOME\zahfit-production-20260101-120000.env" root@203.0.113.10:/etc/zahfit/zahfit.env
```

```powershell
ssh root@203.0.113.10 "chmod 600 /etc/zahfit/zahfit.env"
```

Une fois le fichier copié, rangez-le dans votre gestionnaire de mots de passe puis supprimez-le de votre PC. Sans `INTEGRATIONS_KEY`, les clés d'API saisies par les salles deviennent illisibles.

## Étape 5. Démarrer le site (sur le VPS)

Remplacez le domaine et l'e-mail :

```bash
cd /srv/zahfit/app
cat > .env <<'EOF'
COMPOSE_FILE=deploy/docker/compose.cloudsql.yml
DOMAINE=app.zahfit.ci
ACME_EMAIL=contact@zahdigit.ci
EOF
chmod 600 .env
```

```bash
docker compose build app
```

La construction dure 5 à 15 minutes.

```bash
docker compose up -d --wait --wait-timeout 300
```

```bash
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
```

## Étape 6. Vérifier

```bash
docker compose ps
```

```bash
docker compose logs app | grep ZAHFIT
```

La ligne attendue : `✓ ZAHFIT : base joignable en … ms (zahfit_app@IP_CLOUDSQL:5432/zahfit, rôle zahfit_app)`.

```bash
curl -fsS https://app.zahfit.ci/api/sante
```

(avec votre domaine) : la réponse contient `"database":{"up":true`. Connectez-vous ensuite sur `https://votre-domaine/connexion` avec le Super Admin créé à l'étape 2 : la double authentification vous sera demandée.

## Étape 7. Retirer votre PC des adresses autorisées (PowerShell)

Votre PC n'a plus besoin d'accéder à la base. On ne garde que le VPS :

```powershell
gcloud sql instances patch zahfit-db --authorized-networks="$ipVps/32"
```

Pour y revenir (par exemple pour `pnpm db:preparer`), ajoutez à nouveau votre IP actuelle à cette liste.

---

## Mettre à jour (à chaque nouvelle version, sur le VPS)

Les migrations demandent le compte administrateur de la base. Son mot de passe est saisi sans s'afficher et n'est pas stocké sur le VPS. Remplacez `IP_CLOUDSQL` :

```bash
cd /srv/zahfit/app
git pull
docker compose build app
read -rs -p "Mot de passe administrateur de la base : " P; echo
MIGRATE_DATABASE_URL="postgresql://postgres:${P}@IP_CLOUDSQL:5432/zahfit?sslmode=require&sslaccept=accept_invalid_certs" docker compose run --rm migrate; unset P
docker compose up -d app
```

Avant une migration importante, créez une sauvegarde à la demande (PowerShell) :

```powershell
gcloud sql backups create --instance=zahfit-db
```

## Commandes utiles (sur le VPS, dans `/srv/zahfit/app`)

| Commande | Effet |
|---|---|
| `docker compose ps` | état des conteneurs |
| `docker compose logs -f app` | journal du site (Ctrl+C pour quitter) |
| `docker compose logs planificateur` | journal des tâches planifiées |
| `docker compose restart app` | redémarre le site |
| `docker compose exec planificateur sh /zahfit/tache.sh planning` | lance une tâche à la main |
| `docker compose run --rm outils pnpm admin:creer <e-mail> "<Nom>"` | crée un autre Super Admin |

## Sauvegardes et restauration

- Cloud SQL sauvegarde chaque nuit (fenêtre de 2 h, réglée à l'étape 1) et conserve les sauvegardes automatiques 7 jours par défaut.
- La restauration à un instant précis demande d'activer la récupération (« point-in-time recovery ») sur l'instance, dans la console Google Cloud. Faites-le avant la mise en service.
- Lister les sauvegardes, puis restaurer l'une d'elles (**remplace toutes les données actuelles**) :

  ```powershell
  gcloud sql backups list --instance=zahfit-db
  ```

  ```powershell
  gcloud sql backups restore ID_SAUVEGARDE --restore-instance=zahfit-db
  ```

## En cas de problème

| Symptôme | Piste |
|---|---|
| `pnpm db:preparer` : « connexion impossible » | l'IP de votre PC n'est pas dans les réseaux autorisés (elle change si votre connexion est dynamique) ; refaire l'étape 1 pour `$ipPc` |
| Le journal du site affiche `⨯ ZAHFIT : base injoignable` | l'IP du VPS n'est pas autorisée, ou le mot de passe de `zahfit_app` a changé : relire la ligne « Piste » du journal |
| `tables sous RLS forcé` trop bas ou refus de la préparation | les migrations ne sont pas toutes passées : relancer `pnpm db:preparer` et transmettre le message |
| Erreur de certificat HTTPS | `docker compose logs caddy` : domaine mal pointé, ou ports 80 et 443 bloqués chez l'hébergeur |
| Construction interrompue | `free -h` : mémoire insuffisante, 2 Go minimum |
