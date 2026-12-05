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
  zipParts,
  etatSauvegarde,
  nomZip,
  horodatagesMedia,
  echelleEstimee,
  barreEchelle,
  corrigerFiche,
  tropPres,
  VUES,
} from "./logic.js";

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
assert.equal(csv.split("\r\n")[0].replace(/^\uFEFF/, ""), "bague;code;nom;latin;controle;vue;fichier;largeur;hauteur;zoom;focale_35mm;distance_m;mm_par_px;prise;duree_s");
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
  const morceaux = zipParts(fichiers, new Date(2026, 10, 8, 7, 0, 0));
  assert.equal(morceaux[1], fichiers[0].data);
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
assert.deepEqual(Object.keys(VUES), ["tete", "dessus", "croupion", "suscaudales", "aile", "queue", "profil", "face", "plastron"]);
assert.equal(etiquette("GA1", "", marqueVue("suscaudales")), "GA1 SUSCAUDALES");
assert.equal(vueSuivante(Object.keys(VUES), ["tete", "dessus", "croupion"], "croupion"), "suscaudales");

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

const traces = [
  /[A-Z]:[\\/]Users[\\/]/i,
  /\/(home|Users)\/[a-z]/,
  /\b(Pixel \d|Galaxy [A-Z]\d|SM-[A-Z]\d{3}|iPhone \d{1,2}( Pro| Plus| Max)*)\b/,
  /@gmail\.|@outlook\.|@hotmail\./i,
  /-?\d{1,2}\.\d{5,},\s*-?\d{1,3}\.\d{5,}/,
];
const textes = new Set([".js", ".mjs", ".css", ".html", ".md", ".py", ".webmanifest", ".txt", ".xml"]);
for (const nom of readdirSync(".")) {
  if (nom === "especes.json" || !textes.has(extname(nom))) continue;
  const texte = readFileSync(nom, "utf8");
  for (const trace of traces) {
    assert.equal(trace.test(texte), false, `${nom} contient une trace interdite`);
  }
}

console.log("ok");
