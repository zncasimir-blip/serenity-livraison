# Modifications appliquées — Serenity Livraison

Cette version conserve le projet d'origine et ajoute les évolutions demandées.

## Comptes et candidatures
- Création de compte en étapes : choix du profil, identifiants e-mail ou téléphone, puis dossier professionnel.
- Profils disponibles : client, livreur, restaurant, commerce, pharmacie et autre service.
- Les candidatures professionnelles ouvrent directement l'espace correspondant.
- Un écran modal indique l'examen de la candidature et le délai minimal de 24 heures ; les fonctions de gestion restent verrouillées jusqu'à l'approbation.
- Dossier livreur : quartiers desservis et pièces d'identité recto/verso. Dossier « autre service » : pièces d'identité recto/verso.

## Espaces et navigation
- Accueil du compte réorganisé autour de « Mon compte Serenity », sans salutation « Bonjour ».
- Raccourcis directs pour commandes, statistiques et historique.
- Menu latéral compact pour profil, notifications, paramètres et déconnexion rouge en bas.
- Suppression de la déconnexion dans la barre supérieure ; la cloche reste accessible et ouvre les notifications du compte connecté.
- Espaces adaptés aux clients, livreurs, établissements et gérant.

## Découverte et catalogues
- Défilement horizontal des établissements sur l'accueil et bouton « Tout voir » par catégorie.
- Pages dédiées aux restaurants, commerces, pharmacies et autres services.
- Logos circulaires en haut des pages de catégorie, puis produits / plats avec image, établissement, nom, prix et nombre d'établissements proposant le même article.
- Pages publiques d'établissement et gestion de menus / catalogues.
- Ajout au panier pour les produits des différentes catégories.

## Gérant et professionnels
- Statistiques générales et listes de livreurs / établissements.
- Actions de suppression pour les livreurs et les établissements.
- Gestion des annonces d'accueil : image au ratio 20:7 (minimum 1200 × 420), durée de publication en heures, durée d'affichage dans le carrousel, modification du titre, activation / désactivation et suppression.
- Gestion des publications professionnelles : ajout, modification du prix, retrait / remise en ligne et suppression.
- Gestion du profil public de l'établissement, de son logo et de son adresse GPS.

## Livraison et paiement
- Récupération d'une commande restaurant / commerce depuis l'adresse enregistrée de l'établissement.
- Destination préremplie par la géolocalisation, modifiable par le client ; nom et téléphone du destinataire restent facultatifs pour les commandes.
- Message vocal avec écoute avant confirmation.
- Formulaire colis simplifié, avec photo, adresses, positions GPS, téléphone facultatif et message vocal ; le nom du destinataire n'est pas demandé.
- Affichage du contact de l'établissement et ouverture d'un itinéraire pour le livreur.
- Attribution automatique de proximité dans l'aperçu local lorsque les positions GPS sont disponibles ; attribution manuelle conservée côté gérant.
- Interface SassPay préparée à la place de Wave. Aucun paiement réel n'est lancé sans intégration API et vérification serveur.

## Limites à connaître
Le projet fourni reste un prototype frontend utilisant le stockage local. Les notifications push réelles, les comptes partagés entre appareils, le suivi GPS temps réel, le calcul routier exact, la validation QR sécurisée côté serveur et les transactions SassPay nécessitent la configuration du backend Supabase / services externes. Les migrations SQL complémentaires sont dans `supabase/migrations/` et doivent être appliquées dans l'ordre 001 à 004.
