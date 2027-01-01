# Desktop 0.1.21 et Remote 1.4.18

Remote passe en 1.4.18, `versionCode` 42. Moviez reste la source des films et
séries.

## Langue préférée

- Nouveau réglage dans les deux applications : VF (par défaut), VOSTFR ou VO.
  Il vaut pour les films, les séries et les animés.
- Desktop : la fiche d'un titre coche d'office la langue préférée. Si elle
  manque, c'est la plus proche qui est cochée (pour la VO ou la VOSTFR,
  l'audio d'origine passe avant la VF).
- Remote : la fenêtre « Choisir la version » s'ouvre avec cette langue cochée,
  et un bouton « Lire en … » lance la lecture. Un titre proposé seulement en VF
  démarre toujours directement.

## Langue et qualité des sources multilingues

- Desktop : sur une source qui contient plusieurs langues, la piste de la
  version choisie devient la piste par défaut (français pour la VF, langue
  d'origine pour la VO et la VOSTFR), en lecture comme en diffusion.
- Desktop : les téléchargements prennent la meilleure qualité disponible au
  lieu de la plus basse (360p), avec chaque piste audio étiquetée par sa
  langue. La préparation d'un téléchargement peut être annulée.
- Remote : la piste audio suit aussi la version choisie, en téléchargement
  hors ligne, en « télécharger puis diffuser », sur Chromecast et dans le
  lecteur du téléphone. La diffusion DLNA en direct garde le son intégré à la
  vidéo.

## Sources au son tronqué écartées

Certains fichiers VF hébergés par uqload ont une piste audio bien plus courte
que la vidéo : Harry Potter et la Coupe de Feu (41 min de son pour 2 h 37),
Harry Potter à l'école des sorciers (1 h 09 pour 2 h 32), Dune : Deuxième
partie (1 h 31 pour 2 h 46). L'image se figeait là où le son s'arrête.

- Avant de proposer une version, Horus compare la durée de sa piste audio à
  celle de la vidéo. Si le son en couvre moins de 90 % et qu'il manque plus de
  deux minutes, la version est écartée et la suivante (VOSTFR, VO) est
  proposée.
- Si toutes les versions sont touchées, le message l'explique (« Piste audio
  incomplète chez l'hébergeur »).

## Remote : téléchargements hors ligne

- La conversion en MP4 après téléchargement passe d'environ 25 minutes à une
  douzaine de secondes pour un film de 2 h 40 (Galaxy S21) : les pistes sont
  recopiées telles quelles au lieu de passer par Media3 Transformer, qui reste
  utilisé en secours.
- Un film préparé pour la télé reste dans « Hors ligne » même si la diffusion
  échoue : il n'est plus à retélécharger.
- Les journaux Android notent le débit de téléchargement et la durée de la
  conversion (lignes `[Perf]`).

## Constaté le 1er janvier 2027

- `pnpm check` (typecheck et tests du core, de Remote, de l'API et de Desktop)
  réussi, avec les tests de la langue préférée, des sources multilingues et du
  son tronqué. Tests Rust du relais Desktop réussis, dont un téléchargement
  multilingue de bout en bout.
- Vérifié sur un Galaxy S21 avec une version de test : conversion rapide et
  lecture du film converti, réglage de langue et fenêtre de choix précochée.
- Vérifié sur Moviez : Harry Potter et la Coupe de Feu ne propose plus que la
  VO, Dune : Deuxième partie que la VOSTFR, Dune garde VF et VO.
- Non vérifié sur une vraie source : le changement de piste audio sur Remote,
  faute de source VF multilingue saine (les seules trouvées avaient un son
  tronqué). Non vérifiés sur appareil : un film gardé après l'échec d'une
  diffusion, et la conversion d'une source à piste audio séparée.
