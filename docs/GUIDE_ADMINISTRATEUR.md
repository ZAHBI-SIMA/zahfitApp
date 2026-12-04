# ZAHFIT — Guide de l'administrateur de salle

Ce guide s'adresse au propriétaire ou au gérant d'une salle. Il suit l'ordre d'une mise en service, puis la vie quotidienne de l'établissement.

## 1. Premiers pas

**Ouvrir votre salle en ligne** : sur la page d'accueil de ZAHFIT, « Ouvrir ma salle » → choisissez la formule (mensuelle ou annuelle) et un forfait, laissez vos coordonnées, puis ouvrez le lien reçu par e-mail (valable 24 h, une seule fois) et choisissez votre mot de passe. Votre salle est créée à ce moment-là, avec le premier mois offert (30 jours) et sans frais d'installation. Une adresse e-mail n'ouvre ainsi qu'une salle : pour une seconde, contactez ZahDigit. Si ZahDigit a créé la salle pour vous, commencez au point 1.

1. **Activer votre compte** : ouvrez le lien reçu par e-mail (valable 24 h) et choisissez un mot de passe d'au moins 10 caractères.
2. **Activer la double authentification** (obligatoire pour l'administrateur et le gérant) : scannez le QR code avec une application d'authentification (Google Authenticator, Microsoft Authenticator…) et **conservez les codes de secours** en lieu sûr.
3. **Mise en route** : la carte « Mise en route de votre salle » du tableau de bord ouvre un assistant en 5 étapes. Chaque étape est cochée dès que la donnée existe, même si vous la saisissez depuis le menu :
   - **Votre salle** : téléphone, adresse, horaires d'ouverture (ils limitent aussi l'entrée par QR code) ;
   - **Formules** : au moins une formule en vente (obligatoire : sans formule, rien ne peut être vendu) ;
   - **Adhérents** : importez votre fichier existant (Excel .xlsx ou CSV) ou inscrivez vos premiers adhérents ;
   - **Moyens de paiement** : paiement en plusieurs fois, acompte minimum, mention légale des reçus (RCCM, compte contribuable) ; pour le paiement en ligne et les SMS, ajoutez vos clés (section 6) ;
   - **Équipe** : invitez la réception, les coachs, le comptable.

Une étape sans objet pour votre salle peut être passée ; vous y reviendrez à tout moment depuis le menu.

## 2. Adhérents et abonnements

- **Inscrire** : Adhérents → « Nouvel adhérent ». Le numéro de téléphone est unique dans la salle (pas de doublon).
- **Importer** : Adhérents → « Importer » ; le fichier est d'abord **analysé** (lignes valides, doublons, erreurs), rien n'est enregistré avant votre confirmation.
- **Vendre un abonnement** : fiche de l'adhérent → choisir la formule. L'abonnement est **actif dès que le paiement atteint l'acompte** fixé dans les réglages.
- **Geler, prolonger, annuler** : depuis la fiche de l'abonnement. Le gel est limité par la formule ; une annulation est motivée et tracée.
- **Listes utiles** (Abonnements) : à renouveler sous 7 jours, expirés, en attente de paiement.

## 3. Encaissements, reçus et caisse

- Chaque paiement produit un **reçu numéroté sans trou** (REC-000001…), téléchargeable en PDF et envoyé par e-mail si l'adhérent a une adresse.
- **Remboursement** (administrateur ou gérant, double authentification) : depuis le paiement, motif obligatoire ; un reçu d'avoir est émis.
- **Caisse** : ouverture avec fond de caisse, encaissements en espèces automatiques, apports et retraits, clôture avec comptage et écart expliqué, **validation par le gérant**, Z de caisse en PDF. Option « caisse obligatoire » : aucun encaissement en espèces sans caisse ouverte.
- **Exports comptables** : Paiements, Dépenses et Caisse proposent un export CSV par période (s'ouvre dans Excel).

## 4. Dépenses et boutique

- **Dépenses** : catégories personnalisables, justificatif photo ou PDF (5 Mo), annulation motivée.
- **Boutique** (selon forfait) : catalogue avec miniature facultative par produit (JPEG, PNG ou WebP, 5 Mo maximum), réceptions de marchandise, ajustements de stock, alertes de seuil ; la vente au comptoir produit un ticket numéroté.
- **Vitrine publique** : dans Paramètres, modifiez l'accroche et l'image de bannière, la présentation « À propos », puis choisissez d'afficher des témoignages ou une FAQ (8 entrées maximum). Le lien « Voir la page publique » ouvre la vitrine ; si le forfait inclut la Boutique, son catalogue public y est également accessible. Les commandes restent à prendre directement auprès de la salle.
- **Sections supplémentaires** : Paramètres → « Page publique ». Ajoutez jusqu'à 8 blocs : texte et image, cartes, galerie (8 photos), questions fréquentes, témoignages ou appel à l'action. Pour chacun : titre, texte, bouton, couleur de fond, emplacement (avant ou après les formules), ordre et lien dans le menu. Une section est d'abord un **brouillon** : cochez « Visible » pour la publier. Photos : JPEG, PNG ou WebP, 2 Mo maximum. Dès qu'une section est publiée, la section FAQ ou témoignages des paramètres, si elle est vide, n'est plus affichée.

## 5. Planning, réservations et accès

- **Planning** : salles de cours, types de cours, cours réguliers (le planning est prolongé automatiquement sur 8 semaines) ou séances ponctuelles.
- **Réservations** : ouverture N jours avant la séance, annulation libre jusqu'à N heures avant (Paramètres). Liste d'attente et présences pointées par le coach.
- **Contrôle d'accès** : QR code dynamique dans l'espace de l'adhérent (impossible à photocopier) ou badge physique révocable ; anti-retour configurable (60 min par défaut). L'écran de scan fonctionne aussi **hors connexion** et se synchronise ensuite.
- **QR code de la salle** (Paramètres → « QR code de la salle ») : l'adhérent le scanne avec son téléphone et valide lui-même son entrée, avec les mêmes règles qu'à l'accueil. Désactivé par défaut ; deux modes :
  - **Affiche imprimée** : à coller à l'entrée, sans matériel. Quelqu'un qui la photographie peut valider à distance : « Créer un nouveau code » annule toutes les anciennes affiches et photos.
  - **Écran à l'accueil** : le code change toutes les 30 secondes (accepté environ 2 minutes). Pour une tablette à l'entrée, ouvrez « Contrôle d'accès » → « Ouvrir l'écran dédié ». La tablette reste connectée à un compte d'accueil : placez-la hors de portée ou activez le mode kiosque.
  - Dans les deux modes, le QR de la salle est affiché sur la page « Contrôle d'accès » ; « Afficher en grand » le met en plein écran pour que l'adhérent le scanne.
  - Les passages validés par téléphone s'annoncent sur l'écran « Contrôle d'accès » (nom et photo) en quelques secondes. Contrairement au scan à l'accueil, ce sens exige que le téléphone de l'adhérent ait du réseau.
  - Le QR contient l'adresse publique de l'application (`APP_URL`) : réimprimez l'affiche si elle change.

## 6. Communication

- **Messages** (selon forfait) : rappels d'échéance par WhatsApp, avec repli SMS ; lien de **renouvellement en un clic** par Mobile Money. Seuls les adhérents ayant donné leur accord reçoivent des messages ; chacun peut se désinscrire.

### Vos comptes de paiement et de SMS

Paramètres → « Paiement en ligne et SMS » (administrateur seulement). Vos clés sont chiffrées et ne sont jamais réaffichées : un champ secret laissé vide garde la valeur enregistrée. **Sans clé, le service est désactivé** pour votre salle.

- **Paiement en ligne (Wave Business)** : l'argent arrive sur votre compte marchand.
  1. Dans le portail Wave Business, créez une clé API avec l'accès « Checkout ».
  2. Créez un webhook avec l'adresse affichée dans Paramètres et les événements `checkout.session.completed` et `checkout.session.payment_failed`.
  3. Collez la clé API et le secret du webhook, puis enregistrez.
  4. Faites un premier paiement d'un petit montant et vérifiez le reçu. Évitez de retirer la clé tant que des paiements sont en cours.
- **SMS** : choisissez Orange, Twilio ou Infobip et saisissez les identifiants de votre compte, puis activez le canal SMS dans « Messages ». Les SMS sont facturés par votre fournisseur ; le coût affiché dans ZAHFIT est une estimation.

## 7. Équipe et rôles

| Rôle | Peut | Ne peut pas |
|---|---|---|
| Administrateur | Tout, dont l'équipe et la facturation | — |
| Gérant | Gestion commerciale et financière, remboursements, validation de caisse | Gérer l'équipe, régler l'abonnement ZAHFIT |
| Réceptionniste | Inscriptions, encaissements, scan, boutique, caisse | Rembourser, archiver, voir les rapports financiers |
| Coach | Ses cours, présences, son profil | Voir l'annuaire et les finances |
| Comptable | Recettes, dépenses, rapports, journal d'audit | Encaisser, rembourser, tenir la caisse |

Un accès désactivé est coupé immédiatement. Le dernier administrateur actif ne peut pas être désactivé.

## 8. Abonnement ZAHFIT, forfait et support

- **Mon forfait** : modules inclus et limites (adhérents actifs, comptes d'équipe, WhatsApp par mois).
- **Abonnement ZAHFIT** : vous ne payez que votre abonnement, après le premier mois offert. En **mensuel**, une facture chaque mois ; en **annuel**, une facture par an, avec 2 mois de réduction la première année (10 mois payés), puis 12 mois. Pour changer de formule, contactez le support : le changement s'applique à la facture suivante. Factures ZahDigit et paiement par Mobile Money. Une facture impayée entraîne la **lecture seule à 7 jours** de retard, puis la **suspension à 15 jours** ; le paiement rétablit l'accès immédiatement. Les adhérents gardent leurs réservations pendant la lecture seule.
- **Support** : ouvrez un ticket (thème, priorité, description) ; la réponse arrive dans l'application et par e-mail. Le support reste joignable même en lecture seule ou suspendu.
- **Accès du support** : pour diagnostiquer un problème, ZahDigit peut afficher votre espace tel que le voit un membre de votre équipe, **en consultation seule**, 2 heures au plus. Vous êtes prévenu par e-mail et chaque accès figure dans Administration → Support.

## 9. Bonnes pratiques de sécurité

- Un compte par personne, jamais de mot de passe partagé ; désactivez un compte dès le départ d'un employé.
- Validez les clôtures de caisse chaque jour ; un écart se justifie le jour même.
- Consultez l'état du service sur la page **/statut** en cas de doute.

## Vidéos courtes (plan de tournage)

Chaque vidéo dure moins de 2 minutes, filmée sur la salle de démonstration :

1. Activer son compte et la double authentification.
2. Mise en route : les 5 étapes de l'assistant.
3. Inscrire un adhérent et vendre un abonnement.
4. Encaisser, imprimer un reçu, rembourser.
5. Ouvrir et clôturer la caisse.
6. Scanner un QR code à l'accueil (y compris hors connexion).
7. Créer un cours régulier et suivre les réservations.
8. Régler une facture ZAHFIT et ouvrir un ticket de support.
