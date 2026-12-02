# Agents : exemple_MOTFLA

Ce dossier est un exemple d'analyse livré avec BirdFile : un export BirdFile croisé avec une saisie de baguage, Bergeronnette printanière (MOTFLA), Mauritanie, novembre 2026. Les données sont celles de l'auteur, Kevin Guille. L'AGENTS.md de la racine prime pour tout ce qui touche l'appli. Le script ne dépend pas de l'appli, l'appli ne dépend pas du script.

```
exemple_MOTFLA/
  README.md                         présentation, lue par un humain
  scripts/birdfile_pipeline.py      script unique
  scripts/requirements.txt          numpy, pandas, scipy, matplotlib
  donnees/saisie_MOTFLA.csv         51 lignes au format CRBPO, sans lieux ni session
  donnees/birdfile_20261127_2235/   export décompressé (git ignore les ZIP)
  resultats/                        sortie de la commande de référence, versionnée
```

## Commande de référence

À lancer depuis `exemple_MOTFLA/` :

```
python scripts/birdfile_pipeline.py --export donnees/birdfile_20261127_2235 --bio donnees/saisie_MOTFLA.csv --species MOTFLA --outdir resultats --titre "Cris de Bergeronnette printanière au relâché" --lieu "en Mauritanie"
```

Sortie attendue : 51 captures, 19 médias, 17 sons, 38 cris mesurés sur 16 oiseaux, 7 anomalies. Moins d'une minute. Les quatre CSV et la planche ressortent identiques à `resultats/`, à l'octet, avec la même version de matplotlib. `.gitattributes`, à la racine, empêche git de convertir les fins de ligne de `donnees/` et `resultats/` : l'export garde le CRLF écrit par BirdFile, les résultats le LF du script. Après tout changement du script, relancer cette commande : si `git status` montre `resultats/` modifié, le changement touche les chiffres, et le README de l'exemple doit suivre.

## Règles du script

- Ne modifie jamais les entrées. Ne corrige aucune donnée : il signale dans `<ESPECE>_anomalies.csv`.
- Lit l'export en ZIP ou en dossier. Refuse dans `index.csv` tout chemin absolu, avec lecteur Windows ou avec `..` : la ligne est signalée une fois, puis ni lue ni comptée.
- Saisie en UTF-8 ou Windows-1252, séparateur `;`, `,` ou tabulation. Colonnes trouvées sans tenir compte de la casse.
- Bagues comparées avec la règle de `cleanBague` (`logic.js`). Code espèce en majuscules, espaces réduits. Noms de fichiers : `CIS sp` donne `CIS_SP`.
- Un média va à la capture de même bague la plus proche dans le temps. Les comptes de `_individus.csv` sont par capture : un contrôle du même jour ne reprend pas les sons de la première ligne.
- `prise` est en UTC : l'heure de Garder pour une photo, de Stop pour un son. La saisie est à l'heure locale, option `--fuseau`, défaut UTC. Écart hors de -10 à +60 min : anomalie.
- Vues : `cri` est analysé. `memo` est la voix de l'observateur : jamais analysé, jamais copié avec `--anonymize`. Les autres vues sont des photos.
- Décodage par ffmpeg s'il est présent, sinon WebM/Opus par libopus (ctypes). Un `.m4a` sans ffmpeg donne l'anomalie « son illisible », sans arrêter le script.
- Code espèce absent des deux fichiers : sortie avec le code 2 et la liste des codes présents.
- `--anonymize` retire LON, LAT, LIEU, LIEUDIT, Num site, Responsable, Bagueur, Observateur, MEMO SESSION, RE_SESSION, FS, HS, DS. Il garde MEMO. Il retire les blocs APP1 (EXIF, XMP) des JPEG copiés, sans réencoder.
- Sorties : `_individus.csv`, `_medias.csv`, `_cris.csv`, `_anomalies.csv` (séparateur `;`, virgule décimale, UTF-8 avec BOM, fin de ligne LF) et `_planche.png` (16 oiseaux par page, 200 dpi, police DejaVu Sans, sans version de logiciel dans le PNG).
- `--wav` et `--sonogrammes` sont des options du script. La règle « pas de WAV, pas de PNG de spectrogramme » de l'AGENTS.md racine vise l'export de l'appli, pas ce script.
- Pas d'autre dépendance que numpy, pandas, scipy et matplotlib.

## Mesure des cris

Réglages calés sur MOTFLA. Les changer change les chiffres du README.

- Détection : STFT de 512 points, pas de 64. Bande 3,5 à 9,5 kHz. Une trame est active si son pic dépasse de 15 dB le 20e centile et de 14 dB la médiane de la bande. Trous de moins de 20 ms fusionnés. Un cri est gardé avec une durée d'au moins 110 ms, une tonalité d'au moins 22 dB, un niveau d'au moins -55 dB et une fréquence de pic dans la bande.
- Mesure : fenêtre de Hann de 256 points (5,3 ms), pas de 16, nfft de 1024. Ne pas revenir à 1024 points : une fenêtre de 21 ms dure une période de la modulation et l'efface.
- La ligne de fréquence est suivie par Viterbi. L'indice de modulation est l'écart type en kHz de la fréquence autour de sa droite, sur l'élément principal : à partir de 42 % du cri, départ au sommet. Les inversions sont les extremums de prominence d'au moins 0,45 kHz.
- Planche : le cri le plus fort de chaque oiseau, 250 ms, bande élargie de 1 kHz de chaque côté, 40 dB sous le pic de chaque cri, tri par indice. Une mesure dont l'écart robuste à la médiane de l'espèce dépasse 3,5 (écart absolu médian multiplié par 1,4826) n'est pas affichée.

## Lecture des résultats

- Ne jamais présenter une sous-espèce comme conclusion des cris. Un cri modulé oriente vers les formes du sud, un cri lisse n'attribue rien.
- Références : The Sound Approach (https://books.soundapproach.co.uk/?p=1485) : flava, flavissima, beema et thunbergi n'ont que des cris non modulés ; iberiae, cinereocapilla et feldegg ont les deux types. Aussi Bot et al. 2014, Dutch Birding 36 : 295-311.
- Photos d'A05529 et A05533 : compatibles avec iberiae, plumage en mue, pas une identification.
- Les chiffres et les anomalies du README viennent de `resultats/`. Ils ne se recopient pas ailleurs.
- Pour un assistant IA : faire exécuter le script tel quel plutôt que réécrire l'analyse. Les chiffres doivent rester comparables d'une session à l'autre.

## Données publiées

- Le pays reste. Pas de lieu plus précis, pas de coordonnées, pas de personne, pas de modèle de téléphone. La saisie n'a plus les lieux-dits, la région, le numéro de site ni la session. Les photos n'ont plus d'EXIF.
- Les sons restent bruts, comme BirdFile les garde. Les voix de l'équipe s'y entendent, et le README le dit.
- Une nouvelle session ou une autre espèce n'entre dans ce dossier qu'avec l'accord de l'auteur.

## Cas à revérifier après un changement du script

Pas de suite de tests automatique. Résultat attendu :

- saisie en Windows-1252 : même sortie qu'en UTF-8 ;
- bagues saisies `A 05403` ou `a05434` : rattachées à leurs sons ;
- oiseau bagué puis contrôlé le même jour : le son et ses cris vont à la ligne la plus proche, l'autre ligne reste à 0 ;
- code `CIS sp` : fichiers `CIS_SP_*` remplis ;
- code inconnu : code de sortie 2 ;
- mémo vocal : compté à part, jamais analysé ; avec `--anonymize`, absent de `_medias.csv` et non copié ;
- `.m4a` : lu avec ffmpeg, anomalie sans ffmpeg ;
- `.webm` sans ffmpeg : mêmes indices qu'avec ffmpeg ;
- son de 25 s : cris trouvés jusqu'à la fin ;
- `../` dans `index.csv` : une seule anomalie, rien n'est lu ni écrit hors de l'export et de la sortie.
