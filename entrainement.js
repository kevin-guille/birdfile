// Fiches d'entraînement : un PDF, une page par oiseau. Fonctions pures, pas de DOM.
// La page montre les photos, la date et trois champs à compléter : LP, LT, masse. L'espèce,
// l'âge, le sexe et la bague sont dans la note Réponse et dans les propriétés du PDF.
import { horodatagesMedia } from "./logic.js";

// Il faut une photo et une réponse : une espèce.
export function fichesPossibles(oiseaux) {
  return (oiseaux || []).filter((oiseau) => oiseau.code && vuesOrdonnees(oiseau).length);
}

// De la vue la plus utile à la moins utile : les premières ont les plus grandes cases.
const IMPORTANCE = ["aile", "profil", "tete", "dessus", "queue", "croupion", "face", "plastron", "souscaudales"];

export function vuesOrdonnees(oiseau) {
  return IMPORTANCE.filter((id) => oiseau.vues?.[id]);
}

export function dateCapture(oiseau) {
  const premiere = horodatagesMedia(oiseau).sort()[0];
  if (!premiere) return "";
  return new Date(premiere).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

export function reponse(oiseau, libelle) {
  return [
    [oiseau.code, libelle?.nom || oiseau.nom].filter(Boolean).join(" "),
    libelle?.latin || oiseau.latin || "",
    `Âge : ${oiseau.mesures?.age || "non noté"}`,
    `Sexe : ${oiseau.mesures?.sexe || "non noté"}`,
    `Bague : ${oiseau.bague}`,
  ].filter(Boolean);
}

// Recadrage : coin haut gauche et côté, en fraction de la photo. Le côté vaut dans les deux sens,
// donc le 4:3 reste. Rien de vu : la photo entière.
export const PHOTO_ENTIERE = { x: 0, y: 0, c: 1 };
export const ZOOM_MAX = 3;

// Agrandit autour d'un point du cadre (px, py), puis glisse (dx, dy). Le tout en fraction du cadre.
export function bougerCadre({ x, y, c }, { zoom = 1, px = 0.5, py = 0.5, dx = 0, dy = 0 }) {
  const cote = Math.min(1, Math.max(1 / ZOOM_MAX, c / zoom));
  const borner = (v) => Math.min(1 - cote, Math.max(0, v));
  return { x: borner(x + px * c - (px + dx) * cote), y: borner(y + py * c - (py + dy) * cote), c: cote };
}

// Les pixels de l'original à garder. Les bords sont arrondis, pas les tailles : jamais un pixel de trop.
export function zoneCadre(cadre, w, h) {
  const { x, y, c } = cadre || PHOTO_ENTIERE;
  const gauche = Math.round(x * w);
  const haut = Math.round(y * h);
  return { x: gauche, y: haut, w: Math.round((x + c) * w) - gauche, h: Math.round((y + c) * h) - haut };
}

// Montage. Des rangées (h) et des colonnes (v) emboîtées. La page ne rogne aucune photo :
// une aile va souvent d'un bord à l'autre. La carte de texte prend la forme qui reste.
const PAGE = { w: 960, h: 540, ecart: 3 };
const RATIO = 4 / 3;
const P = "photo";
const C = "carte";
const h = (...cases) => ({ rangee: true, cases });
const v = (...cases) => ({ rangee: false, cases });

const MODELES = [
  [h(P, C)],
  [h(P, v(P, C))],
  [h(P, v(P, P, C)), h(v(P, C), v(P, P))],
  [h(v(P, C), v(P, h(P, P))), v(h(P, P), h(P, P, C))],
  [h(v(P, h(P, C)), v(P, h(P, P))), v(h(P, P), h(P, P, P, C))],
  [h(v(P, C), v(P, h(P, P), h(P, P))), h(v(P, P), v(P, P), v(P, P, C))],
  [h(v(P, C), v(P, P, P), v(P, P, P)), h(v(P, h(P, P)), v(h(P, P), h(P, P), C))],
  [h(v(P, h(P, P)), v(P, P, P), v(P, P, C)), v(h(P, v(P, P), v(P, C)), h(P, P, P, P))],
  [h(v(P, h(P, P), h(P, P)), v(P, P), v(P, P, C)), v(h(P, v(P, P), v(P, C)), h(P, P, P, P, P))],
];

// Largeur d'un bloc selon sa hauteur : a x hauteur + b. L'écart entre les cases est compté.
function largeur(bloc, forme) {
  if (bloc === P) return [RATIO, 0];
  if (bloc === C) return [forme, 0];
  const parts = bloc.cases.map((x) => largeur(x, forme));
  const vides = PAGE.ecart * (parts.length - 1);
  if (bloc.rangee) return [parts.reduce((s, [a]) => s + a, 0), parts.reduce((s, [, b]) => s + b, vides)];
  const inverse = parts.reduce((s, [a]) => s + 1 / a, 0);
  return [1 / inverse, (parts.reduce((s, [a, b]) => s + b / a, 0) - vides) / inverse];
}

function placer(bloc, forme, x, y, w, hauteur, sortie) {
  if (bloc === P) sortie.photos.push({ x, y, w, h: hauteur });
  else if (bloc === C) sortie.carte = { x, y, w, h: hauteur };
  else {
    for (const enfant of bloc.cases) {
      const [a, b] = largeur(enfant, forme);
      const taille = bloc.rangee ? { w: a * hauteur + b, h: hauteur } : { w, h: (w - b) / a };
      placer(enfant, forme, x, y, taille.w, taille.h, sortie);
      if (bloc.rangee) x += taille.w + PAGE.ecart;
      else y += taille.h + PAGE.ecart;
    }
  }
  return sortie;
}

// Cases depuis le haut à gauche, de la plus grande à la plus petite.
export function montage(n, variante = 0) {
  const modeles = MODELES[n - 1];
  const modele = modeles[variante % modeles.length];
  // Plus la carte est large pour sa hauteur, plus le bloc est large : on cherche celle qui remplit la page.
  let bas = 0.05;
  let haut = 50;
  for (let i = 0; i < 60; i++) {
    const milieu = Math.sqrt(bas * haut);
    const [a, b] = largeur(modele, milieu);
    if (a * PAGE.h + b > PAGE.w) haut = milieu;
    else bas = milieu;
  }
  const sortie = placer(modele, bas, 0, 0, PAGE.w, PAGE.h, { photos: [], carte: null });
  sortie.photos.sort((a, b) => (Math.abs(a.w - b.w) > 0.5 ? b.w - a.w : a.x - b.x || a.y - b.y));
  return sortie;
}

const CHAMPS = [
  { cle: "lp", nom: "LP", unite: "mm" },
  { cle: "lt", nom: "LT", unite: "mm" },
  { cle: "ma", nom: "Masse", unite: "g" },
];
const BOUTON = { w: 84, h: 26 };
const VERT = "0.118 0.275 0.212";
const CLAIR = "0.77 0.86 0.8";
const JAUNE = "0.96 0.77 0";

// Trois formes de carte : une bande, une carte large, une colonne. Repères depuis le haut à gauche.
function dessinerCarte({ x, y, w, h: hauteur }) {
  const bord = 14;
  const gauche = x + bord;
  const droite = x + w - bord;
  if (hauteur < 100) {
    const centre = y + hauteur / 2;
    const pas = (droite - BOUTON.w - 2 - (gauche + 134)) / 3;
    return {
      date: { x: gauche, y: centre + 5 },
      bouton: { x: droite - BOUTON.w, y: centre - BOUTON.h / 2 },
      champs: CHAMPS.map((_, i) => {
        const debut = gauche + 134 + i * pas;
        return { nom: { x: debut, y: centre - 14 }, boite: { x: debut, y: centre - 9, w: pas - 10, h: 28 } };
      }),
    };
  }
  if (hauteur < 215) {
    const pas = (droite - gauche + 8) / 3;
    const boite = 34;
    const yBoite = y + hauteur - bord - boite;
    return {
      date: { x: gauche, y: y + bord + 17 },
      bouton: { x: droite - BOUTON.w, y: y + bord },
      champs: CHAMPS.map((_, i) => ({
        nom: { x: gauche + i * pas, y: yBoite - 6 },
        boite: { x: gauche + i * pas, y: yBoite, w: pas - 8, h: boite },
      })),
    };
  }
  const pas = 46;
  const boite = 38;
  const debut = y + hauteur - bord - BOUTON.h - 6 - 3 * pas;
  return {
    date: { x: gauche, y: y + bord + 17 },
    bouton: { x: gauche, y: y + hauteur - bord - BOUTON.h },
    champs: CHAMPS.map((_, i) => ({
      nom: { x: gauche, y: debut + i * pas + boite / 2 + 4 },
      boite: { x: gauche + 64, y: debut + i * pas, w: droite - gauche - 64, h: boite },
    })),
  };
}

const CP1252 = { "€": 0x80, "…": 0x85, "Œ": 0x8c, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "œ": 0x9c };

const hexa = (n, chiffres) => n.toString(16).toUpperCase().padStart(chiffres, "0");

// Texte dessiné : une police standard du PDF, donc le jeu de caractères de Windows.
function texteDessine(texte) {
  const codes = [...String(texte)].map((ch) => {
    const n = ch.codePointAt(0);
    if (CP1252[ch]) return CP1252[ch];
    return (n >= 0x20 && n < 0x7f) || (n >= 0xa0 && n <= 0xff) ? n : 0x3f;
  });
  return `<${codes.map((n) => hexa(n, 2)).join("")}>`;
}

// Texte des notes, des champs et des propriétés : UTF-16.
function texteLibre(texte) {
  let sortie = "FEFF";
  for (let i = 0; i < texte.length; i++) sortie += hexa(texte.charCodeAt(i), 4);
  return `<${sortie}>`;
}

const point = (n) => String(Math.round(n * 100) / 100);
const points = (...liste) => liste.map(point).join(" ");

function ligne(corps, x, y, texte, couleur) {
  return `BT /F1 ${corps} Tf ${couleur} rg ${points(x, y)} Td ${texteDessine(texte)} Tj ET\n`;
}

// Rectangle à coins arrondis, repère du PDF : y part du bas.
function arrondi(x, y, w, hauteur, r) {
  const k = r * 0.4477;
  const d = x + w;
  const t = y + hauteur;
  return `${points(x + r, y)} m ${points(d - r, y)} l ${points(d - k, y, d, y + k, d, y + r)} c `
    + `${points(d, t - r)} l ${points(d, t - k, d - k, t, d - r, t)} c `
    + `${points(x + r, t)} l ${points(x + k, t, x, t - k, x, t - r)} c `
    + `${points(x, y + r)} l ${points(x, y + k, x + k, y, x + r, y)} c h `;
}

// Le PDF s'écrit page après page : une photo peut rester un Blob, sans passer en mémoire.
// page({ date, mesures, reponse, photos: [{ data, w, h }] }), puis fin() rend les morceaux du fichier.
export function creerPdf(maintenant = new Date()) {
  const CATALOGUE = 1, PAGES = 2, GRAS = 3, INFO = 4, REPONSE = 5;
  const encodeur = new TextEncoder();
  const parts = [];
  const positions = [];
  const pages = [];
  const champs = [];
  const reponses = [];
  const deux = (n) => String(n).padStart(2, "0");
  const date = `(D:${maintenant.getFullYear()}${deux(maintenant.getMonth() + 1)}${deux(maintenant.getDate())}`
    + `${deux(maintenant.getHours())}${deux(maintenant.getMinutes())}${deux(maintenant.getSeconds())})`;
  let taille = 0;
  let dernier = REPONSE;

  const ajouter = (morceau) => {
    const data = typeof morceau === "string" ? encodeur.encode(morceau) : morceau;
    parts.push(data);
    taille += data.size ?? data.length;
  };
  const objet = (n, corps) => {
    positions[n] = taille;
    ajouter(`${n} 0 obj\n${corps}\nendobj\n`);
    return n;
  };
  const flux = (n, dico, contenu) => {
    const data = typeof contenu === "string" ? encodeur.encode(contenu) : contenu;
    positions[n] = taille;
    ajouter(`${n} 0 obj\n<< ${dico} /Length ${data.size ?? data.length} >>\nstream\n`);
    ajouter(data);
    ajouter("\nendstream\nendobj\n");
    return n;
  };
  const dessin = (n, w, hauteur, contenu) => flux(
    n,
    `/Type /XObject /Subtype /Form /BBox [0 0 ${points(w, hauteur)}] /Resources << /Font << /F1 ${GRAS} 0 R >> >>`,
    contenu,
  );

  ajouter("%PDF-1.7\n");
  ajouter(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  objet(GRAS, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  dessin(REPONSE, BOUTON.w, BOUTON.h, `${JAUNE} rg ${arrondi(0, 0, BOUTON.w, BOUTON.h, 5)} f\n`
    + ligne(13, 14.5, 8.5, "Réponse", "0 0 0"));

  // Un champ de formulaire : la valeur connue est déjà écrite, et reste modifiable.
  const poserChamp = (numero, champ, boite, valeur) => {
    const corps = 14;
    const y = PAGE.h - boite.y - boite.h;
    const texte = valeur == null ? "" : String(valeur).replace(".", ",");
    // Helvetica gras : un chiffre fait 0,556 de large, une virgule 0,278.
    const large = [...texte].reduce((s, ch) => s + (ch === "," ? 0.278 : 0.556), 0) * corps;
    const vue = dessin(dernier += 1, boite.w, boite.h, texte
      ? `/Tx BMC ${ligne(corps, (boite.w - large) / 2, boite.h / 2 - 5, texte, "0.11 0.1 0.08")}EMC\n`
      : "/Tx BMC EMC\n");
    champs.push(objet(dernier += 1, `<< /Type /Annot /Subtype /Widget /FT /Tx /T (${champ.cle}_${numero})`
      + ` /TU ${texteLibre(`${champ.nom} en ${champ.unite}, page ${numero}`)} /V ${texteLibre(texte)}`
      + ` /Rect [${points(boite.x, y, boite.x + boite.w, y + boite.h)}] /DA (/F1 ${corps} Tf 0.11 0.1 0.08 rg)`
      + ` /Q 1 /MaxLen 8 /F 4 /AP << /N ${vue} 0 R >> >>`));
    return dernier;
  };

  return {
    page(fiche) {
      const numero = pages.length + 1;
      const { photos: cases, carte } = montage(fiche.photos.length, pages.length);
      const plan = dessinerCarte(carte);
      const cadre = (c) => `${points(c.x, PAGE.h - c.y - c.h, c.w, c.h)} re`;
      let contenu = `${VERT} rg ${cadre(carte)} f\n`;
      const images = fiche.photos.map((photo, i) => {
        const place = cases[i];
        // La photo couvre sa case. Elle est déjà en 4:3, à très peu près.
        const echelle = Math.max(place.w / photo.w, place.h / photo.h);
        const w = photo.w * echelle;
        const hauteur = photo.h * echelle;
        const x = place.x + (place.w - w) / 2;
        const y = PAGE.h - place.y - place.h + (place.h - hauteur) / 2;
        contenu += `q ${cadre(place)} W n ${points(w, 0, 0, hauteur, x, y)} cm /I${i} Do Q\n`;
        return flux(
          dernier += 1,
          `/Type /XObject /Subtype /Image /Width ${photo.w} /Height ${photo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
          photo.data,
        );
      });
      contenu += ligne(13, plan.date.x, PAGE.h - plan.date.y, fiche.date || "", "1 1 1");
      const annotations = plan.champs.map(({ nom, boite }, i) => {
        const champ = CHAMPS[i];
        contenu += ligne(12, nom.x, PAGE.h - nom.y, `${champ.nom}, ${champ.unite}`, CLAIR);
        contenu += `1 1 1 rg ${arrondi(boite.x, PAGE.h - boite.y - boite.h, boite.w, boite.h, 4)} f\n`;
        return poserChamp(numero, champ, boite, fiche.mesures?.[champ.cle]);
      });
      const idContenu = flux(dernier += 1, "", contenu);
      const idPage = dernier += 1;
      const idNote = dernier += 1;
      const { x } = plan.bouton;
      const y = PAGE.h - plan.bouton.y - BOUTON.h;
      // Sans le drapeau Print, le bouton reste à l'écran et ne s'imprime pas.
      objet(idNote, `<< /Type /Annot /Subtype /Text /Rect [${points(x, y, x + BOUTON.w, y + BOUTON.h)}] /P ${idPage} 0 R`
        + ` /T ${texteLibre("Réponse")} /Contents ${texteLibre(fiche.reponse.join("\n"))}`
        + ` /M ${date} /Name /Help /C [${JAUNE}] /F 0 /AP << /N ${REPONSE} 0 R >> >>`);
      objet(idPage, `<< /Type /Page /Parent ${PAGES} 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}]`
        + ` /Resources << /Font << /F1 ${GRAS} 0 R >>`
        + ` /XObject << ${images.map((id, i) => `/I${i} ${id} 0 R`).join(" ")} >> >>`
        + ` /Contents ${idContenu} 0 R /Annots [${[...annotations, idNote].map((id) => `${id} 0 R`).join(" ")}] >>`);
      pages.push(idPage);
      reponses.push(`Page ${numero} : ${fiche.reponse.join(", ")}`);
    },
    fin() {
      const liste = (ids) => ids.map((id) => `${id} 0 R`).join(" ");
      objet(PAGES, `<< /Type /Pages /Count ${pages.length} /Kids [${liste(pages)}] >>`);
      objet(CATALOGUE, `<< /Type /Catalog /Pages ${PAGES} 0 R /PageLayout /SinglePage /Lang (fr-FR)`
        + ` /AcroForm << /Fields [${liste(champs)}] /DR << /Font << /F1 ${GRAS} 0 R >> >> /DA (/F1 14 Tf 0 g) >> >>`);
      objet(INFO, `<< /Title ${texteLibre("Oiseaux en main, fiches d'entraînement")} /Creator (BirdFile)`
        + ` /Subject ${texteLibre(reponses.join("\n"))} /CreationDate ${date} >>`);
      const debut = taille;
      const table = positions.slice(1).map((position) => `${String(position).padStart(10, "0")} 00000 n \n`).join("");
      ajouter(`xref\n0 ${dernier + 1}\n0000000000 65535 f \n${table}`
        + `trailer\n<< /Size ${dernier + 1} /Root ${CATALOGUE} 0 R /Info ${INFO} 0 R >>\nstartxref\n${debut}\n%%EOF\n`);
      return parts;
    },
  };
}
