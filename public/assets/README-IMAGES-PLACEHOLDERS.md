# SERENITY LIVRAISON — guide des images placeholders

Tous les fichiers ci-dessous sont des **placeholders temporaires**. Ils permettent de développer et prévisualiser l'application avant de recevoir les images officielles.

## Règle de remplacement
Conserve exactement le nom, le chemin et le format du fichier. Remplace simplement son contenu par ton image officielle. Si tu changes le nom ou le chemin, il faudra également modifier les références dans le code.

Les fichiers de logo doivent être des PNG avec fond transparent (canal alpha). Les images photo peuvent être JPG ou WebP, mais garde l'extension actuelle tant que le code n'est pas modifié.

| Chemin exact | Dimensions | Format | Usage |
|---|---:|---|---|
| `public/assets/logos/serenity-logo-horizontal.png` | 1200 × 400 px | PNG transparent | Logo principal, en-tête |
| `public/assets/logos/serenity-logo-horizontal-white.png` | 1200 × 400 px | PNG transparent | Logo blanc pour fonds foncés |
| `public/assets/logos/serenity-logo-splash.png` | 900 × 900 px | PNG transparent | Écran de démarrage |
| `public/assets/app-icons/serenity-app-icon-1024.png` | 1024 × 1024 px | PNG | Icône source de l'application |
| `public/assets/app-icons/serenity-app-icon-512.png` | 512 × 512 px | PNG | Icône PWA / installation |
| `public/assets/app-icons/serenity-favicon-64.png` | 64 × 64 px | PNG | Icône d'onglet navigateur |
| `public/assets/illustrations/livreur-illustration-placeholder.png` | 900 × 1100 px | PNG | Illustration du livreur ; idéalement fond transparent |
| `public/assets/illustrations/moto-livraison-placeholder.png` | 1200 × 800 px | PNG | Illustration de moto ; idéalement fond transparent |
| `public/assets/restaurants/restaurant-cover-placeholder.jpg` | 1200 × 800 px | JPG | Photo de couverture restaurant |
| `public/assets/products/product-placeholder.jpg` | 800 × 800 px | JPG | Photo carrée d'un plat ou produit |
| `public/assets/avatars/avatar-placeholder.jpg` | 512 × 512 px | JPG | Avatar de profil par défaut |
| `public/assets/ui/empty-state-placeholder.png` | 900 × 650 px | PNG | Illustration des écrans vides |

## Conseils pour tes vrais fichiers
- **Logo principal :** version horizontale, lisible sur fond blanc, marges transparentes raisonnables.
- **Logo blanc :** mêmes proportions, texte et symbole blancs, prévu pour fond rouge ou sombre.
- **Logo splash :** version centrée/symbole seul, sans slogan trop petit.
- **Icône application :** symbole seul, sans texte fin, centré dans un carré ; éviter de coller le dessin aux bords.
- **Illustrations :** PNG transparent, sujet entièrement visible, sans texte intégré.
- **Photos :** JPG ou WebP, sujet bien cadré, bonne luminosité, éviter les textes et filigranes.

## À ne pas remplacer
Ne remplace pas les icônes Lucide utilisées pour les boutons, la navigation, les statuts ou les actions. Elles sont des icônes d'interface, pas des logos d'entreprise.

## Où les images sont utilisées
- `src/App.jsx` affiche le logo horizontal dans l'en-tête et le logo de démarrage.
- `src/App.jsx` utilise les illustrations, photos de restaurants et photos de plats dans les écrans client et partenaire.
- `index.html` référence le favicon.
- Les autres images sont disponibles dans `public/assets/` pour les pages métier à développer.
