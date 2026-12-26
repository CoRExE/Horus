# Desktop 0.1.18 et Remote 1.4.16

Remote passe en 1.4.16, `versionCode` 40.

## Films et séries : Moviez remplace Vidzy

Le 25 décembre 2026, Vidzy a retiré ses lecteurs par identifiant TMDB
(`/movie/{tmdb}`, `/serie/{tmdb}/…`, `/api/{tmdb}` en 404) et `vidzy.cc`
ne répond plus (522). Plus aucun film ni série du catalogue ne se lisait.
L'enquête est dans `docs/AUDIT-FS2-2026-12-25.md`.

Les films et séries sont désormais lus par Moviez (`api.moviez.ac`), qui sert
un lecteur par identifiant TMDB devant des fichiers uqload.

- Le fournisseur lit le jeton signé du lecteur, l'échange contre le lien HLS
  avec le Referer Moviez, et recharge le lecteur une fois si le jeton a expiré
  (il vaut 15 minutes).
- Chaque langue proposée a un manifeste vérifié : Moviez fournit parfois un
  lien dont le fichier uqload a disparu.
- Une langue absente que Moviez remplace par la VF n'est pas proposée en double.
  Les langues de `/api/check` ne servent que si le type correspond, car une
  série qui partage l'identifiant d'un film y est décrite comme ce film.
- Les épisodes d'une série viennent des saisons TMDB de HorusApi
  (`/v1/details`), sans les épisodes spéciaux. Un épisode que Moviez n'a pas
  est signalé à la lecture.
- Les identifiants `vidzy::…` sont conservés : listes, historique et reprises
  restent valides sans migration.
- Les liens uqload se lisent sans en-tête particulier. Le jeton Vidzy (`gk`) et
  sa WebView de validation ne servent plus ; ce code reste en place.

## Constaté le 26 décembre 2026

- Desktop (bundle de débogage macOS) : Coco en VF et Breaking Bad S1E1 se
  lisent dans le lecteur intégré, avec les durées attendues. La VOSTFR de
  Breaking Bad S1E1, dont le fichier uqload renvoie 404, n'est pas proposée.
- Fournisseur seul : Coco VF et VOSTFR, Fight Club VF, Lucifer S6E10 VF et
  VOSTFR ; les épisodes absents (Lucifer S6E11, Breaking Bad S1E8) sont refusés.
- Non testés : la diffusion DLNA et Chromecast, l'application Android et
  Windows. Les liens uqload portent `i=0.0`, ce qui laisse penser qu'ils ne sont
  pas liés à l'adresse IP ; à confirmer en diffusant sur un téléviseur.
