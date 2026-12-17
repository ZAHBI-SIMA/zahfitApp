# Déploiement sur un VPS avec Docker

Tout tourne dans Docker sur votre VPS : le site, la base PostgreSQL, le HTTPS (Caddy, certificat Let's Encrypt automatique), les tâches planifiées et la sauvegarde quotidienne de la base. Une seule commande installe l'ensemble.

Vous préférez tout faire à la main, avec un seul fichier `docker-compose.yml` à copier et sans cloner le dépôt ? Voir [DEPLOIEMENT_DOCKER_MANUEL.md](DEPLOIEMENT_DOCKER_MANUEL.md).

| Service | Rôle | Ouvert à Internet |
|---|---|---|
| `caddy` | HTTPS, renvoie vers le site | oui (ports 80 et 443) |
| `app` | le site ZAHFIT | non |
| `postgres` | la base de données | non |
| `planificateur` | tâches planifiées, sauvegarde de 2 h 30 (UTC) | non |
| `outils` | migrations, création du Super Admin (à la demande) | non |

## Déploiement rapide (après l'installation)

Une fois ZAHFIT installé (étape 2 ci-dessous), chaque mise à jour tient en quatre commandes, depuis le dossier du projet sur le VPS :

```bash
cd /srv/zahfit/app
git pull
docker compose build app
docker compose run --rm migrate
docker compose up -d app
```

`docker compose` fonctionne directement dans ce dossier : l'installateur y place un lien `.env` vers les secrets (`/etc/zahfit/docker.env`), ignoré par Git. Le site reste en ligne pendant la construction ; il n'est remplacé qu'à la dernière commande. `docker compose run --rm migrate` applique les migrations avec le rôle propriétaire, jamais avec celui du site.

Avant une migration risquée, ajoutez une sauvegarde : `docker compose exec planificateur sh /zahfit/sauvegarde.sh`. La commande `zahfit mettre-a-jour` fait tout cela d'un coup, sauvegarde comprise.

## Ce qu'il vous faut

- Un VPS **Ubuntu 22.04 ou plus récent** (ou Debian 12), **2 Go de RAM minimum** (4 Go conseillés), 20 Go de disque.
- Un **nom de domaine** (par exemple `app.zahfit.ci`) avec un enregistrement **A** qui pointe vers l'adresse IP du VPS. Faites-le **avant** l'installation : le certificat HTTPS en dépend.
- L'accès SSH root au VPS (adresse IP et mot de passe, ou clé SSH, fournis par l'hébergeur).
- Aucun autre site sur les ports 80 et 443 du VPS (pas de Nginx ou d'Apache déjà installé).

## 1. Se connecter au VPS

Depuis PowerShell, sur votre PC (remplacez par l'IP de votre VPS) :

```powershell
ssh root@203.0.113.10
```

À la première connexion, répondez `yes`, puis saisissez le mot de passe root (rien ne s'affiche pendant la frappe).

## 2. Installer ZAHFIT

Sur le VPS, trois commandes (remplacez le domaine et l'e-mail) :

```bash
apt-get update && apt-get install -y git
```

```bash
git clone https://github.com/ZAHBI-SIMA/zahfitApp.git /srv/zahfit/app
```

```bash
bash /srv/zahfit/app/deploy/docker/installer.sh app.zahfit.ci contact@zahdigit.ci
```

L'installation dure 10 à 20 minutes. Elle :

1. installe Docker (dépôt officiel) et ajoute 2 Go de mémoire d'échange ;
2. génère tous les mots de passe et secrets **sur le serveur**, dans `/etc/zahfit` (lisible par root seulement) ;
3. construit l'image du site, crée la base et ses deux rôles (`zahfit_owner`, `zahfit_app`), applique les migrations ;
4. démarre le site, le HTTPS et le planificateur, puis ferme le pare-feu (SSH, HTTP, HTTPS uniquement).

Elle se termine par `ZAHFIT est en ligne : https://…`. Si elle affiche « ne répond pas encore », le domaine ne pointe pas encore vers le VPS : corrigez l'enregistrement A, attendez quelques minutes, puis relancez la même commande (sans danger, rien n'est recréé).

## 3. Créer le compte Super Admin

```bash
cd /srv/zahfit/app
docker compose run --rm outils pnpm admin:creer superadmin@votre-domaine.ci "Équipe ZahDigit"
```

La commande affiche la base visée (`zahfit_app sur postgres:5432/zahfit`), attend `oui`, puis demande le mot de passe deux fois (12 caractères minimum, rien ne s'affiche). Connectez-vous ensuite sur `https://votre-domaine/connexion` : la double authentification vous sera demandée (application Google Authenticator, Microsoft Authenticator…).

> N'exécutez **jamais** `pnpm db:seed` en production : il crée les comptes de démonstration, dont le mot de passe est public.

## 4. Mettre les secrets à l'abri

Copiez `/etc/zahfit` sur votre PC (depuis PowerShell, pas depuis le VPS) :

```powershell
scp -r root@203.0.113.10:/etc/zahfit "$HOME\zahfit-secrets-vps"
```

Gardez cette copie hors de tout dépôt Git. Sans `INTEGRATIONS_KEY`, les clés d'API saisies par les salles deviennent illisibles.

## 5. E-mails et WhatsApp (facultatif)

```bash
nano /etc/zahfit/zahfit.env
```

Renseignez `RESEND_API_KEY`, `SUPPORT_EMAIL` et, si besoin, les variables `WHATSAPP_*`. Enregistrez (Ctrl+O, Entrée, Ctrl+X), puis :

```bash
zahfit up -d app
```

## Commandes d'exploitation

| Commande | Effet |
|---|---|
| `zahfit ps` | état des services |
| `zahfit logs -f app` | journal du site (Ctrl+C pour quitter) |
| `zahfit logs planificateur` | journal des tâches planifiées et des sauvegardes |
| `zahfit sauvegarder` | sauvegarde immédiate de la base |
| `zahfit mettre-a-jour` | installe la dernière version de `main` (sauvegarde et migrations comprises) |
| `zahfit restart app` | redémarre le site |
| `zahfit outils pnpm admin:creer <e-mail> "<Nom>"` | crée un autre Super Admin |

Au démarrage, le journal du site affiche `✓ ZAHFIT : base joignable en … ms`. Une ligne `⨯ ZAHFIT …` donne la cause d'un problème et une piste.

## Mises à jour

Après chaque `git push` sur `main` :

```bash
zahfit mettre-a-jour
```

Le site reste en ligne pendant la construction de la nouvelle image. Le script sauvegarde ensuite la base, applique les migrations, puis remplace le site.

## Sauvegardes

- Chaque nuit à 2 h 30 (UTC), dans `/srv/zahfit/sauvegardes`, conservées 30 jours.
- Copiez-les régulièrement hors du serveur (depuis PowerShell) :

  ```powershell
  scp -r root@203.0.113.10:/srv/zahfit/sauvegardes "$HOME\zahfit-sauvegardes"
  ```

- Restaurer une sauvegarde (**remplace toutes les données actuelles**) :

  ```bash
  zahfit stop app planificateur
  zahfit exec -T postgres pg_restore -U postgres -d zahfit --clean --if-exists --no-owner --role=zahfit_owner < /srv/zahfit/sauvegardes/zahfit-AAAAMMJJ-HHMMSS.dump
  zahfit up -d
  ```

## En cas de problème

| Symptôme | Commande | Piste |
|---|---|---|
| Le site ne s'ouvre pas | `zahfit ps` | un service `unhealthy` ou arrêté : lire son journal |
| Erreur HTTPS | `zahfit logs caddy` | domaine mal pointé, ou port 80/443 bloqué par l'hébergeur |
| Page d'erreur ZAHFIT | `zahfit logs app` | lire la ligne `⨯ ZAHFIT …` |
| Tâches non exécutées | `zahfit logs planificateur` | `ÉCHEC` : lire le journal du site au même moment |
| Construction interrompue | `free -h` | mémoire insuffisante : VPS de 2 Go minimum |
