# Architecture — Serenity Livraison 3.0

## Frontend actuel

- `src/App.jsx` : routes, parcours client, livreur, restaurant, commerce, pharmacie, autres services et administration ; mode démonstration local.
- `src/styles/index.css` : design responsive et composants d'interface.
- `src/main.jsx` : point d'entrée React et enregistrement du service worker en production.
- `src/lib/supabase.js` : client Supabase prêt à être configuré avec les variables publiques `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.
- `public/manifest.webmanifest` : configuration PWA.
- `public/sw.js` : cache de l'app shell et gestion des événements push reçus.
- `public/assets/` : logos, icônes et images temporaires remplaçables.

## Backend prévu

- Supabase Auth : e-mail ou téléphone / mot de passe et OAuth Google.
- PostgreSQL : profils, candidatures, partenaires, catalogues, commandes, lignes de commande, étapes, QR, positions, tarifs, zones, notifications, paiements et audit.
- Supabase Storage ou Cloudflare R2 : photos colis et messages vocaux dans des espaces privés.
- Supabase Edge Functions : toutes les opérations sensibles listées dans `supabase/functions/README.md`.
- Supabase Realtime : statuts de commande et position du livreur pendant une mission active.

## Règles de sécurité

- Le navigateur n'est jamais l'autorité pour les rôles, prix, transitions, affectations, QR ou paiements.
- Le profil client est créé avec le rôle client par défaut. Les rôles professionnels sont activés après approbation serveur.
- Un seul profil administrateur est autorisé dans le schéma SQL.
- Les coordonnées de paiement du partenaire sont séparées du profil public.
- Les adresses privées, GPS et vocaux sont dans `delivery_private_instructions`, sans accès partenaire.
- Les QR sont à usage unique ; seul le serveur valide le hash et la transition attendue.
- Aucun paiement ne passe à « réussi » sans confirmation officielle vérifiée côté serveur.
- La clé Supabase `service_role`, les secrets SassPay et les secrets webhook ne sont jamais dans le frontend.

## Limite de la version actuelle

Les écrans et les parcours de démonstration utilisent le stockage local du navigateur. Le fichier SQL et le client Supabase sont des bases de connexion, pas une plateforme déjà reliée. Avant le lancement public, les opérations sensibles doivent être déplacées vers les Edge Functions et testées avec les politiques RLS.
