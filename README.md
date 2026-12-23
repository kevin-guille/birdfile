# BirdFile

https://kevin-guille.github.io/birdfile/

## À quoi ça sert

BirdFile fait deux choses, sur le téléphone, hors ligne.

La recherche retrouve un code de baguage. On écrit un code, un nom français ou un nom latin. La page affiche le code, le nom français, le nom latin et la bague conseillée par le CRBPO : série, matière, taille.

La fiche concerne un oiseau en main. Le numéro de bague est le dossier. Les photos de détail, le cri et un mémo vocal s'y rangent. L'espèce est facultative. Dans Code, la recherche sert au bordereau et n'écrit rien. Sur la fiche, un appui attache l'espèce à cette bague. Chaque photo et chaque son est un fichier. L'export ZIP contient ces fichiers et `index.csv`, qui relie chaque fichier à la bague, à l'espèce, à la vue et à l'heure de prise.

Ces fichiers servent ensuite à :

- revoir le même oiseau dans le temps
- décrire une mue, une variation, une sous-espèce possible
- s'entraîner à l'identification en main, avec des [fiches d'entraînement](#fiches-dentraînement) : l'espèce et l'âge y sont cachés

La page garde les images. La comparaison se fait après. Un exemple est dans [exemple_MOTFLA](exemple_MOTFLA/) : les cris de 16 Bergeronnettes printanières enregistrées au relâché, mesurés et croisés avec la saisie de baguage.

<table>
  <tr>
    <td><img src="captures/fiche.png" alt="Fiche BirdFile. Numéro de bague, espèce, bague conseillée, vues photographiées, âge et mesures." width="210"></td>
    <td><img src="captures/code.png" alt="Recherche de code. Le code, le nom français, le nom latin et la bague conseillée, sans rien écrire sur la fiche." width="210"></td>
    <td><img src="captures/export.png" alt="Export. Le ZIP qui contient index.csv, le PDF des fiches d'entraînement, et les fiches enregistrées." width="210"></td>
  </tr>
</table>

## Installer

Chrome sur Android. Ouvre le lien ci-dessus, une seule fois, avec du réseau.

Menu Chrome, Ajouter à l'écran d'accueil. L'icône s'appelle BirdFile. Chrome range ce geste dans son menu. Ensuite l'icône marche sans réseau, y compris en mode avion.

Safari sur iPhone. Ouvre le même lien dans Safari, une seule fois, avec du réseau. Partage, puis Sur l'écran d'accueil. L'icône s'appelle BirdFile. Ensuite elle marche sans réseau.

Chrome sur iPhone prend aussi la photo et le son. ImageCapture y manque, donc le déclencheur ouvre l'appareil photo du téléphone. Safari, lui, prend la photo dans la page. Safari et Chrome sont deux sites : les fiches de l'un ne sont pas dans l'autre.

La page du lien, `localhost` et `127.0.0.1` sont trois sites distincts. Les photos de l'un ne sont pas dans les autres.

Pour un essai au câble sur son propre téléphone, débogage USB :

```
python servir.py
```

Chrome ouvre `http://127.0.0.1:8080`. `localhost` sur le même port est un autre site : les photos de l'un ne sont pas dans l'autre. Garder l'adresse de l'icône.

Le script n'écoute que sur cet ordinateur. Il ne contient pas les oiseaux. Chrome peut tenter une adresse https, échouer, puis charger la page en http. Une fois l'icône ajoutée, Ctrl+C : elle reste utilisable.

## Fiche

Le numéro de bague accepte les lettres. Il avance de 1 ou de 10. Contrôle met la série de côté, pour une bague étrangère. Retour à la série reprend le numéro et l'espèce laissés, sans avancer. L'espèce est facultative.

Sur la fiche, une recherche puis un appui ajoutent l'espèce. La recherche se bloque. Retirer l'espèce la débloque. L'onglet Code est une recherche seule, pour le bordereau : les lignes ne sont pas des boutons. Le latin est en petit sous le nom. Il n'y a pas de nom anglais dans la liste.

Une bague déjà enregistrée se rouvre avec son espèce, même si elle a été retirée. Une bague neuve, sans photo ni audio, garde l'espèce de la série jusqu'à ce retrait.

Sans espèce, les neuf vues sont là : tête, dessus, croupion, aile droite, queue, profil, face, plastron, sous-caudales. Avec une espèce, restent les vues de son protocole, plus celles déjà prises. Ajouter photos n'apparaît que si l'espèce n'a pas de série de vues. Il ouvre ces neuf vues. Reprendre une vue la remplace.

### Corriger une bague

Une fiche qui a déjà une photo ou un son montre Corriger la bague. On écrit le bon numéro, on règle Contrôle, puis Corriger. Les photos, les sons, l'espèce et les heures de prise passent sous le bon numéro. Depuis Export, toucher une bague rouvre sa fiche.

Si le bon numéro a déjà une fiche, elle est complétée, sans rien écraser. Une vue, un cri ou un mémo des deux côtés, ou deux espèces différentes : rien n'est changé, et l'écran dit pourquoi. Une bague corrigée après le dernier ZIP compte comme pas encore dans un ZIP. Le ZIP suivant porte la correction.

### Âge et mesures

Une fiche qui a déjà une photo ou un son montre Âge et mesures : âge, sexe, LP, LT et masse. Tout est facultatif. Ces valeurs vont dans `index.csv` et sur les fiches d'entraînement. LP, LT et masse peuvent aussi se remplir plus tard, dans le PDF des fiches. L'âge et le sexe, eux, n'arrivent dans la réponse que s'ils sont notés ici.

### Photo

La photo se prend à l'horizontale. Le cadre 4:3 occupe toute la hauteur. Le déclencheur est à droite. Le zoom doit être à 1 : sinon l'écran passe sur l'appareil du téléphone.

De près, un téléphone ne fait pas la mise au point sous 10 à 20 cm. Pour la tête ou l'aile, rester à 25 cm au moins, cadrer large, et recadrer ensuite. Sur Android, toucher l'image fait la mise au point à cet endroit.

La page ne change pas d'objectif : le navigateur lui donne l'objectif principal. L'appareil photo du téléphone, lui, passe seul sur l'objectif macro quand le sujet est trop près. Sur Chrome Android, quand le téléphone donne sa distance de mise au point, un bandeau jaune dit Trop près avant la prise, et le bouton Appareil du téléphone passe en jaune. Après une prise dans la page, l'aperçu propose aussi Appareil du téléphone : il refait la même vue avec l'appareil natif. Il passe en jaune si la photo est peut-être floue.

Le cliché gardé est le plus grand 4:3 proposé par l'appareil. Le JPEG n'est pas recompressé. Avant Garder, l'écran montre l'aperçu, la largeur, le zoom, la focale équivalente et un score de netteté. Une photo peut-être floue est signalée, sans être refusée. Toucher l'aperçu ouvre une loupe. Sous 2400 px de large, la page le signale.

Garder passe à la vue suivante à faire, son nom est écrit sur le bouton. Fermer arrête. Chaque vue prise montre sa miniature sur la fiche.

Le bouton Appareil du téléphone ouvre l'appareil photo natif. Il passe tout seul en macro sur les téléphones qui l'ont. Sans ImageCapture, le déclencheur l'ouvre aussi. Le JPEG produit par cet appareil est gardé tel quel. Le format doit être 4:3, à l'horizontale. Le zoom est lu dans la photo quand le téléphone l'écrit, sinon la page écrit `non lu`. Si le fichier n'est pas un JPEG, la page le convertit et l'écran le dit.

Échelle estimée, à l'essai. Sur Chrome Android, quand le téléphone donne sa distance de mise au point, un bouton Échelle estimée apparaît dans l'écran photo. Activée, elle calcule les millimètres par pixel à partir de la distance, de la focale équivalente et de la largeur. Une barre jaune s'affiche sur l'aperçu, pas dans le JPEG. C'est un ordre de grandeur : la distance de mise au point est souvent approximative, et l'échelle ne vaut que dans le plan net. Safari ne donne pas la distance.

### Son

Ajouter audio démarre le son. Si l'espèce demande un cri au relâché, le bouton le dit. Un son déjà gardé propose Refaire l'audio. Le cri est brut, 30 s au plus.

Mémo vocal enregistre la voix de l'observateur, deux minutes au plus, pour dire ce qui ne tient pas sur le bordereau. Il est distinct du cri et se range dans le même dossier. Un seul enregistrement à la fois.

### Sur le terrain

L'écran reste allumé cinq minutes après le dernier toucher. Plein soleil, en haut à droite, passe en noir sur blanc avec des textes plus gros. Sur Android, le téléphone vibre au déclenchement, au début et à la fin d'un son.

### Mémoire

Choisir une espèce n'écrit pas la fiche. Elle est écrite en gardant une photo, ou en arrêtant un audio.

Éteindre le téléphone laisse les fiches en place. Une photo est écrite à Garder, un son à Stop. Sans ZIP, elles restent dans le navigateur pour cette adresse. Tout effacer, Effacer cette bague, ou vider les données du site les enlève. Retirer l'icône ne les enlève pas.

Export dit combien de bagues ne sont pas encore dans un ZIP. Si la plus ancienne attend depuis plus de 12 h, la fiche le rappelle. Sur iPhone, ajouter la page à l'écran d'accueil : sinon le navigateur peut effacer les fiches après 7 jours sans visite.

## Export

Télécharger le ZIP. Le fichier s'appelle `birdfile_` suivi de la date et de l'heure, par exemple `birdfile_20261108_0705.zip`. Un dossier par bague, avec `tete.jpg` et les autres vues, `cri.webm` ou `cri.m4a`, `memo.webm` ou `memo.m4a`. `index.csv` est à la racine.

Le navigateur ne demande pas de dossier. Le ZIP va dans le dossier de téléchargement déjà réglé, et la page l'écrit sous le bouton. Sur Android, c'est souvent Téléchargements, dans l'appli Fichiers. Sur iPhone avec Safari, l'endroit est dans Réglages, Safari, Téléchargements, souvent Fichiers, Sur mon iPhone, Téléchargements. Chrome sur iPhone le range dans ses téléchargements : Chrome, puis Téléchargements.

Colonnes, séparées par des points-virgules :

`bague;code;nom;latin;controle;vue;fichier;largeur;hauteur;zoom;focale_35mm;distance_m;mm_par_px;prise;duree_s;age;sexe;lp;lt;ma`

`controle` vaut `oui` pour un contrôle, sinon il est vide. `vue` est le nom du fichier (`tete`, `aile`, `cri`, `memo`). `duree_s` ne concerne que le son. Si le téléphone n'a pas indiqué le zoom, la cellule contient `non lu`. `focale_35mm` est la focale équivalente lue dans la photo, vide si le téléphone ne l'écrit pas. `distance_m` et `mm_par_px` ne sont remplis que si l'échelle estimée est activée. `age`, `sexe`, `lp`, `lt` et `ma` viennent de Âge et mesures, et se répètent sur chaque ligne de l'oiseau. Si l'espèce a été retirée, `code`, `nom` et `latin` sont vides : l'ancien nom ne reste pas. Un code encore présent retrouve le nom et le latin dans la liste au moment de l'export.

Le commentaire JPEG contient la bague, le code et la vue. L'aile droite est écrite `AILE_DROITE`. Le son contient la bague et le code. Le mémo ajoute `MEMO`. L'export réécrit ces textes avec l'espèce en cours, pas avec celle du moment de la prise.

Tout effacer ouvre deux écrans rouges, calés sur la zone visible. Le premier bouton, Effacer, est en haut à gauche. Le second, Effacer définitivement, est en bas à droite. Annuler, en bas, laisse les fiches. Un ZIP déjà dans Téléchargements n'est pas touché.

Les photos et les sons sont dans la mémoire du navigateur pour cette adresse, pas dans la galerie.

### Fiches d'entraînement

Dans Export, Fiches d'entraînement crée un PDF à partir des oiseaux choisis. Une page par oiseau, au format 16:9 : ses photos en mosaïque, la date de capture, et trois cases, LP, LT et masse. Il faut au moins une photo et une espèce.

La mosaïque s'adapte au nombre de photos, de une à neuf. L'aile, le profil et la tête prennent les plus grandes cases.

Une photo cadrée trop large se recadre avant de créer le PDF : dans la liste des oiseaux choisis, toucher la photo, l'agrandir et la glisser. Sans recadrage, la photo est entière. L'original et le ZIP ne changent pas. Refaire la photo retire son cadre.

LP, LT et masse restent modifiables dans le PDF. On les complète sur l'ordinateur, bordereau à côté, puis on enregistre le PDF. Chrome, Edge et Firefox savent le faire. Certains lecteurs légers montrent les cases sans les remplir.

La réponse n'est pas dessinée sur la page. L'espèce, l'âge, le sexe et la bague sont à deux endroits :

- la note Réponse, le bouton jaune de chaque page. Elle s'ouvre au survol dans Chrome, au clic dans Edge et Firefox, sur ordinateur. Elle ne donne que l'oiseau de la page. Sur téléphone, cela dépend du lecteur : celui de Google Drive, sur Android, remplit les cases mais n'ouvre pas la note
- les propriétés du PDF, champ Sujet, avec les réponses de toutes les fiches

Les pages suivent l'ordre des bagues, sans numéro. Les photos sont des copies réduites à 1600 px de large, environ 150 Ko chacune, assez pour zoomer. Elles sont sans EXIF et sans l'étiquette qui contient le code. Une bague lisible sur une photo reste lisible. À l'impression, le bouton Réponse n'apparaît pas.

Le fichier s'appelle `birdfile_fiches_` suivi de la date et de l'heure. Il ne remplace pas le ZIP.

## Liste d'espèces

`especes.json` vient d'une liste de codes de baguage (liste monde CRBPO). Quelques noms français ont été complétés. Le CSV source n'est pas dans le dépôt. `generer_especes.py` sert en local et a besoin de Pillow.

## Tailles de bagues

`bagues.json` vient de la table de référence des tailles de bagues du CRBPO, version 1.1 du 16 octobre 2024 : 650 codes. La taille est écrite diamètre x hauteur. Une espèce absente de la table n'affiche rien. Une sous-espèce absente reprend la taille de l'espèce, et la page le dit. C'est une recommandation : le bagueur ajuste à la patte de l'oiseau.

Le classeur du CRBPO n'est pas dans le dépôt. Pour une nouvelle version, avec openpyxl :

```
python generer_bagues.py referentiel_taille_bague.xlsx
```

## Test

```
node logic.test.mjs
```

Le script de l'exemple se vérifie avec sa commande de référence, dans [exemple_MOTFLA](exemple_MOTFLA/README.md) : elle doit redonner le dossier `resultats` à l'identique.

## Limite

Visé pour Chrome sur Android et pour iPhone, dans Safari comme dans Chrome. La page ne remplace pas la fiche papier et n'enregistre pas le lieu.
