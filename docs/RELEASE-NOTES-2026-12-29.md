# Desktop 0.1.20 et Remote 1.4.17

Remote passe en 1.4.17, `versionCode` 41. Pas de changement de lecture ni de
fournisseur : Moviez reste la source des films et séries.

## Nouvelle interface

Desktop et Remote adoptent une direction artistique de terminal
d'intervention, commune aux deux applications.

- Polices Orbitron (titres) et Share Tech Mono (texte), embarquées : aucune
  requête réseau pour les charger.
- Panneaux HUD, textes qui se « déchiffrent » depuis des caractères aléatoires
  et animations d'assemblage à l'ouverture et à la fermeture des écrans et des
  fenêtres.
- Remote : écran de démarrage refait (le panneau HORUS s'assemble une fois les
  polices prêtes, puis se replie) ; en-tête, cartes, liste d'épisodes, fiche,
  clavier, diffusion et lecteur restylés.
- Les animations respectent le réglage « réduire les animations » du système.

## Couleur principale au choix

- Nouveau réglage dans les deux applications : six couleurs proposées (cyan par
  défaut, vert, ambre, bleu, violet, blanc), ou une couleur libre sur Desktop.
- Une couleur n'est acceptée que si elle reste lisible sur le fond quasi noir
  (contraste d'au moins 7:1). Une valeur enregistrée devenue invalide revient
  au cyan.
- Le magenta n'est pas proposé : il reste réservé aux actions dangereuses.

## Constaté le 29 décembre 2026

- `pnpm check` (typecheck et tests du core, de Remote, de l'API et de Desktop)
  réussi, avec les nouveaux tests de la couleur principale et des animations.
- Non vérifié avant la release : l'apparence à l'écran sur Desktop et Android ;
  à contrôler sur les brouillons avant publication.
