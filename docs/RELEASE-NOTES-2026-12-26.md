# Desktop 0.1.19 et Remote 1.4.16

Remote passe en 1.4.16, `versionCode` 40. Desktop 0.1.18 n'a pas été publiée :
son build macOS Intel n'a pas abouti (voir « Intégration continue »). Le tag
`desktop-v0.1.18` reste sans release publiée ; 0.1.19 contient le même code.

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

## Intégration continue

- Le build macOS Intel de 0.1.18 est resté bloqué sur `brew install ffmpeg`
  jusqu'à la limite de 90 minutes. Homebrew ne fournit plus de binaire
  précompilé de FFmpeg pour les Mac Intel (tier 3) : le runner compilait
  FFmpeg et ses dépendances depuis les sources.
- Sur macOS, la release génère désormais les vidéos de test avec le FFmpeg
  embarqué, compilé à l'étape précédente, sans Homebrew.
- Ce binaire LGPL n'a pas `libx264` : le générateur se rabat alors sur
  l'encodeur MPEG-4 intégré et répète ses en-têtes à chaque image clé, pour
  que les segments HLS restent lisibles seuls. Les tests ne font que copier
  les flux ; avec `libx264` (Homebrew, Linux, Windows), rien ne change.
- Les vérifications de pull request tournent sur macOS arm64 et gardent
  FFmpeg de Homebrew, qui y a toujours un binaire précompilé.

## Constaté le 26 décembre 2026

- Desktop (bundle de débogage macOS) : Coco en VF et Breaking Bad S1E1 se
  lisent dans le lecteur intégré, avec les durées attendues. La VOSTFR de
  Breaking Bad S1E1, dont le fichier uqload renvoie 404, n'est pas proposée.
- Fournisseur seul : Coco VF et VOSTFR, Fight Club VF, Lucifer S6E10 VF et
  VOSTFR ; les épisodes absents (Lucifer S6E11, Breaking Bad S1E8) sont refusés.
- Test média (`media_integration`) réussi en local avec le FFmpeg embarqué
  arm64 et les vidéos MPEG-4, puis avec FFmpeg de Homebrew et `libx264`.
- Non testés : la diffusion DLNA et Chromecast, l'application Android et
  Windows. Les liens uqload portent `i=0.0`, ce qui laisse penser qu'ils ne sont
  pas liés à l'adresse IP ; à confirmer en diffusant sur un téléviseur.
