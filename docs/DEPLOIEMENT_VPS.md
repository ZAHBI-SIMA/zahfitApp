# ZAHFIT — Mise en production sur un VPS Hostinger

L'hébergement Web mutualisé ne convient pas : il n'a pas de PostgreSQL et son système est trop ancien pour le compilateur natif de Next.js. Un VPS regroupe l'application, la base, les tâches planifiées et les sauvegardes sur une seule machine.

Tous les fichiers du serveur sont dans [deploy/vps](../deploy/vps) :

| Fichier | Rôle |
|---|---|
| `installer.sh` | Installation complète d'un VPS neuf, en une commande |
| `mettre-a-jour.sh` | Mise en ligne de la dernière version de `main` |
| `executer.sh` | Lance une commande (`pnpm …`) avec les variables de production |
| `zahfit.service` | Service systemd : démarrage automatique, relance en cas d'arrêt |
| `nginx.conf` | Point d'entrée Internet (HTTPS ajouté par Certbot) |
| `zahfit.cron`, `tache.sh` | Tâches planifiées de docs/EXPLOITATION.md |
| `sauvegarde.sh` | Sauvegarde quotidienne de la base, conservée 30 jours |

## 1. Commander le VPS

- **Offre** : KVM 2 (8 Go de mémoire) conseillé. KVM 1 (4 Go) suffit au démarrage, car le script ajoute 2 Go de mémoire d'échange pour la compilation.
- **Système** : modèle **Ubuntu 24.04**, sans panneau de contrôle.
- **Emplacement** : le plus proche des salles (Europe pour l'Afrique de l'Ouest).
- Choisissez un mot de passe root solide ou, mieux, ajoutez votre clé SSH dès la commande.
- Activez les **sauvegardes automatiques** du VPS proposées par Hostinger : elles copient tout le disque, y compris `/etc/zahfit`.

## 2. Faire pointer le domaine

L'adresse temporaire `*.hostingersite.com` appartient à l'hébergement Web et ne suit pas le VPS. Utilisez un domaine ou un sous-domaine à vous, par exemple `app.zahfit.ci`.

Dans la zone DNS du domaine (hPanel → Domaines → DNS), créez un enregistrement **A** :

| Type | Nom | Valeur |
|---|---|---|
| A | `app` (ou `@` pour le domaine nu) | adresse IP du VPS (hPanel → VPS → Aperçu) |

Attendez qu'il réponde (quelques minutes à quelques heures) avant l'étape 3, sinon le certificat HTTPS échouera :

```powershell
Resolve-DnsName app.zahfit.ci
```

## 3. Installer

Depuis PowerShell sur votre ordinateur :

```powershell
ssh root@ADRESSE_IP_DU_VPS
```

Puis, sur le VPS :

```bash
curl -fsSLO https://raw.githubusercontent.com/ZAHBI-SIMA/zahfitApp/main/deploy/vps/installer.sh
bash installer.sh app.zahfit.ci votre-email@exemple.ci
```

Comptez 10 à 15 minutes. L'e-mail ne sert qu'à Let's Encrypt (avis d'expiration du certificat). En lançant le script, vous acceptez les conditions de Let's Encrypt.

Le script :
1. installe Node.js 24, pnpm, PostgreSQL, Nginx, Certbot et le pare-feu ;
2. crée les rôles `zahfit_owner` (migrations, sauvegardes) et `zahfit_app` (application, toujours soumise au RLS), avec des mots de passe aléatoires. L'application ne se connecte jamais en superutilisateur ;
3. génère tous les secrets dans `/etc/zahfit/zahfit.env`, lisible par root et par le service uniquement ;
4. récupère le code, applique les migrations, compile et démarre le service ;
5. configure Nginx, HTTPS, le pare-feu (SSH, HTTP, HTTPS uniquement), les tâches planifiées et la sauvegarde nocturne.

Il peut être relancé sans risque : les rôles, les secrets et le certificat existants sont conservés.

## 4. Créer le compte Super Admin

```bash
sudo bash /srv/zahfit/app/deploy/vps/executer.sh pnpm admin:creer votre-email@exemple.ci "Équipe ZahDigit"
```

Le mot de passe (12 caractères minimum) est demandé deux fois et ne s'affiche pas. À la première connexion sur `https://app.zahfit.ci/connexion`, l'application impose la double authentification.

## 5. Compléter la configuration

Ouvrez le fichier des variables, renseignez vous-même les clés, puis redémarrez :

```bash
sudo nano /etc/zahfit/zahfit.env
sudo systemctl restart zahfit
```

| Variable | Sans elle |
|---|---|
| `RESEND_API_KEY`, `MAIL_FROM` | Aucun e-mail (reçus, invitations, mot de passe oublié) et souscription en ligne refusée. Le domaine de `MAIL_FROM` doit être vérifié chez Resend. |
| `SUPPORT_EMAIL` | L'équipe ZahDigit n'est pas avertie des tickets et des souscriptions |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` | Aucun message WhatsApp (modèles : docs/WHATSAPP_MODELES.md) |
| `ZAHDIGIT_LEGAL` | Mentions légales incomplètes sur les factures (RCCM, compte contribuable) |

`PAYMENT_PROVIDER` reste **vide** : le simulateur est refusé en production, et aucun prestataire réel n'est encore branché pour les factures ZahDigit. Les adhérents paient sur le compte Wave de leur salle.

## 6. Mettre le fichier des secrets à l'abri

`/etc/zahfit/zahfit.env` contient des clés **impossibles à recréer** :
- perdre `INTEGRATIONS_KEY` oblige chaque salle à ressaisir ses clés d'API ;
- perdre `ACCESS_QR_SECRET` invalide les QR d'entrée en cours ;
- perdre `BETTER_AUTH_SECRET` déconnecte tout le monde.

Copiez-le une fois dans votre gestionnaire de mots de passe. Ne le mettez **jamais** dans le dépôt Git, ni dans un e-mail ou une messagerie.

```powershell
scp root@ADRESSE_IP_DU_VPS:/etc/zahfit/zahfit.env .
```

Supprimez la copie locale une fois rangée.

## 7. Surveiller

Configurez un moniteur externe sur `https://app.zahfit.ci/api/sante`, comme décrit dans docs/EXPLOITATION.md (UptimeRobot ou équivalent, alerte par e-mail et SMS).

## 8. Mettre à jour

Après chaque `git push` sur `main` :

```bash
sudo bash /srv/zahfit/app/deploy/vps/mettre-a-jour.sh
```

Le script :
1. sauvegarde la base ;
2. arrête le site ;
3. installe les dépendances et applique les migrations ;
4. compile, redémarre et vérifie `/api/sante`.

Le site est coupé **3 à 5 minutes** : faites-le aux heures creuses. En cas d'échec, le site reste arrêté et le message indique quoi regarder.

## 9. Sauvegardes

- **Chaque nuit à 02:30 UTC** : `pg_dump` dans `/srv/zahfit/sauvegardes`, 30 jours conservés. Une sauvegarde supplémentaire précède chaque mise à jour.
- **Disque entier** : sauvegardes automatiques du VPS chez Hostinger (étape 1).
- **À faire** : une copie hors de chez Hostinger, chiffrée, comme l'exige docs/SAUVEGARDE.md. Sans elle, une panne grave chez l'hébergeur emporte la base et ses sauvegardes.

Restauration : procédure de docs/SAUVEGARDE.md.

## Commandes utiles

| Besoin | Commande |
|---|---|
| État du service | `systemctl status zahfit` |
| Journaux de l'application | `journalctl -u zahfit -f` |
| Journaux des tâches et sauvegardes | `journalctl -t zahfit-cron -n 50` |
| Redémarrer après un changement de variable | `sudo systemctl restart zahfit` |
| Lancer une tâche à la main | `sudo -u zahfit bash /srv/zahfit/app/deploy/vps/tache.sh facturation` |
| Lister les sauvegardes | `sudo ls -lh /srv/zahfit/sauvegardes` |
| Renouvellement HTTPS (automatique) | `sudo certbot renew --dry-run` |

## Sécurité du serveur

- Connectez-vous par **clé SSH**, puis désactivez la connexion par mot de passe (`PasswordAuthentication no` dans `/etc/ssh/sshd_config`, puis `sudo systemctl restart ssh`). Vérifiez d'abord que la clé fonctionne dans une seconde fenêtre.
- Seuls les ports 22, 80 et 443 sont ouverts. PostgreSQL et l'application n'écoutent que sur la machine elle-même.
- Les adresses `/api/cron/*` sont fermées depuis Internet : les tâches passent par l'intérieur du serveur.
- Appliquez les mises à jour du système chaque mois : `sudo apt update && sudo apt upgrade`.

## Ancien site sur l'hébergement Web

Le site créé sur l'hébergement Web Hostinger échouera à chaque compilation. Supprimez-le, ou déconnectez-le du dépôt GitHub dans hPanel, une fois le VPS en ligne.
