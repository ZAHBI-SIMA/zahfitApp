# Accès de test (environnement local)

Ces comptes sont créés par `pnpm db:seed`, **uniquement sur votre base locale**. Le seed refuse de s'exécuter si `NODE_ENV=production`. Ne le lancez jamais sur un serveur accessible depuis Internet : le mot de passe ci-dessous est public.

- **URL** : http://localhost:3100/connexion
- **Mot de passe commun** : la valeur de `SEED_PASSWORD` dans [`.env.example`](../.env.example), recopiée dans votre `.env`

## Comptes

| E-mail | Rôle | Salle | Arrive sur | 2FA |
|---|---|---|---|---|
| `superadmin@zahfit.local` | Super Admin ZahDigit | toutes | `/super-admin` | **obligatoire** |
| `admin@pilote.zahfit.local` | Administrateur | Salle Pilote Cocody | `/admin` | **obligatoire** |
| `gerant@pilote.zahfit.local` | Gérant | Salle Pilote Cocody | `/admin` | **obligatoire** (peut rembourser) |
| `accueil@pilote.zahfit.local` | Réceptionniste | Salle Pilote Cocody | `/reception` | — |
| `coach@pilote.zahfit.local` | Coach | Salle Pilote Cocody | `/coach` | — |
| `compta@pilote.zahfit.local` | Comptable | Salle Pilote Cocody | `/admin` (lecture financière) | — |
| `adherent@pilote.zahfit.local` | Adhérent | Salle Pilote Cocody | `/member` | — |
| `admin@plateau.zahfit.local` | Administrateur | Démo Fitness Plateau | `/admin` | **obligatoire** |

### Double authentification (comptes marqués « obligatoire »)

À la première connexion, l'application ouvre `/securite/2fa` :

1. installez Google Authenticator, Microsoft Authenticator ou 2FAS sur votre téléphone ;
2. confirmez le mot de passe, puis scannez le QR Code ;
3. **notez les codes de secours** ;
4. saisissez le code à 6 chiffres.

Pour tester sans 2FA, mettez `ENFORCE_2FA="false"` dans votre `.env` (**local uniquement**).

Pour réinitialiser la 2FA d'un compte de démo, en tant que `postgres` sur la base `zahfit` :

```sql
DELETE FROM two_factors WHERE user_id = (SELECT id FROM users WHERE email = 'admin@pilote.zahfit.local');
UPDATE users SET two_factor_enabled = false WHERE email = 'admin@pilote.zahfit.local';
```

## Scénarios conseillés

| Scénario | Compte | Résultat attendu |
|---|---|---|
| Inscrire un adhérent avec un téléphone invalide, puis valide | accueil | Erreur sous le champ sans perte de saisie, puis fiche `ADH-00000x` |
| Importer un CSV (modèle téléchargeable sur la page Import) | admin | Aperçu à importer / doublon / erreur, puis import |
| Archiver puis restaurer un adhérent, consulter l'historique | admin | Historique « Inscription → Archivage → Restauration » |
| Ouvrir `/admin` avec le compte réceptionniste | accueil | Redirection vers `/reception` |
| Inviter un membre de l'équipe | admin | Lien d'activation affiché dans la **console du serveur** (`[mail:dev]`) |
| Se rétrograder soi-même / désactiver le dernier admin | admin | Refusé |
| Créer une salle, puis la suspendre avec un motif | superadmin | L'équipe de la salle voit « accès suspendu » |
| Comparer les adhérents des deux salles | admin pilote, puis admin plateau | Chaque salle ne voit que les siens (RLS) |
| Attribuer « Mensuel » + encaisser en Mobile Money **sans** référence, puis avec | accueil | Refus sans référence, puis abonnement « En cours » |
| Suspendre puis reprendre un abonnement | accueil | Statut « Suspendu », puis fin repoussée des jours gelés |
| Renouveler avant la fin | accueil | Le nouvel abonnement démarre le lendemain de la fin actuelle |
| Prolonger de 7 jours avec un motif / annuler un abonnement payé | gerant | Autorisé (bouton absent pour la réceptionniste) |
| Créer ou modifier une formule (prix, restrictions, jours de gel) | admin | Les abonnements déjà vendus gardent leur ancien prix |
| Consulter les listes « À renouveler », « Expirés », « En attente » | accueil ou admin | Listes de suivi à jour |
| Se connecter en adhérent | adherent | « Mon abonnement » avec le nombre de jours restants, et « Mes reçus » |
| Ouvrir un reçu depuis la fiche (lien REC-…) | accueil | PDF A5 aux couleurs de la salle |
| Activer le paiement partiel (Paramètres → Encaissements, acompte 50 %) | admin | Encaisser 10 000 sur 20 000 → abonnement actif, solde dans « Encaisser » |
| Rembourser une partie d'un paiement | gerant | Avoir AV-… émis, chiffre d'affaires du jour diminué |
| Journal des paiements + « Exporter » | compta | Fichier CSV qui s'ouvre dans Excel |

## Contrôle d'accès (QR Code et badge)

| Scénario | Compte | Résultat attendu |
|---|---|---|
| Ouvrir « Mon QR Code » | adherent | QR renouvelé toutes les 30 s, formule en cours affichée |
| Fiche de Kevin → « Émettre un badge », puis « Imprimer le badge » | accueil | Code `ZB-…` affiché une seule fois, carte imprimable |
| « Contrôle d'accès » → taper le code du badge + Entrée (comme une douchette) | accueil | Vert « ACCÈS AUTORISÉ », photo ou initiales, formule, fin |
| Rescanner aussitôt | accueil | Rouge « Déjà entré il y a moins de 60 min » (anti-passback) |
| Taper n'importe quoi | accueil | Rouge « Code non reconnu », passage tout de même journalisé |
| « Scanner avec la caméra » puis présenter le QR du téléphone de l'adhérent | accueil | Même résultat qu'avec la douchette (autoriser la caméra) |
| Renouveler puis révoquer le badge | accueil | L'ancien code est refusé (« Badge inconnu ou révoqué ») |
| Couper le Wi-Fi de l'appareil de l'accueil et scanner | accueil | Décision prise sur l'appareil, « 1 passage à synchroniser » ; envoyé au retour du réseau |
| Paramètres → Contrôle d'accès : anti-passback à 0 | admin | Deux scans rapprochés sont acceptés |
| « Fréquentation » | admin, gerant | Entrées par jour et par heure, motifs de refus, journal filtrable |
| Paramètres → « QR code de la salle » → « Affiche imprimée » | admin | QR affiché, bouton « Imprimer l'affiche » |
| « Mon QR Code » → « Scanner le QR de la salle » et viser l'affiche (autre écran) | adherent | Vert avec l'heure qui défile ; le passage s'annonce sur « Contrôle d'accès » de l'accueil |
| « Créer un nouveau code », puis rescanner l'ancienne affiche | admin, adherent | Rouge « Code non reconnu » |
| « Contrôle d'accès » (mode activé) → « Afficher en grand » | accueil | QR de la salle visible sur la page, puis en plein écran |
| Mode « Écran à l'accueil » → « Contrôle d'accès » → « Ouvrir l'écran dédié » | accueil | Code plein écran renouvelé toutes les 30 s ; une photo de plus de 2 min est refusée |

Sur l'appareil de l'accueil, l'écran de scan garde en cache les droits des adhérents (sans téléphone ni e-mail) pour fonctionner sans réseau. Utilisez un appareil réservé à l'accueil.

## Planning des cours

Le seed crée un planning de démonstration : 3 types de cours (Cross-training, Yoga, Zumba), 2 salles de cours et 4 cours réguliers animés par Serge Bamba (compte coach).

| Scénario | Compte | Résultat attendu |
|---|---|---|
| « Mes cours » | coach | Ses séances des 14 prochains jours |
| « Planning » → vue Semaine, puis un jour, flèches ← → | coach, accueil | Planning de la salle, en lecture |
| « Mon profil » : saisir `6h-12h` un jour, enregistrer | coach | Erreur sous le champ, saisie conservée |
| « Mon profil » : disponibilités au format `06:00-12:00, 17:00-21:00` | coach | « Profil enregistré » |
| Planning → « Cours réguliers, types et salles » → nouveau cours régulier | admin, gerant | 8 semaines de séances créées |
| Créer un cours au même moment pour le même coach ou la même salle | admin | Refusé : « Conflit le … » |
| Programmer un coach hors de ses disponibilités | admin | Refusé, avec le jour et l'heure |
| Cliquer une séance → la modifier (remplaçant, horaire) | admin | Séance marquée « Modifiée », conservée si le cours régulier change |
| Annuler une séance avec un motif, puis la rétablir | gerant | Barrée « Annulée — motif », puis rétablie |
| Arrêter un cours régulier à une date | admin | Séances suivantes retirées |
| Équipe → nom d'un membre | admin | Profil employé (spécialités, disponibilités) |

Les séances sont générées 8 semaines à l'avance. En production, appelez chaque jour `GET /api/cron/planning` avec l'en-tête `Authorization: Bearer <CRON_SECRET>` pour prolonger le planning.

## Réservations, présences et notifications

| Scénario | Compte | Résultat attendu |
|---|---|---|
| « Réservations » → « Réserver » sur une séance | adherent | La séance passe dans « Mes réservations », une place de moins |
| « Notifications » | adherent | « Réservation confirmée », puis « Tout marquer comme lu » |
| Annuler sa réservation moins de 2 h avant le cours | adherent | Refusé : « prévenez l'accueil » |
| Planning → une séance → « Inscrire un adhérent » avec `ADH-000005` | accueil | Inscrit ; e-mail de confirmation dans la console du serveur |
| Inscrire un adhérent déjà inscrit | accueil | « Déjà inscrit(e) à cette séance » |
| Séance pleine : inscrire un adhérent de plus | accueil | Mis en liste d'attente ; confirmé automatiquement si une place se libère |
| « Mes cours » → une séance → Présent / Absent (30 min avant le cours au plus tôt) | coach | Présence enregistrée, taux de présence sur 30 jours |
| Annuler une séance qui a des inscrits | admin, gerant | Réservations libérées, inscrits prévenus |
| Paramètres → Réservations des cours | admin, gerant | Fenêtre d'ouverture et délai d'annulation réglables |

En production, appelez toutes les heures `GET /api/cron/notifications` avec l'en-tête `Authorization: Bearer <CRON_SECRET>` : rappels d'échéance (J-7, J-3, J0) et nouvel essai des e-mails en échec.

## Support, onboarding et accès du support

| Scénario | Compte | Résultat attendu |
|---|---|---|
| Administration → « Support » → nouveau ticket | admin de la salle | Ticket #N « En attente du support » ; avis à `SUPPORT_EMAIL` s'il est défini |
| Super Admin → « Support » → ticket → note interne, puis réponse | superadmin | La salle ne voit pas la note ; la réponse passe le ticket en « Réponse attendue » et part par e-mail |
| La salle répond, puis « Clore le ticket » | admin de la salle | Retour « En attente du support », puis « Clos » (définitif) |
| Fiche salle → « Accès du support » → choisir un compte, motif, durée | superadmin | Espace de la salle affiché avec le bandeau rouge « consultation seule » ; toute modification et tout export refusés ; e-mail aux administrateurs |
| « Quitter l'accès » dans le bandeau | superadmin | Retour sur la fiche de la salle ; l'accès apparaît terminé dans Administration → Support |
| Super Admin → « Nouvelle salle », puis connexion de son administrateur | nouvel admin | Carte « Mise en route » sur le tableau de bord ; assistant en 5 étapes ; « Terminer » exige une formule |

Les salles existant avant ce sprint sont considérées comme déjà mises en route (pas d'assistant).

## Facturation ZahDigit

Conditions (modifiables dans `modules/billing/billing.rules.ts`) : **aucun frais d'installation** ; premier mois offert (30 jours) en mensuel comme en annuel ; en annuel, 2 mois de réduction la première année puis 12 mois ; factures payables sous 7 jours, lecture seule à J+7, suspension à J+15. La tâche quotidienne s'appelle avec `curl -H "Authorization: Bearer <CRON_SECRET>" http://localhost:3100/api/cron/facturation`. La première facture n'apparaît qu'à la fin du mois offert : les scénarios de paiement et de retard supposent donc une facture émise.

| Scénario | Compte | Résultat attendu |
|---|---|---|
| Super Admin → « Nouvelle salle » (forfait Business, formule annuelle) | superadmin | Salle en essai 30 jours, formule annuelle, aucune facture |
| Fiche de la salle → « Formule d'abonnement » → Mensuelle → « Enregistrer » | superadmin | Formule changée, tracée ; elle s'applique à la prochaine facture |
| Fiche de la salle → « Prolonger l'essai » | superadmin | Date de fin d'essai repoussée, tracée |
| Administration → « Abonnement ZAHFIT » → « Payer … (Mobile Money) » → « Simuler un paiement réussi » | admin de la salle | Facture réglée ; page `/facturation` : « Merci : facture réglée » |
| Facture impayée 8 jours après l'échéance, puis tâche quotidienne | — | Bandeau « Espace en lecture seule » ; toute modification refusée (les adhérents gardent leurs réservations) |
| 16 jours de retard, puis tâche quotidienne | — | Salle suspendue ; `/salle-suspendue` propose « Régler l'abonnement ZAHFIT » ; le paiement rétablit l'accès |
| Super Admin → « Facturation » → « Marquer réglée » (virement) ou « Annuler » | superadmin | Facture réglée ou annulée ; statut de la salle recalculé |
| Super Admin → tableau de bord | superadmin | MRR, attrition, essais, encours, transactions des salles, réussite des paiements |

Les salles existantes ont reçu un abonnement **actif** au déploiement, sans facture rétroactive.

## Forfaits SaaS

`pnpm db:seed` place la salle pilote en **Premium** et la salle « Démo Fitness Plateau » en **Starter**.

| Scénario | Compte | Résultat attendu |
|---|---|---|
| Menu de l'administration Plateau | admin@plateau | Ni Planning, ni Fréquentation, ni Messages, ni Boutique, ni Statistiques ; « Mon forfait » présent |
| Ouvrir `/admin/boutique` à la main | admin@plateau | Redirection vers « Mon forfait » avec l'explication du module manquant |
| « Mon forfait » | admin, gerant | Jauges d'usage (adhérents actifs, équipe, WhatsApp du mois) et comparatif des forfaits |
| Vitrine `/s/demo-plateau` | — | Formules affichées, sans bouton « S'inscrire en ligne » |
| Super Admin → « Forfaits SaaS » → modifier Starter (ex. 2 adhérents max.) | superadmin | Enregistré ; à la création du 3e adhérent actif : « Limite du forfait Starter » |
| Super Admin → Salles → Démo Fitness Plateau → « Changer de forfait » → Business | superadmin | Planning et Fréquentation apparaissent aussitôt dans le menu de la salle |
| Super Admin → « Nouvelle salle » | superadmin | Le choix du forfait est obligatoire |

Les tarifs des forfaits sont **indicatifs** : ajustez-les dans Super Admin → Forfaits SaaS.

## Boutique, statistiques et espace adhérent

`pnpm db:seed` crée une boutique de démonstration (eau, boisson énergétique, barre protéinée, gourde, location de serviette).

| Scénario | Compte | Résultat attendu |
|---|---|---|
| Accueil → « Boutique » → ajouter 2 eaux et 1 barre → « Encaisser » en espèces | accueil | Vente VTE-… enregistrée, lien « Imprimer le ticket » (PDF 80 mm), stock décrémenté |
| Même vente avec le code adhérent `ADH-000001` | accueil | L'achat apparaît dans l'historique de cet adhérent |
| Panier supérieur au stock disponible | accueil | Bouton « + » bloqué ; côté serveur : « Stock insuffisant » |
| Admin → « Boutique » → « Nouveau produit », puis « Réceptionner » 12 unités | gerant | Produit créé à 0, puis 12 en stock (mouvement « Réception ») |
| Ajuster −1 « Casse » | gerant | Stock 11, mouvement « Ajustement » avec motif |
| « Historique des ventes » → annuler une vente | gerant | Articles remis en stock ; en espèces, la somme sort de la caisse ouverte |
| Admin → « Statistiques » | admin, gerant, compta | Indicateurs comparés à la période précédente, recettes par formule, cours et produits les plus vendus, cohortes |
| Espace adhérent → « Renouveler en ligne » | adherent | Redirection vers le paiement simulé ; abonnement prolongé à la suite de l'actuel |
| Espace adhérent → « Historique » / « Mon profil » | adherent | Paiements et reçus, achats (tickets), passages, cours ; préférences WhatsApp/SMS/e-mail et coordonnées de la salle |

## Caisse et dépenses

La caisse ne concerne que les **espèces** : les paiements Mobile Money n'y entrent pas.

| Scénario | Compte | Résultat attendu |
|---|---|---|
| Accueil → « Caisse » → fond de 25 000 → « Ouvrir la caisse » | accueil | Caisse ouverte, fond initial affiché |
| « Encaisser » un abonnement en espèces | accueil | Le paiement apparaît dans les mouvements de la caisse |
| Retrait de 10 000 « Remise en banque » ; puis retrait de 1 000 000 | accueil | Le premier passe ; le second est refusé (« la caisse ne contient que… ») |
| « Compter et clôturer » avec un montant différent du théorique, sans explication | accueil | Refusé : l'écart doit être expliqué |
| Admin → « Caisse » → « Clôtures à valider » → valider | gerant | Caisse validée ; impossible de valider sa propre clôture (sauf l'admin) |
| « Détail » → « Z de caisse (PDF) » | gerant, compta | PDF : synthèse, mouvements, écart, signatures |
| Admin → « Dépenses » → nouvelle dépense en espèces avec photo de la facture | gerant, compta | Dépense au journal avec justificatif ; sortie de caisse si une caisse est ouverte |
| Annuler cette dépense (motif obligatoire) | gerant | Barrée ; le montant revient dans la caisse ouverte (contre-passation) |
| Joindre un fichier texte renommé en .pdf | gerant | Refusé : seul le contenu réel compte |
| Caisse → réglage « Refuser toute opération en espèces… » | gerant | Sans caisse ouverte, l'encaissement en espèces est refusé |

Le comptable consulte caisses, Z et exports mais n'ouvre ni ne clôture la caisse : il contrôle, il n'opère pas.

## WhatsApp, SMS et renouvellement en un clic

Les messages sont **simulés** en local : ils s'affichent dans le terminal de `pnpm dev` (`[whatsapp:dev]`, `[sms:dev]`). Un numéro se terminant par `0000` simule un échec définitif.

**Avant les scénarios SMS** (compte `admin`) : Paramètres → « Paiement en ligne et SMS » → SMS → fournisseur « Simulateur » → Enregistrer. Sans cela, aucun SMS ne part.

| Scénario | Compte | Résultat attendu |
|---|---|---|
| « Messages » → cocher WhatsApp et SMS → Enregistrer | admin | Canaux activés (le gérant voit l'état sans pouvoir le modifier) |
| Fiche d'un adhérent → cocher « WhatsApp », puis annuler une séance où il est inscrit | admin, gerant | Dans la console : `[whatsapp:dev] … zahfit_seance_annulee` ; ligne « Séance annulée » dans « Messages » |
| Adhérent avec SMS seulement | admin | Même scénario : SMS avec un lien `/desinscription/…` |
| Ouvrir le lien de désinscription, « Confirmer la désinscription » | — | « C'est noté » ; case SMS décochée sur la fiche, trace dans l'historique |
| Abonnement qui se termine dans 7 jours, puis `GET /api/cron/notifications` (avec `CRON_SECRET`) | — | Rappel avec un lien `/s/pilote-cocody/renouveler/…` |
| Ouvrir ce lien → « Payer … par Mobile Money » → « Simuler un paiement réussi » | — | « Merci … ! » ; nouvel abonnement à la suite de l'actuel ; le lien affiche ensuite « déjà payé » |
| Tableau de bord Super Admin | superadmin | Tableau « WhatsApp et SMS ce mois-ci » : volumes et coût par salle |

## Inscription et paiement en ligne (sans compte)

Chaque salle choisit son moyen de paiement. **Avant ces scénarios** (compte `admin`) : Paramètres → « Paiement en ligne et SMS » → Paiement en ligne → « Simulateur » → Enregistrer. Sans cela, l'inscription, le renouvellement et le paiement des commandes en ligne ne sont pas proposés. Le simulateur ne fait circuler aucun argent et n'existe pas en production.

| Scénario | Résultat attendu |
|---|---|
| Ouvrir http://localhost:3100/s/pilote-cocody | Vitrine de la salle avec ses formules actives |
| « S'inscrire » sur une formule, remplir le formulaire, accepter les conditions | Redirection vers le simulateur `/paiement-test/SBX-…` |
| « Simuler un paiement réussi » | « Bienvenue … ! », reçu REC-… ; dans la console : e-mail du reçu PDF + lien de création du mot de passe |
| Recommencer et « Simuler un échec » | « Le paiement n'a pas abouti », bouton « Réessayer », aucun abonnement activé |
| Côté salle (accueil ou admin) | L'adhérent apparaît ; le paiement en ligne figure au journal des paiements |
| `curl -H "Authorization: Bearer <CRON_SECRET>" http://localhost:3100/api/cron/paiements` | Résumé du rapprochement (tentatives expirées après 30 min) |

En local, sans `RESEND_API_KEY`, les e-mails (invitation, mot de passe oublié, souscription) ne partent pas : leur lien s'affiche dans le terminal de `pnpm dev`.

## Page de vente et souscription d'une salle (sans Super Admin)

Se déconnecter d'abord. Utiliser une adresse inventée (par exemple `gerant@test.local`).

| Scénario | Résultat attendu |
|---|---|
| Ouvrir http://localhost:3100/ | Page de vente ; les trois forfaits et leurs prix sont ceux de la console, avec le prix annuel ; aucun frais d'installation |
| « Choisir Business » (ou « Payer à l'année ») → remplir le formulaire, cocher les conditions | Le récapitulatif suit la formule choisie ; « Consultez vos e-mails » ; dans le terminal : `[mail:dev]` avec un lien `/souscrire/confirmer?jeton=…` |
| Ouvrir ce lien, choisir un mot de passe | Connexion automatique, « … est ouverte », « Premier mois offert jusqu'au … » avec la date et le montant de la première facture |
| Rouvrir le même lien | « Ce lien n'est plus valable » |
| Refaire une souscription avec la même adresse | Au moment du mot de passe : refus, « Vous administrez déjà une salle » |
| Console Super Admin → Salles | La nouvelle salle apparaît, journal « Souscription en ligne d'une salle » |

Avec `ENFORCE_2FA="true"`, la page de bienvenue demande d'activer la double authentification avant tout autre usage.
