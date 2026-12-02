# Exemple : cris de Bergeronnette printanière croisés avec le baguage

BirdFile : https://kevin-guille.github.io/birdfile/

Ce dossier montre ce qu'on tire d'un export BirdFile une fois croisé avec la saisie de baguage. Les données viennent d'une session de baguage en Mauritanie, en novembre 2026 : 51 Bergeronnettes printanières (*Motacilla flava*) baguées, 17 enregistrées au relâché, 2 photographiées.

![Un cri par oiseau pour les 16 bergeronnettes enregistrées](resultats/MOTFLA_planche.png)

## Lancer l'exemple

Il faut Python 3.9 ou plus récent. Dans ce dossier :

```bash
pip install -r scripts/requirements.txt
python scripts/birdfile_pipeline.py --export donnees/birdfile_20261127_2235 --bio donnees/saisie_MOTFLA.csv --species MOTFLA --outdir resultats --titre "Cris de Bergeronnette printanière au relâché" --lieu "en Mauritanie"
```

Le calcul prend moins d'une minute et réécrit le dossier `resultats` à l'identique.

Les sons d'Android sont en `.webm`, ceux de l'iPhone en `.m4a`. Avec [ffmpeg](https://ffmpeg.org/download.html) installé, le script lit les deux. Sans ffmpeg, il lit les `.webm` par la bibliothèque Opus du système, souvent présente sous Linux et macOS, rarement sous Windows. Sous Windows, ou pour des sons d'iPhone, installer ffmpeg.

### Avec ton propre export

```bash
python scripts/birdfile_pipeline.py --export birdfile_20261127_2235.zip --bio ma_saisie.csv --species MOTFLA --outdir resultats_motfla --fuseau Europe/Paris
```

L'export peut rester en ZIP. La saisie peut venir d'Excel (UTF-8 ou Windows-1252, séparateur point-virgule ou virgule). Les bagues sont comparées comme dans BirdFile : `a 05403` et `A05403` désignent le même oiseau.

BirdFile note l'heure de chaque média en temps universel. La saisie est à l'heure locale. En France, ajouter `--fuseau Europe/Paris`. En Mauritanie, l'heure locale est le temps universel et l'option peut être omise. Si beaucoup de lignes « média loin de l'heure de capture » apparaissent, le fuseau est sans doute faux.

| Option | Effet |
| --- | --- |
| `--anonymize` | retire des CSV les lieux, coordonnées, personnes et la session, retire l'EXIF des photos copiées, ne copie pas les mémos vocaux. Le champ MEMO reste : le relire avant de partager |
| `--copier-medias` | copie les médias de l'espèce dans `medias/`, avec leur `index.csv` |
| `--wav` | écrit aussi chaque son en WAV 48 kHz, pour Audacity ou Raven |
| `--sonogrammes` | écrit aussi un sonogramme complet par son, à la durée réelle du son |
| `--bande 3.5-9.5` | bande de recherche des cris, en kHz |
| `--titre`, `--lieu` | titre et lieu affichés sur la planche |

## Ce que le script écrit

| Fichier | Contenu |
| --- | --- |
| `MOTFLA_individus.csv` | une ligne par capture de l'espèce, avec le nombre de photos, de sons, de mémos et de cris mesurés |
| `MOTFLA_medias.csv` | une ligne par média, avec la capture associée et l'écart en minutes entre capture et média |
| `MOTFLA_cris.csv` | une ligne par cri : début, durée, fréquences, pente, indice de modulation, inversions de la ligne de fréquence |
| `MOTFLA_anomalies.csv` | ce qui mérite une vérification sur la fiche de terrain. Rien n'est corrigé. |
| `MOTFLA_planche.png` | le cri le plus fort de chaque oiseau, prêt à partager |

Un média est associé à la capture de la même bague la plus proche dans le temps. Un oiseau contrôlé le jour même garde ainsi son son sur la bonne ligne.

Le script cherche les sons tonals entre 3,5 et 9,5 kHz et garde ceux de plus de 110 ms. Les bruits de manipulation, larges et graves, ne passent pas. Chaque cri est mesuré sur un sonogramme à fenêtre courte (256 points, 5,3 ms). Une fenêtre de 1024 points (21 ms) dure à peu près une période de la modulation des cris de bergeronnette et l'efface. L'indice de modulation est l'écart type de la fréquence autour de sa pente, sur l'élément principal du cri (à partir de 42 % de sa durée, départ au sommet), en kHz. Proche de 0,1, le cri descend d'un trait. Au-delà de 0,5, il fait des dents de scie.

Ces seuils ont été calés sur la Bergeronnette printanière. Pour une autre espèce, régler `--bande` et regarder la planche avant de se fier aux chiffres.

## Ce que montrent ces 16 oiseaux

Le script mesure 38 cris sur 16 oiseaux. Le son d'A05490 ne contient pas de cri net.

- Six oiseaux n'ont que des cris lisses, une descente régulière d'environ 8 à 4,5 kHz (indice de 0,25 au plus sur tous leurs cris) : A05403, A05437, A05441, A05446, A05449, A05451.
- Trois ont des cris finement ondulés (0,27 à 0,35) : A05435, A05491, A05529.
- Sept ont au moins un cri en dents de scie nettes (0,57 ou plus) : A05402, A05434, A05440, A05444, A05453, A05493, A05533.

Un même oiseau peut changer de cri. A05533 donne en moins de deux secondes un cri presque lisse (0,26) puis un cri en dents de scie (0,86). Un seul cri par oiseau ne suffit donc pas pour le classer.

La biométrie ne sépare pas ces groupes. L'aile pliée mesure 81,3 mm en moyenne chez les six oiseaux aux cris lisses et 79,0 mm chez les dix autres (test de Mann-Whitney, p = 0,11). Les six oiseaux aux cris lisses sont tous de l'année. Les trois adultes sont dans les deux autres groupes.

Ce que disent les références. D'après The Sound Approach, les formes *flava*, *flavissima*, *beema* et *thunbergi* ne donnent que des cris simples, non modulés. Les formes *iberiae*, *cinereocapilla* et *feldegg* donnent ces cris simples et aussi des cris rauques et modulés, dits de type *feldegg* ([Calls of Western Yellow Wagtail, Eastern Yellow Wagtail & Citrine Wagtail](https://books.soundapproach.co.uk/?p=1485)). Bot et al. (2014) décrivent aussi les cris de vol de ces formes du sud (Eastern Yellow Wagtails in Europe: identification and vocalisations, Dutch Birding 36 : 295-311). Un cri modulé oriente donc vers les formes du sud. Un cri lisse ne permet aucune attribution.

Les deux mâles adultes photographiés, A05529 et A05533, ont la tête grise et un sourcil blanc derrière l'œil, ce qui est compatible avec *iberiae*. En novembre le plumage est en mue : ce n'est pas une identification. Leurs cris sont ondulés pour l'un, mélangés pour l'autre. Deux oiseaux ne disent rien des quatorze autres.

Les limites :

- les cris sont pris au relâché, sur un oiseau qui vient d'être manipulé. Le contexte peut changer le type de cri : la même page de The Sound Approach le signale pour les formes orientales ;
- chaque oiseau n'a qu'un enregistrement de 4 à 10 s ;
- l'indice de modulation n'a pas été validé sur des enregistrements de référence. La suite logique est de passer au même script des cris d'oiseaux de forme connue, par exemple sur xeno-canto.

### Anomalies relevées

| Bague | À vérifier |
| --- | --- |
| A05441 | masse saisie 5,3 g, médiane de l'espèce 15,05 g |
| A05460 | masse 22,4 g, déjà notée « pb MA ? » sur le terrain |
| A05482 | masse 21,5 g et tarse absent, déjà notés « pb MA et LT ? » |
| A05446 | masse absente |
| A05493 | son enregistré 83 min après l'heure de la tournée, contre 14 et 18 min pour les deux autres oiseaux enregistrés de cette tournée |
| A05490 | son sans cri net |

### Ce qu'on entend dans les sons

Les sons sont bruts, comme BirdFile les garde. Les trois premiers dixièmes de seconde contiennent souvent un bruit grave, la vibration du téléphone au début du cri ou la main qui relâche l'oiseau. On entend aussi l'équipe parler en fond. Le script ne garde que les sons tonals de la bande de l'espèce : ni la vibration ni les voix n'entrent dans les mesures.

## Les données

Les données sont celles de l'auteur : baguage, sons et photos.

- `donnees/saisie_MOTFLA.csv` : les 51 lignes de Bergeronnette printanière de la saisie, au format CRBPO. Les lieux-dits, la région, le numéro de site et la session (filets, heures) ont été retirés. Le pays reste.
- `donnees/birdfile_20261127_2235/` : l'export BirdFile décompressé, avec `index.csv` et un dossier par bague. `index.csv` est au format actuel de BirdFile (15 colonnes). Les photos n'ont plus d'EXIF : le modèle du téléphone est retiré, l'image est inchangée.

L'export est livré décompressé parce que ce dépôt ne versionne pas les ZIP. Le script lit le dossier comme le ZIP.

## Refaire l'analyse avec un assistant IA

Un assistant en ligne reçoit les fichiers qu'on lui donne. Avant de lui envoyer une saisie, retirer les lieux, coordonnées et noms, ou lancer d'abord le script avec `--anonymize`.

Le plus sûr est de lui faire exécuter ce script, pas de lui faire réécrire l'analyse : une analyse réécrite à chaque session donne d'autres chiffres, et les résultats ne se comparent plus. Pour modifier le script, les règles sont dans [AGENTS.md](AGENTS.md).

**1. Exécuter le script**

> Voici mon export BirdFile (ZIP), ma saisie de baguage (CSV) et le script `birdfile_pipeline.py`. Installe numpy, pandas, scipy et matplotlib si besoin, puis exécute le script tel quel, sans le modifier ni le réécrire : `python birdfile_pipeline.py --export <ZIP> --bio <CSV> --species <CODE> --outdir resultats --anonymize`. Si mes heures de saisie sont à l'heure de France, ajoute `--fuseau Europe/Paris`. Si une étape échoue, montre-moi le message d'erreur et arrête-toi. Donne-moi ensuite les fichiers du dossier `resultats`.

**2. Vérifier la saisie**

> Lis `<CODE>_anomalies.csv`. Pour chaque ligne, dis-moi ce qu'il faut regarder sur la fiche de terrain. Ne corrige aucune valeur.

**3. Décrire les cris**

> Regarde `<CODE>_planche.png` et `<CODE>_cris.csv`. Pour chaque oiseau, décris la forme de ses cris avec les indices mesurés, et signale les oiseaux qui donnent des cris de formes différentes. N'attribue aucune sous-espèce.

**4. Confronter aux références**

> Voici ce que disent mes références sur les cris de cette espèce : <passage ou lien>. Compare avec les résultats. Sépare ce que les données montrent de ce qu'elles ne permettent pas de conclure, en tenant compte du nombre d'oiseaux et du fait que les cris sont pris au relâché.

## Auteur

Kevin Guille.
