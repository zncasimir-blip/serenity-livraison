# Serenity Livraison — état du dossier livré

## Ce qui est présent dans cette version

- Interface responsive inspirée de la maquette de référence (rouge, blanc, bleu nuit, touches orange).
- Écran de lancement et présentation initiale.
- Accueil public avec annonces temporaires, défilement horizontal des établissements, pages Tout voir par catégorie, fiches publiques et catalogues / menus.
- Inscription client par e-mail ou téléphone et mot de passe ; création professionnelle en étapes séparées (profil, identifiants, candidature).
- Formulaires de candidature livreur, restaurant, commerce, pharmacie et autres services ; accès professionnel en attente jusqu’à validation administrateur.
- Connexion Google présentée dans l'interface, à activer après configuration OAuth.
- Panier mono-établissement, informations de destination et interface de paiement SassPay préparée (sans transaction réelle).
- Demande de livraison de colis avec photo compressée, adresse de récupération et destination, avec sélection facultative d’un commerçant partenaire comme expéditeur.
- Géolocalisation du navigateur et enregistrement d'un message vocal de 30 à 60 secondes maximum (selon les capacités du navigateur).
- Espaces client, livreur, restaurant, commerce, pharmacie, autres services et administration ; tableau de bord partenaire avec blocage des fonctions en attente de validation.
- QR de récupération présenté au restaurant et QR de remise présenté au client ; lecture par caméra via HTML5 QR scanner dans le prototype.
- Historique, statuts et notifications locales de démonstration ; annonces administrateur avec image au format bannière et expiration définie.
- Attribution manuelle et proposition automatique du livreur disponible le plus proche lorsque les positions GPS sont disponibles dans l’aperçu local ; limites d’une mission en attente par livreur.
- Réglage administrateur du tarif fixe ou du tarif selon distance.
- Export CSV des commandes et suppression de l'historique local.
- Manifeste PWA, icônes, service worker et mode standalone.
- Migration SQL de départ et fichier d'environnement exemple sans secrets.

## Ce qui n'est PAS encore connecté

Cette livraison est un prototype frontend avancé avec stockage local pour vérifier les écrans et les parcours. Elle ne constitue pas encore un service en production.

- Les comptes et données locales restent dans le navigateur de l'appareil. Le hash de mot de passe dans ce prototype ne remplace pas Supabase Auth.
- L'authentification Google est un bouton d'attente : OAuth doit être configuré dans Supabase et Google Cloud.
- Les QR codes du prototype sont générés et le scan caméra fonctionne sur les navigateurs qui prennent en charge BarcodeDetector ; la validation sécurisée à usage unique doit être effectuée par une fonction serveur et une base partagée.
- Les annonces de la page d’accueil sont stockées localement dans cette version de démonstration. Le format de bannière demandé est contrôlé (ratio 20:7, minimum 1200 × 420) et la durée de publication est configurable en heures ; les annonces expirées sont masquées automatiquement.
- Les notifications sont locales dans le prototype ; le bouton de demande d’autorisation et le gestionnaire push du service worker sont présents, mais les abonnements push et l’envoi serveur restent à connecter. Les notifications push réelles nécessitent service worker, abonnement push, serveur et gestion des autorisations.
- La carte affichée est une maquette visuelle. Le GPS de l'appareil fonctionne pour récupérer une position, mais la position du livreur n'est pas encore partagée en temps réel entre appareils.
- L'enregistrement vocal est local au navigateur. Le stockage distant protégé et sa suppression automatique doivent être connectés.
- Aucun paiement réel n'est déclenché. SassPay est désormais le prestataire prévu dans l’interface pour préparer le paiement des produits ; les frais de livraison restent à régler au livreur à la livraison dans le parcours de démonstration. Son API, les identifiants marchands, les webhooks signés et le parcours de confirmation restent à intégrer après réception et validation de la documentation officielle.
- Dans l’aperçu local, une attribution automatique de proximité est préparée si la position GPS du livreur disponible et celle de l’établissement / du point de récupération sont présentes sur le même navigateur ; elle utilise une distance géographique approximative à vol d’oiseau. L’attribution fiable entre appareils et le choix du trajet routier le plus court nécessitent géolocalisation partagée, géocodage, fournisseur d’itinéraire et fonction serveur.
- Les délais de réattribution, notifications administrateur et politiques de litige/annulation restent à paramétrer.
- Les zones de livraison sont volontairement vides : aucune ville ni aucun quartier n'a été figé.

## Sécurité avant ouverture publique

1. Créer le projet Supabase et appliquer/revoir les migrations SQL.
2. Appliquer les migrations dans l’ordre `001`, `002`, `003`, puis `004`. Activer Auth et les méthodes e-mail + Google ; utiliser des comptes admin créés par procédure serveur/invitation, jamais un bouton public en production.
3. Revoir et tester toutes les politiques RLS avec des comptes distincts client, livreur, restaurant, commerçant et admin.
4. Déplacer les transitions de commande, les QR, les affectations, les tarifs et tous les secrets vers des Edge Functions/backend.
5. Configurer les secrets SassPay côté serveur et vérifier les paiements uniquement via webhook signé et vérification serveur.
6. Mettre en place stockage privé, URLs signées, règles d'accès, limites de taille et durée de conservation pour photos/vocaux.
7. Configurer notifications push, GPS temps réel et calcul de trajet. Le suivi live inter-appareils n’est pas actif dans l’aperçu local.
8. Tester sur Android et iOS, notamment arrière-plan GPS, notifications, caméra et microphone.
9. Configurer sauvegardes, journal d'audit, politique de confidentialité et conditions d'utilisation.

## Démarrage local

Prérequis : Node.js LTS récent.

```powershell
npm.cmd install
npm.cmd run dev
```

Ouvrir l'URL locale affichée par Vite. Pour vérifier la compilation :

```powershell
npm.cmd run build
npm.cmd run preview
```

Le mode aperçu stocke les données dans le navigateur. Pour réinitialiser les données de test, utiliser l'action de réinitialisation prévue dans l'espace administrateur, ou effacer les données du site depuis le navigateur.

## Première configuration administrateur dans l'aperçu

1. Ouvrir `/admin`.
2. Choisir « Configurer le premier administrateur ».
3. Saisir le nom, l'adresse e-mail et le mot de passe choisis par le propriétaire.
4. Se connecter avec ces identifiants.

Cette procédure ne vaut que pour la démonstration locale. En production, le compte administrateur doit être créé côté serveur / Supabase Auth avec une invitation contrôlée et un rôle attribué par un administrateur système ; ne jamais utiliser une création de rôle admin publique.

## Point de vigilance — intégration SassPay multi-partenaires

L’interface prépare le choix de SassPay, mais aucun paiement SassPay n’est déclenché dans cette version. Avant l’activation, Serenity devra confirmer auprès de SassPay les modalités d’encaissement et, si nécessaire, de reversement aux établissements partenaires, puis intégrer les API et webhooks officiels côté serveur. Aucun paiement ne sera affiché comme réussi sans confirmation officielle vérifiée côté serveur.
