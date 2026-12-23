import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import {
  buildZip,
  cleanBague,
  crc32,
  criManquant,
  csvIndex,
  etiquette,
  codeApresOuverture,
  etatApresSaisie,
  etatControle,
  etatRetourSerie,
  extensionCri,
  incrementBague,
  ligneArchive,
  indexEspeces,
  lireEtiquetteAudio,
  lieuZip,
  lireEtiquetteJpeg,
  marqueVue,
  photoAcceptable,
  protocole,
  searchEspeces,
  tagAudio,
  tagJpeg,
  target43,
  vuesManquantes,
  zoomArchive,
  varianceLaplacien,
  avisNettete,
  NETTETE_MIN,
  lireExifZoom,
  vueSuivante,
  creerZip,
  etatSauvegarde,
  nomZip,
  horodatagesMedia,
  echelleEstimee,
  barreEchelle,
  corrigerFiche,
  tropPres,
  VUES,
  baguesConseillees,
  lireMesures,
  texteMesures,
  nomFiches,
} from "./logic.js";
import {
  PHOTO_ENTIERE, bougerCadre, creerPdf, dateCapture, fichesPossibles, montage, reponse, vuesOrdonnees, zoneCadre,
} from "./entrainement.js";

assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
const mini = indexEspeces([{ c: "PHYCOL", f: "Pouillot véloce", s: "Phylloscopus collybita" }]);
assert.equal(searchEspeces(mini, "collybita", 5)[0].c, "PHYCOL");
assert.equal(searchEspeces(mini, "Phylloscopus", 5)[0].c, "PHYCOL");
assert.equal(cleanBague(" ga-12 3 "), "GA123");
assert.equal(cleanBague("sx 12 3"), "SX123");
assert.equal(cleanBague("12ab34"), "12AB34");
assert.equal(cleanBague("GA50001B"), "GA50001B");
assert.equal(incrementBague("GA000123", 1), "GA000124");
assert.equal(incrementBague("12AB34", 1), "12AB35");
assert.equal(incrementBague("GA50001B", 1), "GA50001B");
assert.equal(incrementBague("GA41207", 10), "GA41217");
assert.equal(incrementBague("GA41207", 20), "GA41227");
assert.equal(incrementBague("GA000000", -1), "GA000000");
assert.equal(incrementBague("AB", 1), "AB");
assert.deepEqual(etatControle("ga41227", "PHYCOL"), { mode: "controle", serie: "GA41227", bague: "", codeSerie: "PHYCOL" });
assert.deepEqual(etatApresSaisie("controle", "GA41227", "v 44.55 66"), { mode: "controle", serie: "GA41227", bague: "V445566" });
assert.deepEqual(etatRetourSerie("GA41227", "PHYCOL"), { mode: "serie", serie: "GA41227", bague: "GA41227", code: "PHYCOL" });
assert.equal(codeApresOuverture("PHYCOL", null), "PHYCOL");
assert.equal(codeApresOuverture("", null), "");
assert.equal(codeApresOuverture("PHYCOL", { code: "ACRSCH" }), "ACRSCH");
assert.equal(codeApresOuverture("PHYCOL", { code: "" }), "");
assert.equal(codeApresOuverture("PHYCOL", {}), "");
assert.equal(protocole("PHYCOL").cri, "requis");
assert.equal(protocole("PHYCOLTRI").cri, "requis");
assert.equal(protocole("PHYCOLIBE").cri, "requis");
assert.equal(protocole("MOTFLA").cri, "requis");
assert.equal(protocole("MOTFLA").niveau, "aucune");
assert.equal(protocole("MOTFLAIAE").cri, "requis");
assert.equal(protocole("PHYBON").cri, "conseil");
assert.equal(protocole("PHYLUSACR").cri, "conseil");
assert.equal(protocole("PHYSTR").cri, "non");
assert.equal(protocole("ACRSCI").cri, "non");
assert.equal(criManquant("PHYCOL", false), true);
assert.equal(criManquant("PHYCOL", true), false);
assert.equal(criManquant("ACRSCI", false), false);
assert.equal(extensionCri("audio/webm;codecs=opus"), "webm");
assert.equal(extensionCri("audio/mp4"), "m4a");

const jpeg = new Uint8Array([0xff, 0xd8, 0x11, 0x22, 0xff, 0xd9]);
const tagged = tagJpeg(jpeg, "GA1 AILE_DROITE");
assert.equal(tagged[0], 0xff);
assert.equal(tagged[1], 0xd8);
assert.equal(tagged[2], 0xff);
assert.equal(tagged[3], 0xfe);
assert.equal(tagged.at(-2), 0xff);
assert.equal(tagged.at(-1), 0xd9);
const comment = new TextDecoder().decode(tagged.slice(6, 6 + "GA1 AILE_DROITE".length));
assert.equal(comment, "GA1 AILE_DROITE");
assert.equal(tagged[6 + "GA1 AILE_DROITE".length], 0x11);
assert.equal(etiquette("ga50001", "phycol", marqueVue("tete")), "GA50001 PHYCOL TETE");
assert.equal(etiquette("GA50001", "", marqueVue("aile")), "GA50001 AILE_DROITE");
assert.equal(etiquette("GA50001", "PHYCOL", ""), "GA50001 PHYCOL");
const photo = tagJpeg(jpeg, etiquette("GA50001", "PHYCOL", marqueVue("tete")));
assert.equal(lireEtiquetteJpeg(photo), "GA50001 PHYCOL TETE");
const photo2 = tagJpeg(photo, etiquette("GA50001", "ACRSCI", marqueVue("aile")));
assert.equal(lireEtiquetteJpeg(photo2), "GA50001 ACRSCI AILE_DROITE");
let com = 0;
for (let i = 0; i < photo2.length - 1; i++) if (photo2[i] === 0xff && photo2[i + 1] === 0xfe) com += 1;
assert.equal(com, 1);

function vintFixe(n) {
  return Uint8Array.of(0x40 | ((n >> 8) & 0x3f), n & 0xff);
}
function el(id, payload) {
  const body = typeof payload === "string" ? new TextEncoder().encode(payload) : payload;
  const size = body.length < 0x7f ? Uint8Array.of(0x80 | body.length) : vintFixe(body.length);
  const out = new Uint8Array(id.length + size.length + body.length);
  out.set(id, 0);
  out.set(size, id.length);
  out.set(body, id.length + size.length);
  return out;
}
function coller(...parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
function trouver(buf, seq) {
  outer: for (let i = 0; i <= buf.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) if (buf[i + j] !== seq[j]) continue outer;
    return i;
  }
  return -1;
}
const clusterBody = Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9);
const cluster = el(Uint8Array.of(0x1f, 0x43, 0xb6, 0x75), clusterBody);
const ebml = el(Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3), el(Uint8Array.of(0x42, 0x82), "webm"));
const segmentId = Uint8Array.of(0x18, 0x53, 0x80, 0x67);
const inconnu = Uint8Array.of(0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff);
const webm = coller(ebml, segmentId, inconnu, cluster);
const son = tagAudio(webm, "GA1 PHYCOL");
assert.equal(lireEtiquetteAudio(son), "GA1 PHYCOL");
assert.equal(trouver(son, clusterBody) > trouver(webm, clusterBody), true);
const son2 = tagAudio(son, "GA1 PHYCOL");
assert.equal(son2.length, son.length);
const son3 = tagAudio(son, "GA50001 ACRSCH");
assert.equal(lireEtiquetteAudio(son3), "GA50001 ACRSCH");
assert.equal(son3.length - son.length, ("GA50001 ACRSCH".length - "GA1 PHYCOL".length) * 2);
const connu = coller(ebml, segmentId, vintFixe(cluster.length), cluster);
const sonConnu = tagAudio(connu, "V445566 MOTFLA");
assert.equal(lireEtiquetteAudio(sonConnu), "V445566 MOTFLA");
assert.equal(trouver(sonConnu, clusterBody) > 0, true);
const mp4Body = Uint8Array.of(9, 8, 7, 6, 5);
const mp4 = coller(elBox("ftyp", new TextEncoder().encode("isom")), elBox("mdat", mp4Body));
function elBox(type, payload) {
  const out = new Uint8Array(8 + payload.length);
  const size = out.length;
  out[0] = (size >>> 24) & 255;
  out[1] = (size >>> 16) & 255;
  out[2] = (size >>> 8) & 255;
  out[3] = size & 255;
  out.set(new TextEncoder().encode(type), 4);
  out.set(payload, 8);
  return out;
}
const m4a = tagAudio(mp4, "GA50001 PHYCOL");
assert.equal(lireEtiquetteAudio(m4a), "GA50001 PHYCOL");
assert.equal(trouver(m4a, mp4Body), trouver(mp4, mp4Body));
const m4a2 = tagAudio(m4a, "GA50001 MOTFLAIAE");
assert.equal(lireEtiquetteAudio(m4a2), "GA50001 MOTFLAIAE");
assert.equal(trouver(m4a2, mp4Body), trouver(mp4, mp4Body));
assert.equal(tagAudio(Uint8Array.of(1, 2, 3, 4), "GA1").length, 4);

assert.deepEqual(protocole("ACRSCH").vues, ["tete", "dessus", "croupion"]);
assert.deepEqual(protocole("ACROLA").optionnelles, ["queue"]);
assert.deepEqual(protocole("HIPPALOPA").vues, ["profil", "aile", "queue"]);
assert.equal(protocole("HIPPALOPA").note.includes("opaca"), true);
assert.equal(protocole("HIPPOL").niveau, "aucune");
assert.equal(protocole("MOTFLA").niveau, "aucune");
assert.deepEqual(protocole("MOTFLAIAE").vues, ["tete", "face"]);
assert.equal(protocole("LANSEN").niveau, "conseil");
assert.deepEqual(protocole("SYLCANMOL").vues, ["queue", "tete"]);
assert.deepEqual(vuesManquantes("ACRSCI", ["tete"]), ["aile"]);
assert.deepEqual(vuesManquantes("LANSEN", []), []);

const list = indexEspeces([
  { c: "HIPPALOPA", s: "Hippolais pallida opaca", f: "Hypolaïs obscure", a: ["Iduna opaca"] },
  { c: "MOTFLAIAE", s: "Motacilla flava iberiae", f: "Bergeronnette ibérique", a: ["iberiae"] },
  { c: "SYLCAN", s: "Sylvia cantillans", f: "Fauvette passerinette", a: ["Curruca iberiae"] },
  { c: "ACRSCI", s: "Acrocephalus scirpaceus", f: "Rousserolle effarvatte" },
]);
assert.equal(searchEspeces(list, "opaca")[0].c, "HIPPALOPA");
assert.equal(searchEspeces(list, "iberiae")[0].c, "MOTFLAIAE");
assert.equal(searchEspeces(list, "curruca")[0].c, "SYLCAN");
assert.equal(searchEspeces(list, "effarvatte")[0].c, "ACRSCI");
list.push({ c: "SCISCH", s: "A. scirpaceus x a. schoenobaenus", f: "Hybride R. effarvatte x P. des joncs", q: "" });
list[list.length - 1].q = "scisch hybride r effarvatte x p des joncs a scirpaceus x a schoenobaenus";
assert.equal(searchEspeces(list, "effarvatte")[0].c, "ACRSCI");

assert.deepEqual(target43({
  imageWidth: { min: 320, max: 4000, step: 1 },
  imageHeight: { min: 240, max: 3000, step: 1 },
}), { imageWidth: 4000, imageHeight: 3000 });

assert.equal(photoAcceptable(4000, 3000).ok, true);
assert.equal(photoAcceptable(4032, 3024).ok, true);
assert.equal(photoAcceptable(3000, 4000).ok, false);
assert.equal(photoAcceptable(4032, 2268).ok, false);
assert.equal(photoAcceptable(1920, 1080).ok, false);
assert.equal(photoAcceptable(1920, 1440).raison.includes("2400"), true);

const phrasesZip = [
  lieuZip("birdfile_20261019_1530.zip", { ios: true, navigateur: "chrome" }),
  lieuZip("birdfile_20261019_1530.zip", { ios: true, navigateur: "safari" }),
  lieuZip("birdfile_20261019_1530.zip", { ios: true, navigateur: "safari", tablette: true, installe: true }),
  lieuZip("birdfile_20261019_1530.zip", { ios: true, navigateur: "firefox" }),
  lieuZip("birdfile_20261019_1530.zip", { android: true, installe: true }),
  lieuZip("birdfile_20261019_1530.zip", {}),
];
assert.match(phrasesZip[0], /téléchargements de Chrome/);
assert.match(phrasesZip[0], /ne demande pas de dossier/);
assert.match(phrasesZip[1], /Sur mon iPhone/);
assert.match(phrasesZip[1], /Réglages, Safari, Téléchargements/);
assert.match(phrasesZip[2], /Sur mon iPad/);
assert.match(phrasesZip[2], /même dossier que Safari/);
assert.match(phrasesZip[3], /Fichiers, Téléchargements/);
assert.match(phrasesZip[4], /L'icône utilise le même dossier/);
assert.match(phrasesZip[5], /dossier réglé dans le navigateur/);
for (const texte of phrasesZip) {
  assert.equal(texte.startsWith("birdfile_20261019_1530.zip"), true);
  assert.equal(/[—–]|--/.test(texte), false);
}

function lireZip(zip) {
  const fichiers = [];
  let curseur = 0;
  while (curseur + 30 <= zip.length) {
    const signature = (zip[curseur] | (zip[curseur + 1] << 8) | (zip[curseur + 2] << 16) | (zip[curseur + 3] << 24)) >>> 0;
    if (signature !== 0x04034b50) break;
    const methode = zip[curseur + 8] | (zip[curseur + 9] << 8);
    const taille = (zip[curseur + 18] | (zip[curseur + 19] << 8) | (zip[curseur + 20] << 16) | (zip[curseur + 21] << 24)) >>> 0;
    const nomLen = zip[curseur + 26] | (zip[curseur + 27] << 8);
    const extra = zip[curseur + 28] | (zip[curseur + 29] << 8);
    const debut = curseur + 30 + nomLen + extra;
    const nom = new TextDecoder().decode(zip.slice(curseur + 30, curseur + 30 + nomLen));
    assert.equal(methode, 0, nom);
    fichiers.push({ name: nom, data: zip.slice(debut, debut + taille) });
    curseur = debut + taille;
  }
  return fichiers;
}

const photoSansCode = ligneArchive(
  { bague: "GA1", code: "", nom: "Pouillot véloce", latin: "Phylloscopus collybita", controle: false },
  { vue: "tete", fichier: "GA1/tete.jpg", largeur: 4000, hauteur: 3000, zoom: 1, prise: "2026-11-08T07:00:00" },
  { nom: "Pouillot véloce", latin: "Phylloscopus collybita" },
);
assert.equal(photoSansCode.nom, "");
assert.equal(photoSansCode.latin, "");
assert.equal(photoSansCode.largeur, 4000);
assert.equal(photoSansCode.duree_s, "");
assert.equal(zoomArchive(null), "non lu");
assert.equal(zoomArchive(1), 1);
assert.equal(zoomArchive(0), 0);
const criCode = ligneArchive(
  { bague: "V445566", code: "PHYCOL", nom: "ancien", latin: "", controle: true },
  { vue: "cri", fichier: "V445566/cri.webm", duree_s: 4, prise: "2026-11-08T07:05:00" },
  { nom: "Pouillot véloce", latin: "Phylloscopus collybita" },
);
assert.equal(criCode.nom, "Pouillot véloce");
assert.equal(criCode.latin, "Phylloscopus collybita");
assert.equal(criCode.controle, "oui");
assert.equal(criCode.vue, "cri");
assert.equal(criCode.duree_s, 4);
assert.equal(criCode.zoom, "");
const csv = csvIndex([photoSansCode, criCode, { nom: "a;b", bague: "GA2" }]);
assert.equal(csv.split("\r\n")[0].replace(/^\uFEFF/, ""), "bague;code;nom;latin;controle;vue;fichier;largeur;hauteur;zoom;focale_35mm;distance_m;mm_par_px;prise;duree_s;age;sexe;lp;lt;ma");
assert.equal(csv.includes("V445566/cri.webm"), true);
assert.equal(csv.includes("Phylloscopus collybita"), true);
assert.equal(csv.includes('"a;b"'), true);
const lignesCsv = csv.replace(/^\uFEFF/, "").split("\r\n");
assert.equal(lignesCsv[1].includes("Pouillot"), false);
assert.equal(lignesCsv[2].includes("Pouillot véloce;Phylloscopus collybita"), true);
const zip = buildZip([
  { name: "GA1/tete.jpg", data: tagged },
  { name: "index.csv", data: new TextEncoder().encode(csv) },
], new Date(2026, 10, 8, 7, 0, 0));
assert.ok(zip.byteLength > 32);
const extraits = lireZip(zip);
assert.deepEqual(extraits.map((fichier) => fichier.name), ["GA1/tete.jpg", "index.csv"]);
assert.equal(extraits[0].data.length, tagged.length);
assert.equal(lireEtiquetteJpeg(extraits[0].data), "GA1 AILE_DROITE");
assert.equal(new TextDecoder().decode(extraits[1].data).includes("GA1/tete.jpg"), true);
assert.equal(new TextDecoder().decode(extraits[1].data).includes("V445566/cri.webm"), true);

// Netteté
{
  const w = 64;
  const plat = new Uint8Array(w * w).fill(128);
  assert.equal(varianceLaplacien(plat, w, w), 0);
  const damier = new Uint8Array(w * w).map((_, i) => (((i % w) + Math.floor(i / w)) % 2 ? 255 : 0));
  assert.ok(varianceLaplacien(damier, w, w) > 1000);
  const pente = new Uint8Array(w * w).map((_, i) => Math.round((i % w) * 2));
  assert.ok(varianceLaplacien(pente, w, w) < NETTETE_MIN);
  assert.deepEqual(avisNettete([3, 400, 5]), { score: 400, floue: false });
  assert.equal(avisNettete([2, 4]).floue, true);
  assert.equal(avisNettete([]), null);
}

// EXIF zoom
{
  const tiff = new DataView(new ArrayBuffer(64));
  tiff.setUint16(0, 0x4949, true);
  tiff.setUint16(2, 42, true);
  tiff.setUint32(4, 8, true);
  tiff.setUint16(8, 1, true);
  tiff.setUint16(10, 0x8769, true);
  tiff.setUint16(12, 4, true);
  tiff.setUint32(14, 1, true);
  tiff.setUint32(18, 26, true);
  tiff.setUint16(26, 2, true);
  tiff.setUint16(28, 0xa404, true);
  tiff.setUint16(30, 5, true);
  tiff.setUint32(32, 1, true);
  tiff.setUint32(36, 56, true);
  tiff.setUint16(40, 0xa405, true);
  tiff.setUint16(42, 3, true);
  tiff.setUint32(44, 1, true);
  tiff.setUint16(48, 52, true);
  tiff.setUint32(56, 200, true);
  tiff.setUint32(60, 100, true);
  const corps = new Uint8Array(tiff.buffer);
  const app1 = new Uint8Array(4 + 6 + corps.length);
  app1.set([0xff, 0xe1, ((app1.length - 2) >> 8) & 255, (app1.length - 2) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  app1.set(corps, 10);
  const jpeg = new Uint8Array([0xff, 0xd8, ...app1, 0xff, 0xd9]);
  assert.deepEqual(lireExifZoom(jpeg), { zoom: 2, focale35: 52, distance: null });
  assert.deepEqual(lireExifZoom(tagJpeg(jpeg, "GA1 TETE")), { zoom: 2, focale35: 52, distance: null });
  // Numérateur à 0 : pas de zoom numérique.
  assert.equal(lireExifZoom(new Uint8Array([0xff, 0xd8, ...app1.map((v, i) => (i === 66 ? 0 : v)), 0xff, 0xd9])).zoom, 1);
  assert.deepEqual(lireExifZoom(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), { zoom: null, focale35: null, distance: null });
  assert.deepEqual(lireExifZoom(new Uint8Array([1, 2, 3])), { zoom: null, focale35: null, distance: null });
}

// Échelle estimée
{
  const e = echelleEstimee(0.25, 26, 4000);
  assert.ok(Math.abs(e.champMm - 332.69) < 0.1);
  assert.ok(Math.abs(e.mmParPx - 0.0832) < 0.001);
  assert.equal(echelleEstimee(0, 26, 4000), null);
  assert.equal(echelleEstimee(Infinity, 26, 4000), null);
  assert.equal(echelleEstimee(0.25, null, 4000), null);
  assert.equal(echelleEstimee(0.25, 26, 0), null);
  assert.deepEqual(barreEchelle(0.1, 0.25), { mm: 50, largeur: 125 });
  assert.equal(barreEchelle(0.1, 2).mm, 5);
  assert.equal(barreEchelle(0, 1), null);
}

// ZIP en morceaux
{
  const fichiers = [{ name: "A/tete.jpg", data: new Uint8Array([1, 2, 3]) }, { name: "index.csv", data: new Uint8Array([4]) }];
  const ranges = [];
  const zip = creerZip(new Date(2026, 10, 8, 7, 0, 0), (m) => { ranges.push(m); return m; });
  for (const f of fichiers) zip.ajouter(f.name, f.data);
  const morceaux = zip.fin();
  assert.equal(morceaux[1], fichiers[0].data);
  assert.equal(ranges.length, 2);
  // Fin du ZIP : un seul disque, deux fichiers, pas de commentaire.
  assert.deepEqual([...morceaux.at(-1).slice(0, 12)], [0x50, 0x4b, 5, 6, 0, 0, 0, 0, 2, 0, 2, 0]);
  assert.deepEqual([...morceaux.at(-1).slice(-2)], [0, 0]);
  const total = morceaux.reduce((n, p) => n + p.length, 0);
  const plat = new Uint8Array(total);
  let o = 0;
  for (const p of morceaux) { plat.set(p, o); o += p.length; }
  assert.deepEqual(plat, buildZip(fichiers, new Date(2026, 10, 8, 7, 0, 0)));
  assert.deepEqual(lireZip(plat).map((f) => f.name), ["A/tete.jpg", "index.csv"]);
}

// Sauvegarde
{
  const oiseaux = [
    { bague: "A", vues: { tete: { ts: "2026-11-08T06:00:00.000Z" } } },
    { bague: "B", vues: {}, memo: { ts: "2026-11-08T20:00:00.000Z" } },
    { bague: "C", vues: {} },
  ];
  assert.deepEqual(etatSauvegarde(oiseaux, "", "2026-11-08T21:00:00.000Z"), { n: 2, rappel: true });
  assert.deepEqual(etatSauvegarde(oiseaux, "2026-11-08T10:00:00.000Z", "2026-11-08T21:00:00.000Z"), { n: 1, rappel: false });
  assert.deepEqual(etatSauvegarde(oiseaux, "2026-11-09T00:00:00.000Z", "2026-11-09T21:00:00.000Z"), { n: 0, rappel: false });
}

// Correction après coup
{
  const tete = { blob: "photo", ts: "2026-11-08T06:00:00.000Z" };
  const fiche = { bague: "GA41207", code: "PHYCOL", nom: "Pouillot véloce", latin: "", controle: false, vues: { tete }, cri: { blob: "son", ts: "2026-11-08T06:01:00.000Z" } };
  const ts = "2026-11-09T10:00:00.000Z";
  const simple = corrigerFiche(fiche, " ga 41270 ", null, false, ts);
  assert.equal(simple.fiche.bague, "GA41270");
  assert.equal(simple.fiche.vues.tete, tete);
  assert.equal(simple.fiche.cri.blob, "son");
  assert.equal(simple.fiche.code, "PHYCOL");
  assert.equal(simple.fiche.modifie, ts);
  assert.equal(fiche.bague, "GA41207");
  assert.equal(corrigerFiche(fiche, "GA41207", null, true, ts).fiche.controle, true);
  assert.equal(corrigerFiche(fiche, "GA41207", null, false, ts).raison, "Rien à corriger.");
  assert.equal(corrigerFiche(fiche, " - ", null, false, ts).raison, "Écris le bon numéro.");
  // Une fiche sans média sous le bon numéro est remplacée.
  assert.equal(corrigerFiche(fiche, "GA41270", { bague: "GA41270", vues: {} }, false, ts).fusion, undefined);
  // Une fiche avec médias est complétée, sans rien écraser.
  const cible = { bague: "GA41270", code: "", vues: { aile: { blob: "aile", ts: "2026-11-08T06:02:00.000Z" } }, memo: { blob: "voix", ts: "2026-11-08T06:03:00.000Z" } };
  const fusion = corrigerFiche(fiche, "GA41270", cible, false, ts);
  assert.equal(fusion.fusion, true);
  assert.deepEqual(Object.keys(fusion.fiche.vues).sort(), ["aile", "tete"]);
  assert.equal(fusion.fiche.cri.blob, "son");
  assert.equal(fusion.fiche.memo.blob, "voix");
  assert.equal(fusion.fiche.code, "PHYCOL");
  assert.equal(fusion.fiche.nom, "Pouillot véloce");
  const doublon = corrigerFiche(fiche, "GA41270", { bague: "GA41270", vues: { tete }, cri: { blob: "autre", ts } }, false, ts);
  assert.equal(doublon.fiche, undefined);
  assert.match(doublon.raison, /tête, cri/);
  const especes = corrigerFiche(fiche, "GA41270", { ...cible, code: "ACRSCI" }, false, ts);
  assert.equal(especes.fiche, undefined);
  assert.match(especes.raison, /ACRSCI/);
  for (const texte of [doublon.raison, especes.raison]) assert.equal(/[—–]|--/.test(texte), false);
  // Une correction après le dernier ZIP compte comme pas encore exportée.
  assert.deepEqual(etatSauvegarde([simple.fiche], "2026-11-08T12:00:00.000Z", "2026-11-09T10:30:00.000Z"), { n: 1, rappel: false });
  assert.deepEqual(etatSauvegarde([fiche], "2026-11-08T12:00:00.000Z", "2026-11-09T10:30:00.000Z"), { n: 0, rappel: false });
}

// Trop près pour l'objectif de la page
assert.equal(tropPres(0.1, 0.1, 0.5), true);
assert.equal(tropPres(0.11, 0.1, Infinity), true);
assert.equal(tropPres(0.3, 0.1, 0.5), false);
assert.equal(tropPres(0.1, 0.1, 0.15), false);
assert.equal(tropPres(undefined, 0.1, 0.5), false);
assert.equal(tropPres(0.1, 0, 0.5), false);

// Vues
assert.deepEqual(Object.keys(VUES), ["tete", "dessus", "croupion", "aile", "queue", "profil", "face", "plastron", "souscaudales"]);
assert.equal(etiquette("GA1", "", marqueVue("souscaudales")), "GA1 SOUSCAUDALES");
assert.equal(vueSuivante(Object.keys(VUES), ["face", "plastron"], "plastron"), "souscaudales");

assert.equal(nomZip(new Date(2026, 10, 8, 7, 5, 59)), "birdfile_20261108_0705.zip");
assert.equal(horodatagesMedia({ vues: {}, cri: { ts: "x" } }).length, 1);
assert.equal(horodatagesMedia(null).length, 0);

// Vue suivante
assert.equal(vueSuivante(["tete", "dessus", "croupion"], ["tete"], "tete"), "dessus");
assert.equal(vueSuivante(["tete", "dessus", "croupion"], ["tete", "dessus"], "dessus"), "croupion");
assert.equal(vueSuivante(["tete", "dessus", "croupion"], ["croupion", "dessus"], "croupion"), "tete");
assert.equal(vueSuivante(["tete", "aile"], ["tete", "aile"], "aile"), "");
assert.equal(vueSuivante(["tete", "aile"], [], "face"), "tete");
assert.equal(vueSuivante([], [], "tete"), "");
assert.equal(csvIndex([ligneArchive({ bague: "GA1" }, { vue: "tete", focale_35mm: 26 })]).split("\r\n")[1].split(";")[10], "26");

// ZIP au-delà de 4 Go : positions sur huit octets, dans les champs ZIP64. En deçà, rien ne change.
{
  const date = new Date(2026, 10, 8, 7, 0, 0);
  const fin = (depart, n = 2) => {
    const zip = creerZip(date, () => [], depart);
    for (let i = 0; i < n; i++) zip.ajouter(`A${i}`, new Uint8Array([1, 2, 3]));
    const [central, bout] = zip.fin();
    return { c: new DataView(central.buffer), b: new DataView(bout.buffer) };
  };
  const entree = 46 + 2; // en-tête central et nom de deux lettres
  const local = 30 + 2 + 3;
  const petit = fin(0);
  assert.equal(petit.b.byteLength, 22);
  assert.equal(petit.c.byteLength, 2 * entree);
  assert.equal(petit.c.getUint32(entree + 42, true), local);
  // Le premier fichier est juste avant la limite, le second après.
  const depart = 2 ** 32 - 10;
  const { c, b } = fin(depart);
  assert.deepEqual([c.getUint16(30, true), c.getUint32(42, true)], [0, depart]);
  assert.deepEqual([c.getUint16(entree + 30, true), c.getUint32(entree + 42, true)], [12, 0xffffffff]);
  assert.deepEqual([c.getUint16(2 * entree, true), c.getUint16(2 * entree + 2, true)], [1, 8]);
  assert.equal(c.getBigUint64(2 * entree + 4, true), BigInt(depart + local));
  const debut = BigInt(depart + 2 * local);
  assert.equal(b.byteLength, 56 + 20 + 22);
  assert.deepEqual([b.getUint32(0, true), b.getBigUint64(4, true)], [0x06064b50, 44n]);
  assert.deepEqual([b.getBigUint64(24, true), b.getBigUint64(32, true)], [2n, 2n]);
  assert.deepEqual([b.getBigUint64(40, true), b.getBigUint64(48, true)], [BigInt(c.byteLength), debut]);
  assert.deepEqual([b.getUint32(56, true), b.getBigUint64(64, true), b.getUint32(72, true)], [0x07064b50, debut + BigInt(c.byteLength), 1]);
  assert.deepEqual([b.getUint32(76, true), b.getUint16(86, true), b.getUint32(92, true)], [0x06054b50, 2, 0xffffffff]);
}

// Tailles de bagues du CRBPO
{
  const ref = JSON.parse(readFileSync("bagues.json", "utf8"));
  const codes = new Set(JSON.parse(readFileSync("especes.json", "utf8")).map((e) => e.c));
  for (const [code, lignes] of Object.entries(ref.especes)) {
    assert.ok(codes.has(code), `${code} absent d'especes.json`);
    for (const l of lignes) {
      for (const i of [l.t, ...(l.a || []).map((a) => a[0])]) if (i != null) assert.ok(ref.types[i], code);
    }
    assert.equal(baguesConseillees(ref, code).length, lignes.length, code);
  }
  const texte = (code) => baguesConseillees(ref, code).map((b) => `${b.titre} | ${b.detail}`);
  assert.deepEqual(texte("PRUCOL"), ["Bague S | alu, 3 x 5,5 mm, au tarse"]);
  assert.deepEqual(texte("ACCNIS"), [
    "Mâle, bague G | alu, 5 x 7 mm, au tarse",
    "Femelle, bague GY | alu, 6 x 7 mm, au tarse. Sinon F, alu, 7 x 9 mm, au tarse",
  ]);
  assert.deepEqual(texte("ALCATT"), ["Bague AX | alu, 4 x 4 mm, à recouvrement, au tarse"]);
  assert.deepEqual(texte("EGRGAR"), ["Bague K | acier, 11 x 10 mm, au tibia. Sinon H, alu, 11 x 10 mm, au tibia"]);
  assert.deepEqual(texte("MOTFLAIAE"), ["Bague 0 | alu, 2,3 x 5 mm, au tarse. Taille de MOTFLA"]);
  assert.equal(texte("LARCAC").length, 2);
  assert.ok(texte("LARCAC")[0].endsWith("Taille de LARCACCAC"));
  assert.deepEqual(texte("CYABIC"), [" | Pas de bague adaptée"]);
  assert.deepEqual(texte("FALCON"), [" | Taille de bague non précisée"]);
  assert.deepEqual(texte("ZZZZZZ"), []);
  assert.deepEqual(texte("ACR"), []);
  assert.deepEqual(baguesConseillees(null, "PRUCOL"), []);
}

// Âge et mesures
assert.deepEqual(lireMesures({ age: "1A", sexe: "F?", lp: " 73,5 ", lt: "23,8", ma: "17.5" }).mesures,
  { age: "1A", sexe: "F?", lp: 73.5, lt: 23.8, ma: 17.5 });
assert.equal(lireMesures({ age: "", sexe: "", lp: "", lt: " ", ma: "" }).mesures, null);
assert.equal(lireMesures({ lp: "abc" }).raison, "LP : écris un nombre, en mm.");
for (const lp of ["8", "12345", "8,25"]) assert.equal(lireMesures({ lp }).mesures.lp, Number(lp.replace(",", ".")));
for (const lp of ["123456", "8,255", "-8", "8 5"]) assert.ok(lireMesures({ lp }).raison, lp);
assert.equal(lireMesures({ ma: "0" }).raison, "Masse : écris un nombre, en grammes.");
assert.deepEqual(texteMesures({ age: "1A", lp: 62, lt: 23.8, ma: 17.5 }), ["LP 62 mm", "LT 23,8 mm", "17,5 g"]);
assert.deepEqual(texteMesures(undefined), []);
{
  const ligne = csvIndex([ligneArchive({ bague: "GA1", mesures: { age: "+1A", sexe: "M", lp: 73.5, ma: 18 } }, { vue: "tete" })]);
  assert.ok(ligne.split("\r\n")[1].endsWith(";+1A;M;73.5;;18"));
  const ts = "2026-11-09T10:00:00.000Z";
  const vue = (id) => ({ [id]: { ts } });
  const a = { bague: "GA1", vues: vue("tete"), mesures: { age: "1A", lp: 62 } };
  assert.deepEqual(corrigerFiche(a, "GA2", null, false, ts).fiche.mesures, a.mesures);
  const cadre = { x: 0.1, y: 0.2, c: 0.5 };
  assert.deepEqual(corrigerFiche({ ...a, vues: { tete: { ts, cadre } } }, "GA2", null, false, ts).fiche.vues.tete.cadre, cadre);
  const b = { bague: "GA2", vues: vue("aile"), mesures: { lp: 62, ma: 18 } };
  assert.deepEqual(corrigerFiche(a, "GA2", b, false, ts).fiche.mesures, { lp: 62, ma: 18, age: "1A" });
  const refus = corrigerFiche(a, "GA2", { ...b, mesures: { age: "+1A", lp: 62 } }, false, ts);
  assert.equal(refus.fiche, undefined);
  assert.match(refus.raison, /mêmes valeurs : âge/);
}

// Fiches d'entraînement
{
  assert.equal(nomFiches(new Date(2026, 10, 8, 7, 5)), "birdfile_fiches_20261108_0705.pdf");
  const ts = "2026-08-14T08:00:00.000Z";
  const oiseau = {
    bague: "GA41207", code: "PHOOCH", vues: { aile: { ts: "2026-08-15T08:02:00.000Z" }, tete: { ts } },
    mesures: { age: "1A", sexe: "M", lp: 85.5 },
  };
  assert.deepEqual(fichesPossibles([oiseau, { ...oiseau, code: "" }, { ...oiseau, vues: {} }]), [oiseau]);
  assert.deepEqual(vuesOrdonnees(oiseau), ["aile", "tete"]);
  assert.deepEqual(vuesOrdonnees({ vues: Object.fromEntries(Object.keys(VUES).map((id) => [id, {}])) }).sort(), Object.keys(VUES).sort());
  assert.equal(dateCapture(oiseau), "14 août 2026");
  const attendu = ["PHOOCH Rougequeue noir", "Phoenicurus ochruros", "Âge : 1A", "Sexe : M", "Bague : GA41207"];
  assert.deepEqual(reponse(oiseau, { nom: "Rougequeue noir", latin: "Phoenicurus ochruros" }), attendu);
  assert.deepEqual(reponse({ bague: "GA1", code: "PHOOCH", latin: "Phoenicurus ochruros" }), ["PHOOCH", "Phoenicurus ochruros", "Âge : non noté", "Sexe : non noté", "Bague : GA1"]);
  // Recadrage : le point visé ne bouge pas, le cadre reste dans la photo, le 4:3 aussi.
  const proche = (a, b) => ["x", "y", "c"].every((k) => Math.abs(a[k] - b[k]) < 1e-9);
  assert.ok(proche(bougerCadre(PHOTO_ENTIERE, { zoom: 2 }), { x: 0.25, y: 0.25, c: 0.5 }));
  assert.ok(proche(bougerCadre(PHOTO_ENTIERE, { zoom: 2, px: 0, py: 1 }), { x: 0, y: 0.5, c: 0.5 }));
  assert.ok(proche(bougerCadre({ x: 0.25, y: 0.25, c: 0.5 }, { dx: 0.1, dy: -0.2 }), { x: 0.2, y: 0.35, c: 0.5 }));
  assert.ok(proche(bougerCadre({ x: 0.25, y: 0.25, c: 0.5 }, { dx: 9, dy: -9 }), { x: 0, y: 0.5, c: 0.5 }));
  assert.ok(proche(bougerCadre({ x: 0.5, y: 0.1, c: 0.5 }, { zoom: 0.1 }), PHOTO_ENTIERE));
  assert.ok(proche(bougerCadre(PHOTO_ENTIERE, { zoom: 50 }), { x: 1 / 3, y: 1 / 3, c: 1 / 3 }));
  assert.deepEqual(zoneCadre(undefined, 4080, 3072), { x: 0, y: 0, w: 4080, h: 3072 });
  assert.deepEqual(zoneCadre({ x: 0.25, y: 0.5, c: 0.5 }, 4080, 3072), { x: 1020, y: 1536, w: 2040, h: 1536 });
  for (let c = 1 / 3; c < 1; c += 0.0137) {
    const zone = zoneCadre({ x: 1 - c, y: 1 - c, c }, 4080, 3072);
    assert.ok(zone.x + zone.w === 4080 && zone.y + zone.h === 3072, `cadre ${c}, un pixel hors de la photo`);
  }
  // Montage : page remplie, photos entières en 4:3, rien ne se recouvre, carte lisible.
  for (let n = 1; n <= 9; n++) {
    for (const variante of [0, 1]) {
      const { photos, carte } = montage(n, variante);
      const nom = `montage ${n}, variante ${variante}`;
      const cases = [...photos, carte];
      assert.equal(photos.length, n, nom);
      for (const c of photos) assert.ok(Math.abs(c.w / c.h - 4 / 3) < 0.001 && c.w >= 160, nom);
      assert.ok((carte.w >= 165 && carte.h >= 215) || (carte.w >= 235 && carte.h >= 118) || (carte.w >= 560 && carte.h >= 60), `${nom}, carte ${carte.w} x ${carte.h}`);
      for (const [i, c] of cases.entries()) {
        assert.ok(c.x > -0.1 && c.y > -0.1 && c.x + c.w < 960.1 && c.y + c.h < 540.1, nom);
        for (const d of cases.slice(i + 1)) {
          assert.ok(c.x + c.w <= d.x || d.x + d.w <= c.x || c.y + c.h <= d.y || d.y + d.h <= c.y, nom);
        }
      }
      const pleine = cases.reduce((t, c) => t + c.w * c.h, 0) / (960 * 540);
      assert.ok(pleine > 0.98, `${nom}, page remplie à ${pleine}`);
      for (let i = 1; i < n; i++) assert.ok(photos[i - 1].w >= photos[i].w - 0.51, nom);
    }
  }

  const pdf = creerPdf(new Date(2026, 7, 14));
  for (let i = 0; i < 2; i++) {
    pdf.page({ date: dateCapture(oiseau), mesures: oiseau.mesures, reponse: attendu, photos: [{ data: Uint8Array.of(0xff, 0xd8, 0xff, 0xd9), w: 1600, h: 1200 }] });
  }
  const octets = Buffer.concat(pdf.fin());
  const texte = octets.toString("latin1");
  const xref = Number(texte.match(/startxref\n(\d+)/)[1]);
  assert.ok(texte.startsWith("xref", xref));
  const entrees = texte.slice(xref).match(/^\d{10} 00000 n $/gm);
  entrees.forEach((e, i) => assert.ok(texte.startsWith(`${i + 1} 0 obj`, Number(e.slice(0, 10))), `objet ${i + 1}`));
  assert.match(texte, /\/Count 2 /);
  // Deux champs du même nom se rempliraient ensemble.
  assert.deepEqual([...texte.matchAll(/\/T \((\w+)\)/g)].map((m) => m[1]), ["lp_1", "lt_1", "ma_1", "lp_2", "lt_2", "ma_2"]);
  // La réponse est dans la note et dans les propriétés, jamais dans ce qui est dessiné.
  const utf16 = (t) => [...t].map((ch) => ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")).join("");
  const dessine = [...texte.matchAll(/<([0-9A-F]*)> Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).join(" ");
  assert.equal(texte.split(utf16("PHOOCH")).length - 1, 4);
  assert.ok(texte.includes(utf16("Page 1 : PHOOCH")) && texte.includes(utf16("Page 2 : PHOOCH")));
  assert.ok(!dessine.includes("Fiche") && dessine.includes("14 août 2026") && dessine.includes("85,5"));
  assert.equal((texte.match(/\/FT \/Tx/g) || []).length, 6);
  for (const secret of ["PHOOCH", "Rougequeue", "1A", "GA41207"]) assert.equal(dessine.includes(secret), false, secret);
}

// Le PDF relu comme un lecteur le ferait, sur toutes les mosaïques : rien ne sort de la page, rien ne se
// recouvre, chaque libellé est à côté de sa case.
{
  const pdf = creerPdf(new Date(2026, 7, 14, 6, 5, 4));
  const modeles = [];
  for (let n = 1; n <= 9; n++) for (let v = 0; v < 2; v++) modeles.push(montage(n, v));
  const mesures = { lp: 138.5, lt: 23.8, ma: 1250 };
  for (const { photos } of modeles) {
    // 1600 x 1190 : pas tout à fait 4:3, la photo doit quand même couvrir sa case.
    pdf.page({ date: "23 septembre 2026", mesures, reponse: ["X"], photos: photos.map((_, i) => ({ data: Uint8Array.of(0xff), w: 1600, h: i % 2 ? 1190 : 1210 })) });
  }
  const texte = Buffer.concat(pdf.fin()).toString("latin1");
  const table = texte.slice(Number(texte.match(/startxref\n(\d+)/)[1]));
  const objets = [...table.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => texte.slice(Number(m[1]), texte.indexOf("\nendobj", Number(m[1]))));
  const objet = (n) => objets[n - 1];
  const nombres = (t) => t.trim().split(/\s+/).map(Number);
  const reference = (t, cle) => objet(Number(t.match(new RegExp(`${cle} (\\d+) 0 R`))[1]));
  const pres = (a, b, marge = 0.02) => Math.abs(a - b) <= marge;
  const dans = (a, b, marge = 0) => a[0] >= b[0] + marge && a[1] >= b[1] + marge && a[2] <= b[2] - marge && a[3] <= b[3] - marge;
  const separes = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
  // Largeurs d'Helvetica gras, en millièmes du corps. Septembre est le mois le plus long.
  const LARGEURS = { " ": 278, ",": 278, t: 333, r: 389, b: 611, g: 611, p: 611, n: 611, o: 611, m: 889, L: 611, P: 667, T: 611, M: 833, R: 722 };
  const largeurTexte = (mot, corps) => ([...mot].reduce((t, ch) => t + (LARGEURS[ch] ?? 556), 0) * corps) / 1000;
  const textes = (t) => [...t.matchAll(/BT \/F1 (\d+) Tf ([\d. ]+) rg ([-\d.]+) ([-\d.]+) Td <([0-9A-F]*)> Tj ET/g)].map((m) => {
    const mot = Buffer.from(m[5], "hex").toString("latin1");
    return { mot, boite: [+m[3], +m[4], +m[3] + largeurTexte(mot, m[1]), +m[4] + 0.75 * m[1]] };
  });
  assert.match(table, new RegExp(`^xref\\n0 ${objets.length + 1}\\n0000000000 65535 f \\n[^]*/Size ${objets.length + 1} /Root 1 0 R`));
  for (const [, n, g] of texte.matchAll(/(\d+) (\d+) R\b/g)) assert.ok(objet(+n) && g === "0", `référence ${n} ${g} R`);
  for (const [, c] of texte.matchAll(/((?:[\d.]+ ){3})rg/g)) assert.ok(nombres(c).every((x) => x <= 1), `couleur ${c}`);
  assert.match(reference(table, "/Info"), /\(D:20260814060504\)/);
  const pages = [...reference(objet(1), "/Pages").matchAll(/(\d+) 0 R/g)].map((m) => objet(+m[1]));
  assert.equal(pages.length, modeles.length);
  assert.equal([...objet(1).match(/\/Fields \[(.*?)\]/)[1].matchAll(/(\d+) 0 R/g)].length, 3 * modeles.length);
  for (const [i, page] of pages.entries()) {
    const nom = `page ${i + 1}`;
    assert.match(page, /\/MediaBox \[0 0 960 540\]/);
    const dessin = reference(page, "/Contents");
    const bas = ({ x, y, w, h }) => [x, 540 - y - h, x + w, 540 - y];
    const { photos, carte } = modeles[i];
    const places = [...dessin.matchAll(/q ([-\d. ]+) re W n ([-\d. ]+) cm \/I(\d+) Do Q/g)].map((m) => {
      const [x, y, w, h] = nombres(m[1]);
      const [iw, b, c, ih, ix, iy] = nombres(m[2]);
      const taille = reference(page, `/I${m[3]}`).match(/\/Width (\d+) \/Height (\d+) .*\/BitsPerComponent 8 /);
      assert.ok(b === 0 && c === 0 && pres(iw / ih, taille[1] / taille[2], 0.001), `${nom}, photo déformée`);
      assert.ok(ix <= x + 0.02 && iy <= y + 0.02 && ix + iw >= x + w - 0.02 && iy + ih >= y + h - 0.02, `${nom}, case mal couverte`);
      assert.ok(pres(iw, w) || pres(ih, h), `${nom}, photo trop rognée`);
      assert.ok(pres(ix + iw / 2, x + w / 2) && pres(iy + ih / 2, y + h / 2), `${nom}, photo décentrée`);
      return [x, y, x + w, y + h];
    });
    assert.equal(places.length, photos.length, nom);
    photos.forEach((p, k) => assert.ok(bas(p).every((v, j) => pres(v, places[k][j])), `${nom}, case ${k}`));
    const [cx, cy, cw, ch] = nombres(dessin.match(/rg ([-\d. ]+) re f/)[1]);
    const fond = [cx, cy, cx + cw, cy + ch];
    assert.ok(bas(carte).every((v, j) => pres(v, fond[j])), `${nom}, carte`);

    const annotations = [...page.match(/\/Annots \[(.*?)\]/)[1].matchAll(/(\d+) 0 R/g)].map((m) => objet(+m[1]));
    const rects = annotations.map((a) => nombres(a.match(/\/Rect \[(.*?)\]/)[1]));
    const vues = annotations.map((a) => reference(a, "/AP << /N"));
    assert.equal(annotations.length, 4, nom);
    assert.match(annotations[3], /\/Subtype \/Text .*\/F 0 /);
    const ecrits = textes(dessin);
    assert.deepEqual(ecrits.map((t) => t.mot), ["23 septembre 2026", "LP, mm", "LT, mm", "Masse, g"], nom);
    const blocs = [...rects, ...ecrits.map((t) => t.boite)];
    blocs.forEach((b, k) => {
      assert.ok(dans(b, fond, 8), `${nom}, bloc ${k} hors de la carte`);
      for (const c of blocs.slice(k + 1)) assert.ok(separes(b, c), `${nom}, bloc ${k} recouvert`);
    });
    // Les coins arrondis partent des quatre bords de la case : fond blanc et champ au même endroit.
    const blancs = [...dessin.matchAll(/^1 1 1 rg (.*) h {2}f$/gm)].map((m) => {
      const v = nombres(m[1].replace(/[a-z]/g, " "));
      const x = v.filter((_, k) => k % 2 === 0);
      const y = v.filter((_, k) => k % 2);
      return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
    });
    assert.equal(blancs.length, 3, nom);
    ["138,5", "23,8", "1250"].forEach((valeur, k) => {
      const r = rects[k];
      assert.match(annotations[k], /\/Subtype \/Widget \/FT \/Tx .*\/Q 1 \/MaxLen 8 \/F 4 /);
      assert.ok(r[2] - r[0] >= 50 && r[3] - r[1] >= 25, `${nom}, case ${k} trop petite : ${r}`);
      assert.ok(blancs[k].every((v, j) => pres(v, r[j])), `${nom}, fond de la case ${k}`);
      const l = ecrits[k + 1].boite;
      const dessus = pres(l[0], r[0]) && l[1] - r[3] >= 3 && l[1] - r[3] <= 10;
      const gauche = r[0] - l[0] <= 70 && pres((l[1] + l[3]) / 2, (r[1] + r[3]) / 2, 3);
      assert.ok(dessus || gauche, `${nom}, libellé ${k} loin de sa case`);
      // La valeur déjà connue est au milieu de sa case.
      const [t] = textes(vues[k]);
      const boite = nombres(vues[k].match(/\/BBox \[(.*?)\]/)[1]);
      assert.equal(t.mot, valeur);
      assert.ok(boite[0] === 0 && boite[1] === 0 && pres(boite[2], r[2] - r[0]) && pres(boite[3], r[3] - r[1]), nom);
      assert.ok(pres((t.boite[0] + t.boite[2]) / 2, boite[2] / 2, 0.1) && pres((t.boite[1] + t.boite[3]) / 2, boite[3] / 2, 1), `${nom}, valeur ${valeur} décentrée`);
    });
    const [bouton] = textes(vues[3]);
    assert.equal(bouton.mot, "Réponse");
    assert.ok(dans(bouton.boite, nombres(vues[3].match(/\/BBox \[(.*?)\]/)[1]), 4), `${nom}, bouton`);
    assert.ok(pres(rects[3][2] - rects[3][0], 84) && pres(rects[3][3] - rects[3][1], 26), nom);
  }
}

// Hors ligne : tout module et toute donnée chargés par la page sont dans le cache.
{
  const sw = readFileSync("sw.js", "utf8");
  const app = readFileSync("app.js", "utf8");
  for (const [, nom] of app.matchAll(/"\.\/([\w.]+\.(?:js|json))"/g)) {
    if (nom !== "sw.js") assert.ok(sw.includes(`"./${nom}"`), `${nom} absent de sw.js`);
  }
}

const traces = [
  /[A-Z]:[\\/]Users[\\/]/i,
  /\/(home|Users)\/[a-z]/,
  /\b(Pixel \d|Galaxy [A-Z]\d|SM-[A-Z]\d{3}|iPhone \d{1,2}( Pro| Plus| Max)*)\b/,
  /@gmail\.|@outlook\.|@hotmail\./i,
  /-?\d{1,2}\.\d{5,},\s*-?\d{1,3}\.\d{5,}/,
];
const textes = new Set([".js", ".mjs", ".json", ".css", ".html", ".md", ".py", ".webmanifest", ".txt", ".xml"]);
for (const nom of readdirSync(".")) {
  if (nom === "especes.json" || !textes.has(extname(nom))) continue;
  const texte = readFileSync(nom, "utf8");
  for (const trace of traces) {
    assert.equal(trace.test(texte), false, `${nom} contient une trace interdite`);
  }
}

console.log("ok");
