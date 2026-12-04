# Edge Functions à créer avant production

Ces opérations doivent rester côté serveur. Ne pas les remplacer par des mises à jour directes depuis le navigateur.

1. `submit-partner-application` : demande d'inscription livreur / restaurant / commerçant / pharmacie / autre service.
2. `review-application` : approbation, refus ou suspension par l'administrateur unique.
3. `create-meal-order` : vérification des prix, établissement, plats, frais et création transactionnelle de commande.
4. `create-product-order` : vérification des prix, établissement, médicaments / produits, frais et création transactionnelle de commande.
5. `create-parcel-order` : vérification des adresses, stockage photo et création de demande.
6. `assign-delivery` : attribution manuelle ou automatique, contrôle d'une mission active + une mission en attente, sélection du trajet le plus court à partir de données GPS et d'un fournisseur d'itinéraires.
7. `confirm-pickup-qr` : vérification du hash, de la commande, du livreur, de l'étape, de l'expiration et de l'usage unique.
8. `confirm-handover-qr` : mêmes contrôles pour le QR du destinataire ; clôture de mission et arrêt du suivi GPS.
9. `update-courier-position` : accepte une position seulement pour le livreur affecté à une mission active.
10. `send-push-notification` : notifications selon les transitions de commande et abonnements push.
11. `sasspay-webhook` : vérification de signature et de référence officielle SassPay ; ne jamais marquer un paiement réussi à partir d'une redirection ou capture d'écran.
12. `delete-order-history` : export / suppression contrôlée des enregistrements et médias liés, avec journal d'audit.
13. `manage-home-announcements` : création, modification, suppression et expiration des annonces avec validation du format d’image.

Toutes les fonctions doivent valider le JWT, les rôles, les droits sur la commande, les montants, les transitions de statut et les données entrantes. Journaliser les actions administratives.
