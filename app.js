import {
  avisNettete,
  barreEchelle,
  cleanBague,
  codeApresOuverture,
  corrigerFiche,
  criManquant,
  csvIndex,
  echelleEstimee,
  etatApresSaisie,
  etatControle,
  etatRetourSerie,
  etatSauvegarde,
  etiquette,
  horodatagesMedia,
  extensionCri,
  incrementBague,
  lieuZip,
  indexEspeces,
  lireExifZoom,
  ligneArchive,
  marqueVue,
  nomZip,
  noteCri,
  photoAcceptable,
  protocole,
  searchEspeces,
  tagAudio,
  tagJpeg,
  target43,
  tropPres,
  varianceLaplacien,
  VUES,
  vueSuivante,
  vuesManquantes,
  zipParts,
  zoomArchive,
} from "./logic.js";

const $ = (id) => document.getElementById(id);

const state = {
  list: [],
  byCode: new Map(),
  bague: "",
  code: "",
  mode: "serie",
  serie: "",
  codeSerie: "",
  libres: false,
  enreg: "",
  sonDebut: 0,
  sonFlux: null,
  sonTicker: 0,
  lecteurs: { cri: { url: "", cle: "" }, memo: { url: "", cle: "" } },
  oiseaux: new Map(),
  cam: null,
  attente: null,
  vueEnCours: "",
  apercuUrl: "",
  choixPhoto: false,
  minis: new Map(),
  correction: "",
  eveil: null,
  eveilDemande: false,
  eveilMinuterie: 0,
};

const BAGUE_KEY = "bagues-bague";
const CODE_KEY = "bagues-code";
const MODE_KEY = "bagues-mode";
const SERIE_KEY = "bagues-serie";
const CODE_SERIE_KEY = "bagues-code-serie";
const SOLEIL_KEY = "bagues-soleil";
const ZIP_KEY = "bagues-dernier-zip";
const ECHELLE_KEY = "bagues-echelle";
const EVEIL_MS = 5 * 60 * 1000;

// L'écran reste allumé cinq minutes après le dernier toucher, pas plus, pour la batterie.
function garderEveille() {
  clearTimeout(state.eveilMinuterie);
  state.eveilMinuterie = setTimeout(relacherEveil, EVEIL_MS);
  if (state.eveil || state.eveilDemande || !navigator.wakeLock || document.visibilityState !== "visible") return;
  state.eveilDemande = true;
  navigator.wakeLock.request("screen").then((verrou) => {
    state.eveil = verrou;
    verrou.addEventListener("release", () => {
      if (state.eveil === verrou) state.eveil = null;
    });
  }).catch(() => {}).finally(() => {
    state.eveilDemande = false;
  });
}

function relacherEveil() {
  const verrou = state.eveil;
  state.eveil = null;
  if (verrou) verrou.release().catch(() => {});
}

function couperFlux(stream) {
  if (stream) stream.getTracks().forEach((piste) => piste.stop());
}

function vibrer(ms) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

function appliquerSoleil(actif) {
  document.documentElement.classList.toggle("soleil", actif);
  $("soleil").setAttribute("aria-pressed", actif ? "true" : "false");
}

function urlMini(vue, cle, gardees) {
  if (!vue?.mini) return "";
  const k = `${cle}:${vue.ts}`;
  gardees.add(k);
  let url = state.minis.get(k);
  if (!url) {
    url = URL.createObjectURL(vue.mini);
    state.minis.set(k, url);
  }
  return url;
}

function nettoyerMinis(gardees) {
  for (const [k, url] of state.minis) {
    if (gardees.has(k)) continue;
    URL.revokeObjectURL(url);
    state.minis.delete(k);
  }
}

function dire(texte) {
  $("msg").textContent = texte || "";
}

function signaler(texte) {
  $("cam-hint").textContent = texte;
  dire(texte);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function ouvrirBase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("bagues", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("oiseaux", { keyPath: "bague" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function lireTous(base) {
  return new Promise((resolve, reject) => {
    const req = base.transaction("oiseaux").objectStore("oiseaux").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function modifier(base, action) {
  return new Promise((resolve, reject) => {
    const tx = base.transaction("oiseaux", "readwrite");
    action(tx.objectStore("oiseaux"));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const ecrire = (base, record) => modifier(base, (store) => store.put(record));
const supprimer = (base, bague) => modifier(base, (store) => store.delete(bague));
const vider = (base) => modifier(base, (store) => store.clear());

function compter(oiseaux) {
  const total = { photos: 0, cris: 0, memos: 0, octets: 0, incomplets: 0, crisAbsents: 0 };
  for (const oiseau of oiseaux) {
    const vues = Object.values(oiseau.vues || {});
    total.photos += vues.length;
    for (const vue of vues) total.octets += vue.blob?.size || 0;
    for (const type of ["cri", "memo"]) {
      if (!oiseau[type]?.blob) continue;
      total[type === "cri" ? "cris" : "memos"] += 1;
      total.octets += oiseau[type].blob.size || 0;
    }
    if (vuesManquantes(oiseau.code, Object.keys(oiseau.vues || {})).length) total.incomplets += 1;
    if (criManquant(oiseau.code, !!oiseau.cri?.blob)) total.crisAbsents += 1;
  }
  return total;
}

function pluriel(n, un, plusieurs) {
  return `${n} ${n > 1 ? plusieurs : un}`;
}

function decompteFiches() {
  const oiseaux = [...state.oiseaux.values()];
  const total = compter(oiseaux);
  const audios = total.cris + total.memos;
  const morceaux = [pluriel(oiseaux.length, "bague", "bagues")];
  if (total.photos) morceaux.push(pluriel(total.photos, "photo", "photos"));
  if (audios) morceaux.push(pluriel(audios, "audio", "audios"));
  return morceaux.join(", ");
}

function calerDanger(panneau) {
  const vv = window.visualViewport;
  const sonde = document.createElement("div");
  sonde.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;margin:0;padding:0;pointer-events:none;";
  document.body.appendChild(sonde);
  const rect = sonde.getBoundingClientRect();
  sonde.remove();
  panneau.style.setProperty("--danger-haut", `${Math.max(0, -rect.top)}px`);
  panneau.style.setProperty("--danger-gauche", `${Math.max(0, -rect.left)}px`);
  panneau.style.setProperty("--danger-largeur", `${vv ? vv.width : window.innerWidth}px`);
  panneau.style.setProperty("--danger-hauteur", `${vv ? vv.height : window.innerHeight}px`);
}

function lacherDanger(panneau) {
  for (const nom of ["--danger-haut", "--danger-gauche", "--danger-largeur", "--danger-hauteur"]) {
    panneau.style.removeProperty(nom);
  }
}

function demanderEffacementTotal() {
  const panneau = $("danger");
  if (!panneau.hidden) return Promise.resolve(false);
  const detail = decompteFiches();
  const verbe = state.oiseaux.size > 1 || detail.includes(",") ? "vont quitter" : "va quitter";
  return new Promise((resolve) => {
    const oui = $("danger-oui");
    const non = $("danger-non");
    const vv = window.visualViewport;
    const suivre = () => calerDanger(panneau);
    let etape = 1;
    const fermer = (ok) => {
      panneau.hidden = true;
      lacherDanger(panneau);
      window.removeEventListener("scroll", suivre, true);
      window.removeEventListener("resize", suivre);
      if (vv) {
        vv.removeEventListener("resize", suivre);
        vv.removeEventListener("scroll", suivre);
      }
      oui.removeEventListener("click", surOui);
      non.removeEventListener("click", surNon);
      resolve(ok);
    };
    const montrer = () => {
      if (etape === 1) {
        $("danger-titre").textContent = "Effacer ces fiches ?";
        $("danger-detail").textContent = `${detail} ${verbe} le téléphone.`;
        oui.textContent = "Effacer";
        panneau.dataset.place = "haut";
      } else {
        $("danger-titre").textContent = "Effacement définitif";
        $("danger-detail").textContent = "Les photos et les audios partent du téléphone. Un ZIP déjà téléchargé reste.";
        oui.textContent = "Effacer définitivement";
        panneau.dataset.place = "bas";
      }
      panneau.hidden = false;
      calerDanger(panneau);
      panneau.scrollTop = 0;
      non.focus({ preventScroll: true });
    };
    window.addEventListener("scroll", suivre, true);
    window.addEventListener("resize", suivre);
    if (vv) {
      vv.addEventListener("resize", suivre);
      vv.addEventListener("scroll", suivre);
    }
    const surOui = () => {
      if (etape === 1) {
        etape = 2;
        montrer();
        return;
      }
      fermer(true);
    };
    const surNon = () => fermer(false);
    oui.addEventListener("click", surOui);
    non.addEventListener("click", surNon);
    montrer();
  });
}

function nomDuCode(code) {
  return state.byCode.get(code)?.f || "";
}

function latinDuCode(code) {
  return state.byCode.get(code)?.s || "";
}

function recordCourant() {
  if (!state.bague) return null;
  return state.oiseaux.get(state.bague) || null;
}

function etiqueterRecord(record) {
  record.code = state.code;
  record.nom = nomDuCode(state.code);
  record.latin = latinDuCode(state.code);
  record.controle = state.mode === "controle";
  return record;
}

function assurerRecord() {
  let record = state.oiseaux.get(state.bague);
  if (!record) {
    record = { bague: state.bague, vues: {} };
    state.oiseaux.set(state.bague, record);
  }
  return etiqueterRecord(record);
}

function sauverSession() {
  localStorage.setItem(BAGUE_KEY, state.bague);
  localStorage.setItem(CODE_KEY, state.code);
  localStorage.setItem(MODE_KEY, state.mode);
  localStorage.setItem(SERIE_KEY, state.serie);
  localStorage.setItem(CODE_SERIE_KEY, state.codeSerie);
}

function renderBague() {
  $("bague").value = state.bague;
  const proto = protocole(state.code);
  const rappel = [proto.note, noteCri(state.code)].filter(Boolean).join(" ");
  $("note").textContent = rappel;
  const record = recordCourant();
  const prises = new Set(Object.keys(record?.vues || {}));
  const sansCode = !state.code;
  const sansSerie = !sansCode && proto.vues.length === 0 && !state.libres;
  const controle = state.mode === "controle";
  $("stepper").classList.toggle("controle", controle);
  $("sauts").classList.toggle("controle", controle);
  $("bague").placeholder = controle ? "Numéro étranger" : "";
  $("suivante").textContent = controle ? "Retour à la série" : "Bague suivante";
  $("suivante").classList.toggle("primaire", controle || !!state.bague);
  $("serie-info").textContent = controle
    ? `Contrôle. La série reste ${state.serie || "vide"}.`
    : "";
  const bloque = !!state.enreg;
  for (const id of ["moins", "plus", "moins10", "plus10", "controle", "suivante"]) {
    $(id).disabled = bloque;
  }
  $("libres").hidden = !sansSerie;
  const gardee = horodatagesMedia(record).length > 0;
  if (state.correction !== state.bague || !gardee) state.correction = "";
  $("effacer-une").hidden = !gardee;
  $("corriger").hidden = !gardee || !!state.correction;
  $("corriger").disabled = bloque;
  $("correction").hidden = !state.correction;
  $("correction-oui").disabled = bloque;
  $("retirer-espece").disabled = bloque;
  renderEspeceFiche();
  renderSons(proto, record);
  renderRappel();
  const gardees = new Set();
  if (!state.bague) {
    $("vues").innerHTML = "";
    nettoyerMinis(gardees);
    return;
  }
  const base = !state.code || state.libres ? Object.keys(VUES) : [...proto.vues, ...proto.optionnelles];
  const ordre = [...new Set([...base, ...[...prises].filter((id) => VUES[id])])];
  $("vues").innerHTML = ordre.map((id) => {
    const vue = VUES[id];
    const fait = prises.has(id);
    const option = proto.optionnelles.includes(id);
    const classe = `vue${fait ? " fait" : ""}${option ? " option" : ""}`;
    const statut = fait ? "fait" : option ? "si doute" : proto.niveau === "requis" ? "à faire" : "";
    const mini = fait ? urlMini(record.vues[id], `${state.bague}:${id}`, gardees) : "";
    const image = mini ? `<img class="mini" src="${mini}" alt="">` : "";
    return `<button type="button" class="${classe}" data-vue="${id}">${image}<span>${esc(vue.label)}${statut ? `<br><small>${esc(statut)}</small>` : ""}</span></button>`;
  }).join("");
  nettoyerMinis(gardees);
}

function detailEspece(e) {
  return `<b>${esc(e.c)}</b> ${esc(e.f || "")}<small class="latin">${esc(e.s || "")}</small>`;
}

function renderEspeceFiche() {
  const espece = state.byCode.get(state.code);
  const choisi = !!state.code;
  $("espece-saisie").hidden = choisi;
  $("espece-recherche").disabled = choisi;
  if (choisi) {
    $("espece-ligne").innerHTML = `<b>${esc(state.code)}</b><span class="nom-espece">${esc(nomDuCode(state.code))}</span><small class="latin">${esc(espece?.s || "")}</small>`;
    $("retirer-espece").hidden = false;
    $("espece-recherche").value = "";
    $("espece-resultats").innerHTML = "";
    return;
  }
  $("espece-ligne").textContent = "";
  $("retirer-espece").hidden = true;
  const q = $("espece-recherche").value;
  const lignes = searchEspeces(state.list, q, 8);
  $("espece-resultats").innerHTML = lignes.map((e) => (
    `<button type="button" class="resultat" data-espece="${esc(e.c)}">${detailEspece(e)}</button>`
  )).join("");
}

function majLecteur(type, son) {
  const audio = $(`${type}-audio`);
  const lecteur = state.lecteurs[type];
  if (!son?.blob) {
    audio.hidden = true;
    return;
  }
  const cle = `${state.bague}:${son.ts}`;
  if (lecteur.cle !== cle) {
    if (lecteur.url) URL.revokeObjectURL(lecteur.url);
    lecteur.url = URL.createObjectURL(son.blob);
    lecteur.cle = cle;
    audio.src = lecteur.url;
  }
  audio.hidden = false;
}

function secondesSon(son) {
  return Math.max(1, Math.round((son?.duree || 0) / 1000));
}

function renderSons(proto, record) {
  const demande = proto.cri === "requis" || proto.cri === "conseil";
  for (const type of ["cri", "memo"]) {
    const bouton = $(type);
    const etat = $(`${type}-etat`);
    const son = record?.[type];
    const actif = state.enreg === type;
    bouton.hidden = !state.bague;
    bouton.disabled = !!state.enreg && !actif;
    bouton.classList.toggle("enregistrement", actif);
    if (actif) {
      bouton.textContent = "Stop";
      etat.textContent = type === "cri" ? "Relâche, puis stop." : "Parle, puis stop.";
      $(`${type}-audio`).hidden = true;
      continue;
    }
    majLecteur(type, son);
    if (son?.blob) {
      bouton.textContent = type === "cri" ? "Refaire l'audio" : "Refaire le mémo";
      etat.textContent = type === "cri"
        ? `${secondesSon(son)} s gardées sur ${state.bague}.`
        : `Mémo de ${secondesSon(son)} s sur ${state.bague}.`;
      continue;
    }
    if (type === "cri") {
      bouton.textContent = demande ? "Cri au relâché" : "Ajouter audio";
      etat.textContent = state.bague && proto.cri === "requis" ? "À prendre au relâché." : "";
    } else {
      bouton.textContent = "Mémo vocal";
      etat.textContent = "";
    }
  }
}

function sauvegarde() {
  return etatSauvegarde([...state.oiseaux.values()], localStorage.getItem(ZIP_KEY) || "", new Date().toISOString());
}

function memoireFragile() {
  const contexte = contexteNavigateur();
  return contexte.ios && !contexte.installe;
}

const AVIS_IOS = "Sur iPhone, ajoute la page à l'écran d'accueil. Sinon le navigateur peut effacer les fiches après 7 jours sans visite.";

function renderRappel() {
  const etat = sauvegarde();
  const morceaux = [];
  if (etat.rappel) morceaux.push(`${pluriel(etat.n, "bague", "bagues")} pas encore dans un ZIP depuis plus de 12 h. Fais l'export.`);
  if (memoireFragile() && state.oiseaux.size) morceaux.push(AVIS_IOS);
  $("rappel").textContent = morceaux.join(" ");
}

function renderCode() {
  const q = $("recherche").value;
  const lignes = searchEspeces(state.list, q, 20);
  $("resultats").innerHTML = lignes.map((e) => `<p class="resultat">${detailEspece(e)}</p>`).join("");
}

function renderExport() {
  const oiseaux = [...state.oiseaux.values()].sort((a, b) => a.bague.localeCompare(b.bague));
  const total = compter(oiseaux);
  const alertes = [
    total.incomplets ? `${total.incomplets} avec une vue requise manquante` : "",
    total.crisAbsents ? `${total.crisAbsents} sans le cri` : "",
  ].filter(Boolean).join(", ");
  const morceauxBilan = [pluriel(oiseaux.length, "bague", "bagues"), pluriel(total.photos, "photo", "photos")];
  if (total.cris) morceauxBilan.push(pluriel(total.cris, "cri", "cris"));
  if (total.memos) morceauxBilan.push(pluriel(total.memos, "mémo", "mémos"));
  morceauxBilan.push(`${(total.octets / 1e6).toFixed(0)} Mo`);
  const etat = sauvegarde();
  const attente = etat.n ? ` ${pluriel(etat.n, "bague", "bagues")} pas encore dans un ZIP.` : "";
  $("bilan").textContent = oiseaux.length
    ? `${morceauxBilan.join(", ")}.${alertes ? ` ${alertes}.` : ""}${attente}`
    : "Rien enregistré pour l'instant.";
  $("ios-memoire").hidden = !memoireFragile();
  $("ios-memoire").textContent = AVIS_IOS;
  $("liste").innerHTML = oiseaux.map((oiseau) => {
    const faites = Object.keys(oiseau.vues || {});
    const manque = vuesManquantes(oiseau.code, faites);
    const morceaux = [];
    if (oiseau.controle) morceaux.push("contrôle");
    if (manque.length) morceaux.push(`<span class="manque">manque ${esc(manque.map((id) => VUES[id].label).join(", "))}</span>`);
    else if (faites.length) morceaux.push(esc(faites.map((id) => VUES[id]?.label || id).join(", ")));
    if (oiseau.cri?.blob) morceaux.push("cri");
    else if (criManquant(oiseau.code, false)) morceaux.push(`<span class="manque">cri manquant</span>`);
    if (oiseau.memo?.blob) morceaux.push("mémo");
    return `<button type="button" class="oiseau" data-ouvrir="${esc(oiseau.bague)}"><b>${esc(oiseau.bague)}</b> ${esc(oiseau.code || "")}<br>${morceaux.join(", ")}</button>`;
  }).join("");
}

function onglet(nom) {
  for (const id of ["bague", "code", "export"]) {
    $(`tab-${id}`).hidden = id !== nom;
    document.querySelector(`[data-tab="${id}"]`).setAttribute("aria-selected", id === nom ? "true" : "false");
  }
  if (nom === "code") renderCode();
  if (nom === "export") renderExport();
  if (nom === "bague") renderBague();
}

function choisirCode(code) {
  if (state.enreg) return;
  state.code = code || "";
  state.libres = false;
  localStorage.setItem(CODE_KEY, state.code);
  const existant = state.bague && state.oiseaux.get(state.bague);
  if (existant) {
    etiqueterRecord(existant);
    existant.modifie = new Date().toISOString();
    if (state.base) ecrire(state.base, existant).catch(() => dire("Code pas enregistré."));
  }
  $("espece-recherche").value = "";
  sauverSession();
  renderBague();
}

function ouvrirBague(etat, codeSession) {
  state.mode = etat.mode;
  state.serie = etat.serie;
  state.bague = etat.bague;
  state.libres = false;
  state.code = codeApresOuverture(codeSession, state.oiseaux.get(state.bague));
  sauverSession();
}

function chargerBague(valeur) {
  if (state.enreg) return;
  ouvrirBague(etatApresSaisie(state.mode, state.serie, valeur), state.code);
  renderBague();
}

function sauter(delta) {
  if (state.mode !== "serie" || state.enreg) return;
  const base = $("bague").value || state.bague;
  if (!/\d/.test(cleanBague(base))) {
    dire("Écris d'abord le numéro de la série.");
    return;
  }
  chargerBague(incrementBague(base, delta));
}

function ouvrirControle() {
  if (state.enreg || state.mode === "controle") return;
  const etat = etatControle($("bague").value || state.bague || state.serie, state.code);
  state.mode = etat.mode;
  state.serie = etat.serie;
  state.codeSerie = etat.codeSerie;
  state.bague = "";
  state.code = "";
  state.libres = false;
  sauverSession();
  renderBague();
  dire("");
  $("bague").focus();
}

function retourSerie() {
  if (state.enreg) return;
  const etat = etatRetourSerie(state.serie, state.codeSerie);
  ouvrirBague(etat, etat.code);
  renderBague();
  dire("");
}

function majControleCorrection(oui) {
  const bouton = $("correction-controle");
  bouton.setAttribute("aria-pressed", oui ? "true" : "false");
  bouton.textContent = oui ? "Contrôle : oui" : "Contrôle : non";
}

function ouvrirCorrection() {
  const record = recordCourant();
  if (!record || state.enreg) return;
  state.correction = state.bague;
  $("correction-bague").value = state.bague;
  majControleCorrection(!!record.controle);
  $("correction-info").textContent = "";
  renderBague();
  $("correction-bague").focus();
}

// Le bon numéro reprend la fiche entière, en une transaction : écrit sous le nouveau numéro, retiré de l'ancien.
async function corriger() {
  const record = recordCourant();
  if (!record || state.enreg || !state.base) return;
  const ancienne = record.bague;
  const saisie = cleanBague($("correction-bague").value);
  const controle = $("correction-controle").getAttribute("aria-pressed") === "true";
  const resultat = corrigerFiche(record, saisie, state.oiseaux.get(saisie) || null, controle, new Date().toISOString());
  if (!resultat.fiche) {
    $("correction-info").textContent = resultat.raison;
    return;
  }
  const fiche = resultat.fiche;
  try {
    await modifier(state.base, (store) => {
      store.put(fiche);
      if (fiche.bague !== ancienne) store.delete(ancienne);
    });
  } catch {
    $("correction-info").textContent = "Correction pas enregistrée. Rien n'est changé.";
    return;
  }
  state.oiseaux.delete(ancienne);
  state.oiseaux.set(fiche.bague, fiche);
  state.correction = "";
  if (fiche.controle && state.mode === "serie") state.codeSerie = state.code;
  ouvrirBague({
    mode: fiche.controle ? "controle" : "serie",
    serie: fiche.controle ? state.serie : fiche.bague,
    bague: fiche.bague,
  }, state.code);
  renderBague();
  const morceaux = [];
  if (fiche.bague !== ancienne) {
    morceaux.push(resultat.fusion
      ? `${ancienne} ajoutée à ${fiche.bague}, avec ses photos et ses sons.`
      : `${ancienne} devient ${fiche.bague}, avec ses photos et ses sons.`);
  }
  if (!!record.controle !== fiche.controle) morceaux.push(`Contrôle : ${fiche.controle ? "oui" : "non"}.`);
  if (localStorage.getItem(ZIP_KEY)) morceaux.push("Refais le ZIP.");
  dire(morceaux.join(" "));
}

function paysage() {
  return window.matchMedia("(orientation: landscape)").matches;
}

function majOrientation() {
  const horizontal = paysage();
  $("cam-bloque").hidden = horizontal;
  $("declencheur").disabled = !horizontal || !state.cam;
  $("cam-natif").disabled = !horizontal;
}

function peutPhotoDirecte() {
  return window.isSecureContext
    && typeof ImageCapture === "function"
    && !!navigator.mediaDevices?.getUserMedia;
}

function lireZoom(track) {
  const zoom = track.getSettings ? track.getSettings().zoom : undefined;
  if (zoom == null) return { zoom: null, ok: true };
  return { zoom, ok: Math.abs(zoom - 1) < 0.02 };
}

// Zoom à 1 et mise au point continue, en un seul réglage. Lu ensuite, jamais réappliqué au déclenchement.
async function preparerPiste(track) {
  const caps = track.getCapabilities ? track.getCapabilities() : {};
  const modes = Array.isArray(caps.focusMode) ? caps.focusMode : [];
  const voulu = {};
  if (caps.zoom) voulu.zoom = 1;
  if (modes.includes("continuous")) voulu.focusMode = "continuous";
  if (Object.keys(voulu).length) {
    try { await track.applyConstraints({ advanced: [voulu] }); } catch { /* le réglage peut être refusé */ }
  }
  if (caps.zoom && !lireZoom(track).ok) {
    try {
      await track.applyConstraints({ advanced: [{ zoom: 1 }] });
    } catch {
      try { await track.applyConstraints({ zoom: 1 }); } catch { /* le réglage peut être refusé */ }
    }
  }
  const points = !!navigator.mediaDevices.getSupportedConstraints?.().pointsOfInterest;
  let toucher = "";
  if (points && modes.includes("single-shot")) toucher = "single-shot";
  else if (points && modes.includes("continuous")) toucher = "continuous";
  return { ...lireZoom(track), toucher, zoomReglable: !!caps.zoom, distanceLue: !!caps.focusDistance };
}

async function pointerMiseAuPoint(event) {
  const cam = state.cam;
  if (!cam?.track || !cam.toucher || !$("apercu").hidden) return;
  const video = $("video");
  const rect = video.getBoundingClientRect();
  const vw = video.videoWidth || 4;
  const vh = video.videoHeight || 3;
  const echelle = Math.min(rect.width / vw, rect.height / vh);
  const largeur = vw * echelle;
  const hauteur = vh * echelle;
  const gauche = (rect.width - largeur) / 2;
  const haut = (rect.height - hauteur) / 2;
  const x = (event.clientX - rect.left - gauche) / largeur;
  const y = (event.clientY - rect.top - haut) / hauteur;
  if (x < 0 || x > 1 || y < 0 || y > 1) return;
  const point = $("cam-point");
  point.style.left = `${gauche + x * largeur}px`;
  point.style.top = `${haut + y * hauteur}px`;
  point.hidden = false;
  clearTimeout(cam.pointMinuterie);
  cam.pointMinuterie = setTimeout(() => { point.hidden = true; }, 1200);
  const reglage = { pointsOfInterest: [{ x, y }], focusMode: cam.toucher };
  if (cam.zoomReglable) reglage.zoom = 1;
  try { await cam.track.applyConstraints({ advanced: [reglage] }); } catch { /* le téléphone peut refuser */ }
}

// Boutons et textes propres à la prise directe, cachés tant qu'elle n'est pas branchée.
function viderReglagesPhoto() {
  $("cam-info").textContent = "";
  $("cam-natif").hidden = true;
  $("cam-echelle").hidden = true;
  $("cam-point").hidden = true;
  montrerTropPres(false);
}

function montrerTropPres(oui) {
  $("cam-pres").hidden = !oui;
  $("cam-natif").classList.toggle("alerte", oui);
}

// La page n'a que l'objectif principal. Quand sa mise au point bute sur le minimum, le dire avant la prise.
// Chrome sur Android relit la distance à chaque getPhotoSettings.
function lancerSonde(track, ic) {
  const min = track.getCapabilities ? track.getCapabilities().focusDistance?.min : undefined;
  if (!(min > 0)) return 0;
  let plusLoin = 0;
  let suite = 0;
  let enCours = false;
  const active = () => state.cam?.track === track && $("apercu").hidden;
  return setInterval(async () => {
    if (enCours || !active()) return;
    enCours = true;
    try { await ic.getPhotoSettings?.(); } catch { /* lecture seule */ }
    enCours = false;
    if (!active()) return;
    const brut = track.getSettings ? track.getSettings().focusDistance : undefined;
    if (brut > plusLoin) plusLoin = brut;
    suite = tropPres(brut, min, plusLoin) ? suite + 1 : 0;
    montrerTropPres(suite >= 2);
  }, 700);
}

function couperCamera() {
  clearInterval(state.cam?.sonde);
  couperFlux(state.cam?.stream);
}

function preparerEcranPhoto(vueId) {
  state.vueEnCours = vueId;
  $("cam-titre").textContent = `${state.bague}  ${VUES[vueId].label}`;
  $("cam-hint").textContent = "";
  viderReglagesPhoto();
  $("cam").hidden = false;
  $("cam").classList.remove("fichier");
  $("cam-fichier").hidden = true;
  $("apercu").hidden = true;
  $("declencheur").hidden = false;
  document.querySelector("nav").hidden = true;
}

function activerModeFichier(message) {
  couperCamera();
  $("video").srcObject = null;
  state.cam = { mode: "fichier" };
  $("cam").classList.add("fichier");
  $("cam-fichier").hidden = false;
  viderReglagesPhoto();
  $("cam-zoom").textContent = "zoom lu sur la photo";
  if (message) {
    signaler(message);
  }
  majOrientation();
}

function ouvrirFichierPhoto() {
  const input = $("photo-fichier");
  input.value = "";
  state.choixPhoto = true;
  // Le click doit rester dans le geste, sinon iPhone ignore l'ouverture.
  input.click();
}

async function ouvrirCamera(vueId) {
  const saisi = cleanBague($("bague").value);
  if (saisi && saisi !== state.bague) chargerBague(saisi);
  if (!state.bague) {
    dire("Écris d'abord le numéro de bague.");
    return;
  }
  await fermerCamera();
  preparerEcranPhoto(vueId);
  if (!peutPhotoDirecte()) {
    activerModeFichier();
    return;
  }
  try {
    await brancherFlux();
  } catch {
    activerModeFichier("Prise directe indisponible. Le déclencheur ouvre l'appareil photo du téléphone.");
  }
}

async function brancherFlux() {
  // La taille demandée n'est qu'une préférence : elle rend l'aperçu net sans bloquer un appareil.
  const taille = { width: { ideal: 1920 }, height: { ideal: 1440 } };
  const essais = [
    { facingMode: { exact: "environment" }, aspectRatio: { exact: 4 / 3 }, ...taille },
    { facingMode: { ideal: "environment" }, aspectRatio: { ideal: 4 / 3 }, ...taille },
  ];
  let stream = null;
  for (const video of essais) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
      break;
    } catch { /* essai suivant */ }
  }
  if (!stream) {
    activerModeFichier("Caméra de la page refusée. Le déclencheur ouvre l'appareil photo du téléphone.");
    return;
  }
  const track = stream.getVideoTracks()[0];
  const zoom = await preparerPiste(track);
  if (!zoom.ok) {
    couperFlux(stream);
    activerModeFichier("Le zoom de la page n'est pas à 1. Le déclencheur ouvre l'appareil photo du téléphone.");
    return;
  }
  let ic;
  try {
    ic = new ImageCapture(track);
  } catch {
    couperFlux(stream);
    activerModeFichier("Prise directe indisponible. Le déclencheur ouvre l'appareil photo du téléphone.");
    return;
  }
  $("video").srcObject = stream;
  $("cam-zoom").textContent = zoom.zoom == null ? "zoom non lu" : `zoom ${zoom.zoom}`;
  state.cam = { stream, track, ic, zoom: zoom.zoom, toucher: zoom.toucher, zoomReglable: zoom.zoomReglable };
  state.cam.sonde = lancerSonde(track, ic);
  $("cam").classList.remove("fichier");
  $("cam-fichier").hidden = true;
  $("cam-natif").hidden = false;
  $("cam-echelle").hidden = !zoom.distanceLue;
  majBoutonEchelle();
  const reglages = track.getSettings ? track.getSettings() : {};
  $("cam-info").textContent = [
    track.label || "",
    reglages.width && reglages.height ? `aperçu ${reglages.width} x ${reglages.height}` : "",
    zoom.toucher ? "touche l'image pour la mise au point" : "mise au point automatique",
  ].filter(Boolean).join(", ");
  majOrientation();
}

async function fermerCamera() {
  if (state.apercuUrl) URL.revokeObjectURL(state.apercuUrl);
  state.apercuUrl = "";
  state.attente = null;
  state.choixPhoto = false;
  couperCamera();
  state.cam = null;
  $("video").srcObject = null;
  $("cam").hidden = true;
  $("cam").classList.remove("fichier");
  $("cam-fichier").hidden = true;
  $("apercu").hidden = true;
  document.querySelector("nav").hidden = false;
}

function messageRefusPhoto(raison) {
  if (state.cam?.mode === "fichier" && String(raison).startsWith("Pas au format")) {
    return `${raison} Dans l'appareil photo, choisis 4:3.`;
  }
  return raison;
}

// Douze carreaux de 256 px pris en pleine définition. Le plus net compte.
function mesurerNettete(bitmap) {
  const cote = 256;
  if (bitmap.width < cote * 4 || bitmap.height < cote * 3) return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = cote;
    canvas.height = cote;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const gris = new Uint8Array(cote * cote);
    const scores = [];
    for (let ty = 0; ty < 3; ty++) {
      for (let tx = 0; tx < 4; tx++) {
        const sx = Math.round(((tx + 0.5) * bitmap.width) / 4 - cote / 2);
        const sy = Math.round(((ty + 0.5) * bitmap.height) / 3 - cote / 2);
        ctx.drawImage(bitmap, sx, sy, cote, cote, 0, 0, cote, cote);
        const px = ctx.getImageData(0, 0, cote, cote).data;
        for (let i = 0, j = 0; i < gris.length; i++, j += 4) {
          gris[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
        }
        scores.push(varianceLaplacien(gris, cote, cote));
      }
    }
    return avisNettete(scores);
  } catch {
    return null;
  }
}

function echelleActive() {
  return localStorage.getItem(ECHELLE_KEY) === "1";
}

function majBoutonEchelle() {
  const actif = echelleActive();
  $("cam-echelle").textContent = actif ? "Échelle estimée : oui" : "Échelle estimée : non";
  $("cam-echelle").setAttribute("aria-pressed", actif ? "true" : "false");
}

function distancePiste(track) {
  const d = track?.getSettings ? track.getSettings().focusDistance : undefined;
  return Number.isFinite(d) && d > 0 ? d : null;
}

function nombre(valeur, chiffres) {
  return valeur.toLocaleString("fr-FR", { maximumFractionDigits: chiffres });
}

// Barre posée sur l'aperçu, jamais écrite dans le JPEG.
function placerBarre() {
  const barre = $("apercu-barre");
  const img = $("apercu-img");
  const mmParPx = state.attente?.echelle;
  if (!mmParPx || $("apercu").hidden || img.classList.contains("loupe") || !img.naturalWidth) {
    barre.hidden = true;
    return;
  }
  const rect = img.getBoundingClientRect();
  const base = $("apercu").getBoundingClientRect();
  const ecran = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
  const choix = barreEchelle(mmParPx, ecran);
  if (!choix) {
    barre.hidden = true;
    return;
  }
  const gauche = rect.left - base.left + (rect.width - img.naturalWidth * ecran) / 2;
  const haut = rect.top - base.top + (rect.height - img.naturalHeight * ecran) / 2;
  barre.style.left = `${gauche + 16}px`;
  barre.style.top = `${haut + 16}px`;
  $("apercu-barre-trait").style.width = `${choix.largeur}px`;
  $("apercu-barre-texte").textContent = `environ ${choix.mm} mm, estimé`;
  barre.hidden = false;
}

function fermerLoupe() {
  const img = $("apercu-img");
  img.classList.remove("loupe");
  img.style.transform = "";
  img.style.transformOrigin = "";
}

function basculerLoupe(event) {
  const img = $("apercu-img");
  if (img.classList.contains("loupe")) {
    fermerLoupe();
    return;
  }
  const rect = img.getBoundingClientRect();
  if (!img.naturalWidth || !img.naturalHeight) return;
  const affiche = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
  // Un pixel de la photo par pixel de l'écran, au plus six fois.
  const facteur = Math.min(6, 1 / affiche);
  if (facteur <= 1.05) return;
  img.style.transformOrigin = `${event.clientX - rect.left}px ${event.clientY - rect.top}px`;
  img.style.transform = `scale(${facteur})`;
  img.classList.add("loupe");
  $("apercu-barre").hidden = true;
}

async function faireMini(bitmap) {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = Math.max(1, Math.round((240 * bitmap.height) / bitmap.width));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.7));
  } catch {
    return null;
  }
}

function vuesAChainer() {
  return !state.code || state.libres ? Object.keys(VUES) : protocole(state.code).vues;
}

function prochaineVue(courante) {
  return vueSuivante(vuesAChainer(), Object.keys(recordCourant()?.vues || {}), courante);
}

function passerAVue(vueId) {
  state.vueEnCours = vueId;
  state.attente = null;
  if (state.apercuUrl) URL.revokeObjectURL(state.apercuUrl);
  state.apercuUrl = "";
  fermerLoupe();
  $("cam-titre").textContent = `${state.bague}  ${VUES[vueId].label}`;
  $("cam-hint").textContent = "";
  $("apercu").hidden = true;
  $("declencheur").hidden = false;
  majOrientation();
}

// Même vue, refaite avec l'appareil du téléphone, qui sait passer en macro.
// Synchrone : le clic doit rester dans le geste pour que le téléphone ouvre l'appareil.
function passerAuTelephone() {
  if (!state.cam || state.cam.mode === "fichier" || !paysage()) return;
  activerModeFichier("");
  passerAVue(state.vueEnCours);
  ouvrirFichierPhoto();
}

async function presenterPhoto(blob, zoomPiste, note, distanceLue = null) {
  const bitmap = await createImageBitmap(blob);
  const width = bitmap.width;
  const height = bitmap.height;
  const nettete = mesurerNettete(bitmap);
  const mini = await faireMini(bitmap);
  bitmap.close();
  const verdict = photoAcceptable(width, height);
  if (!verdict.ok) {
    signaler(messageRefusPhoto(verdict.raison));
    return;
  }
  const octets = new Uint8Array(await blob.arrayBuffer());
  const exif = lireExifZoom(octets);
  const zoom = zoomPiste ?? exif.zoom;
  const focale35 = exif.focale35;
  const distance = echelleActive() ? (distanceLue ?? exif.distance) : null;
  const echelle = echelleEstimee(distance, focale35, width);
  const tagged = tagJpeg(octets, etiquette(state.bague, state.code, marqueVue(state.vueEnCours)));
  const finalBlob = new Blob([tagged], { type: "image/jpeg" });
  state.attente = {
    vue: state.vueEnCours,
    blob: finalBlob,
    w: width,
    h: height,
    zoom,
    focale: focale35,
    distance: distance == null ? null : Math.round(distance * 1000) / 1000,
    echelle: echelle ? Math.round(echelle.mmParPx * 10000) / 10000 : null,
    mini,
    ts: new Date().toISOString(),
  };
  const suivante = prochaineVue(state.vueEnCours);
  $("garder").textContent = suivante ? `Garder, puis ${VUES[suivante].label}` : "Garder";
  if (state.apercuUrl) URL.revokeObjectURL(state.apercuUrl);
  state.apercuUrl = URL.createObjectURL(finalBlob);
  fermerLoupe();
  $("apercu-img").src = state.apercuUrl;
  const morceaux = [`${width} x ${height}`, zoom == null ? "zoom non lu" : `zoom ${zoom}`];
  if (focale35) morceaux.push(`${focale35} mm équivalent`);
  if (nettete) morceaux.push(`netteté ${nettete.score}`);
  if (echelleActive() && distance != null) morceaux.push(`distance environ ${Math.round(distance * 100)} cm`);
  if (echelle) morceaux.push(`environ ${nombre(echelle.mmParPx, 3)} mm par pixel`);
  if (echelleActive() && !echelle) morceaux.push("échelle non lue");
  const mesure = morceaux.join(", ");
  const direct = state.cam?.mode !== "fichier";
  let flou = "";
  if (nettete?.floue) {
    flou = direct
      ? "Photo peut-être floue. Touche l'image pour la loupe. De près, Appareil du téléphone passe en macro."
      : "Photo peut-être floue. Touche l'image pour la loupe, refais si besoin.";
  }
  $("refaire-natif").hidden = !direct;
  $("refaire-natif").classList.toggle("alerte", direct && !!nettete?.floue);
  const suite = [note, verdict.raison, flou].filter(Boolean).join(" ");
  $("apercu-info").textContent = suite ? `${mesure}. ${suite}` : mesure;
  $("apercu").hidden = false;
  $("declencheur").hidden = true;
  $("apercu-barre").hidden = true;
  $("apercu-img").decode().then(placerBarre).catch(() => {});
  if (suite) dire(suite);
}

async function bitmapDepuis(bytes, type) {
  const blob = new Blob([bytes], { type: type || "" });
  try {
    return await createImageBitmap(blob);
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

async function convertirEnJpeg(bytes, type) {
  let bitmap;
  try {
    bitmap = await bitmapDepuis(bytes, type);
  } catch {
    throw new Error("Photo illisible. Dans Réglages, Appareil photo, Formats, choisis Le plus compatible.");
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("conversion");
    ctx.drawImage(bitmap, 0, 0);
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!jpeg) throw new Error("conversion");
    return jpeg;
  } catch (error) {
    if (error?.message && error.message !== "conversion") throw error;
    throw new Error("Cette photo n'a pas pu être gardée en JPEG. Dans Réglages, Appareil photo, Formats, choisis Le plus compatible, puis refais-la.");
  } finally {
    bitmap.close();
  }
}

async function recevoirPhoto(file) {
  if (!state.vueEnCours || !state.bague || state.cam?.mode !== "fichier") return;
  $("declencheur").disabled = true;
  $("cam-hint").textContent = "Lecture de la photo.";
  try {
    const brut = new Uint8Array(await file.arrayBuffer());
    let blob;
    let note = "";
    if (brut.length >= 2 && brut[0] === 0xff && brut[1] === 0xd8) {
      blob = new Blob([brut], { type: "image/jpeg" });
    } else {
      blob = await convertirEnJpeg(brut, file.type);
      note = "Converti en JPEG.";
    }
    await presenterPhoto(blob, null, note);
  } catch (error) {
    signaler(error?.message || "La photo a échoué.");
  } finally {
    $("photo-fichier").value = "";
    majOrientation();
  }
}

async function declencher() {
  if (!state.cam || !paysage()) return;
  if (state.cam.mode === "fichier") {
    ouvrirFichierPhoto();
    return;
  }
  $("declencheur").disabled = true;
  try {
    const zoom = lireZoom(state.cam.track);
    $("cam-zoom").textContent = zoom.zoom == null ? "zoom non lu" : `zoom ${zoom.zoom}`;
    if (!zoom.ok) {
      signaler("Le zoom n'est pas à 1. Photo non gardée.");
      return;
    }
    let options;
    try {
      const caps = await state.cam.ic.getPhotoCapabilities();
      options = target43(caps) || {};
      if (Array.isArray(caps.fillLightMode) && caps.fillLightMode.includes("off")) {
        options.fillLightMode = "off";
      }
    } catch { /* prise sans réglage */ }
    let blob = null;
    // Le grand 4:3 d'abord, puis la prise par défaut si le téléphone refuse le réglage.
    for (const essai of options ? [options, undefined] : [undefined]) {
      try {
        blob = await state.cam.ic.takePhoto(essai);
        break;
      } catch { /* essai suivant */ }
    }
    if (!blob) {
      activerModeFichier("La prise directe a échoué. Nouveau déclenchement : l'appareil photo du téléphone s'ouvre.");
      return;
    }
    const distance = distancePiste(state.cam.track);
    vibrer(40);
    await presenterPhoto(blob, zoom.zoom, "", distance);
  } catch (error) {
    signaler(error?.message || "La photo a échoué.");
  } finally {
    majOrientation();
  }
}

async function garder() {
  if (!state.attente || !state.bague) return;
  const nouvelle = !state.oiseaux.has(state.bague);
  const record = assurerRecord();
  const vueGardee = state.attente.vue;
  const avant = record.vues[vueGardee];
  record.vues[vueGardee] = {
    blob: state.attente.blob,
    w: state.attente.w,
    h: state.attente.h,
    zoom: state.attente.zoom,
    focale: state.attente.focale ?? null,
    distance: state.attente.distance ?? null,
    echelle: state.attente.echelle ?? null,
    mini: state.attente.mini || null,
    ts: state.attente.ts,
  };
  try {
    await ecrire(state.base, record);
  } catch {
    if (avant) record.vues[vueGardee] = avant;
    else delete record.vues[vueGardee];
    if (nouvelle) state.oiseaux.delete(state.bague);
    signaler("Photo pas enregistrée. La mémoire est peut-être pleine : exporte, puis efface.");
    return;
  }
  dire(`${state.bague}, ${VUES[vueGardee].label} gardée.`);
  const suivante = prochaineVue(vueGardee);
  if (suivante && state.cam) {
    passerAVue(suivante);
    renderBague();
    return;
  }
  await fermerCamera();
  renderBague();
}

function libelleArchive(oiseau) {
  return { nom: nomDuCode(oiseau.code), latin: latinDuCode(oiseau.code) };
}

async function exporter() {
  const oiseaux = [...state.oiseaux.values()].sort((a, b) => a.bague.localeCompare(b.bague));
  const files = [];
  const rows = [];
  for (const oiseau of oiseaux) {
    for (const [vue, photo] of Object.entries(oiseau.vues || {})) {
      const chemin = `${oiseau.bague}/${vue}.jpg`;
      const pixels = new Uint8Array(await photo.blob.arrayBuffer());
      files.push({
        name: chemin,
        data: tagJpeg(pixels, etiquette(oiseau.bague, oiseau.code, marqueVue(vue))),
      });
      rows.push(ligneArchive(oiseau, {
        vue,
        fichier: chemin,
        largeur: photo.w ?? "",
        hauteur: photo.h ?? "",
        zoom: zoomArchive(photo.zoom),
        focale_35mm: photo.focale ?? "",
        distance_m: photo.distance ?? "",
        mm_par_px: photo.echelle ?? "",
        prise: photo.ts || "",
      }, libelleArchive(oiseau)));
    }
    for (const type of ["cri", "memo"]) {
      const son = oiseau[type];
      if (!son?.blob) continue;
      const chemin = `${oiseau.bague}/${type}.${extensionCri(son.mime)}`;
      const octets = new Uint8Array(await son.blob.arrayBuffer());
      files.push({
        name: chemin,
        data: tagAudio(octets, etiquette(oiseau.bague, oiseau.code, type === "memo" ? "MEMO" : "")),
      });
      rows.push(ligneArchive(oiseau, {
        vue: type,
        fichier: chemin,
        largeur: "",
        hauteur: "",
        zoom: "",
        prise: son.ts || "",
        duree_s: secondesSon(son),
      }, libelleArchive(oiseau)));
    }
  }
  if (!files.length) {
    dire("Rien à exporter.");
    return;
  }
  files.push({ name: "index.csv", data: new TextEncoder().encode(csvIndex(rows)) });
  const blob = new Blob(zipParts(files, new Date()), { type: "application/zip" });
  files.length = 0;
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(blob);
  lien.download = nomZip(new Date());
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 4000);
  localStorage.setItem(ZIP_KEY, new Date().toISOString());
  renderExport();
  const phrase = lieuZip(lien.download, contexteNavigateur());
  $("zip-lieu").hidden = false;
  $("zip-lieu").textContent = phrase;
  dire(`${lien.download} enregistré. L'endroit est écrit sous le bouton, dans Export.`);
}

function contexteNavigateur() {
  const ua = navigator.userAgent || "";
  const tablette = /iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const ios = tablette || /iPhone|iPod/.test(ua);
  const android = /Android/i.test(ua);
  let navigateur = "autre";
  if (/CriOS/i.test(ua)) navigateur = "chrome";
  else if (/FxiOS|Firefox/i.test(ua)) navigateur = "firefox";
  else if (/EdgiOS|Edg\//i.test(ua)) navigateur = "edge";
  else if (/Chrome\//i.test(ua)) navigateur = "chrome";
  else if (/Safari/i.test(ua)) navigateur = "safari";
  const installe = window.navigator.standalone === true
    || window.matchMedia("(display-mode: standalone)").matches;
  return { ios, android, navigateur, tablette, installe };
}

function brancher() {
  document.querySelector("nav").addEventListener("click", (event) => {
    const bouton = event.target.closest("[data-tab]");
    if (bouton) onglet(bouton.dataset.tab);
  });
  $("bague").addEventListener("change", () => chargerBague($("bague").value));
  $("bague").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      chargerBague($("bague").value);
      $("bague").blur();
    }
  });
  $("moins").addEventListener("click", () => sauter(-1));
  $("plus").addEventListener("click", () => sauter(1));
  $("moins10").addEventListener("click", () => sauter(-10));
  $("plus10").addEventListener("click", () => sauter(10));
  $("controle").addEventListener("click", ouvrirControle);
  $("suivante").addEventListener("click", () => {
    if (state.mode === "controle") retourSerie();
    else sauter(1);
  });
  $("cri").addEventListener("click", () => basculerSon("cri"));
  $("memo").addEventListener("click", () => basculerSon("memo"));
  $("espece-recherche").addEventListener("input", renderEspeceFiche);
  $("espece-resultats").addEventListener("click", (event) => {
    const bouton = event.target.closest("[data-espece]");
    if (bouton) choisirCode(bouton.dataset.espece);
  });
  $("retirer-espece").addEventListener("click", () => {
    choisirCode("");
    $("espece-recherche").focus();
  });
  $("libres").addEventListener("click", () => {
    state.libres = true;
    renderBague();
  });
  $("corriger").addEventListener("click", ouvrirCorrection);
  $("correction-controle").addEventListener("click", () => {
    majControleCorrection($("correction-controle").getAttribute("aria-pressed") !== "true");
  });
  $("correction-non").addEventListener("click", () => {
    state.correction = "";
    renderBague();
  });
  $("correction-oui").addEventListener("click", corriger);
  $("correction-bague").addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    $("correction-bague").blur();
    corriger();
  });
  $("effacer-une").addEventListener("click", async () => {
    if (!state.bague || !state.oiseaux.has(state.bague)) return;
    if (!confirm(`Effacer ${state.bague} ?`)) return;
    try {
      await supprimer(state.base, state.bague);
    } catch {
      dire(`${state.bague} pas effacée.`);
      return;
    }
    state.oiseaux.delete(state.bague);
    renderBague();
    dire(`${state.bague} effacée.`);
  });
  $("vues").addEventListener("click", (event) => {
    const bouton = event.target.closest("[data-vue]");
    if (bouton) ouvrirCamera(bouton.dataset.vue);
  });
  $("recherche").addEventListener("input", renderCode);
  $("liste").addEventListener("click", (event) => {
    const bouton = event.target.closest("[data-ouvrir]");
    if (!bouton || state.enreg) return;
    const bague = bouton.dataset.ouvrir;
    const controle = !!state.oiseaux.get(bague)?.controle;
    ouvrirBague({ mode: controle ? "controle" : "serie", serie: controle ? state.serie : bague, bague }, state.code);
    onglet("bague");
  });
  $("zip").addEventListener("click", exporter);
  $("effacer").addEventListener("click", async () => {
    if (!state.oiseaux.size) return;
    if (!await demanderEffacementTotal()) return;
    try {
      await vider(state.base);
    } catch {
      dire("Effacement pas fait. Les fiches sont encore là.");
      return;
    }
    state.oiseaux.clear();
    renderExport();
    renderBague();
    dire("Fiches effacées du téléphone.");
  });
  $("cam-fermer").addEventListener("click", fermerCamera);
  $("declencheur").addEventListener("click", declencher);
  $("refaire").addEventListener("click", () => {
    passerAVue(state.vueEnCours);
    if (state.cam?.mode === "fichier" && paysage()) ouvrirFichierPhoto();
  });
  $("photo-fichier").addEventListener("change", () => {
    state.choixPhoto = false;
    const file = $("photo-fichier").files?.[0];
    if (!file || state.cam?.mode !== "fichier") {
      $("photo-fichier").value = "";
      return;
    }
    recevoirPhoto(file);
  });
  $("photo-fichier").addEventListener("cancel", () => {
    state.choixPhoto = false;
  });
  $("garder").addEventListener("click", garder);
  document.addEventListener("pointerdown", garderEveille, true);
  $("soleil").addEventListener("click", () => {
    const actif = !document.documentElement.classList.contains("soleil");
    localStorage.setItem(SOLEIL_KEY, actif ? "1" : "");
    appliquerSoleil(actif);
  });
  $("apercu-img").addEventListener("click", basculerLoupe);
  $("video").addEventListener("click", pointerMiseAuPoint);
  $("cam-natif").addEventListener("click", passerAuTelephone);
  $("refaire-natif").addEventListener("click", passerAuTelephone);
  window.addEventListener("resize", () => {
    if (!state.cam) return;
    majOrientation();
    placerBarre();
  });
  $("cam-echelle").addEventListener("click", () => {
    localStorage.setItem(ECHELLE_KEY, echelleActive() ? "" : "1");
    majBoutonEchelle();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    garderEveille();
    if (!state.choixPhoto) return;
    // Retour sans photo : certains navigateurs n'envoient ni change ni cancel.
    setTimeout(() => {
      if (state.choixPhoto && !$("photo-fichier").files?.length) state.choixPhoto = false;
    }, 1500);
  });
  window.addEventListener("pagehide", () => {
    // L'appareil photo du téléphone masque la page. pagehide ne doit pas jeter la vue en cours.
    if (state.choixPhoto) return;
    fermerCamera();
    if (state.enreg) arreterSon();
  });
}

function mimeCri() {
  if (!window.MediaRecorder) return "";
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

const SONS = {
  cri: {
    max: 30000,
    debit: 64000,
    // Le cri reste brut : pas de traitement de la voix.
    micro: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    court: "Cri trop court, refais-le au relâché.",
    garde: "cri gardé",
    rate: "Cri pas enregistré.",
    marque: "",
  },
  memo: {
    max: 120000,
    debit: 32000,
    micro: { channelCount: 1 },
    court: "Mémo trop court.",
    garde: "mémo gardé",
    rate: "Mémo pas enregistré.",
    marque: "MEMO",
  },
};

async function basculerSon(type) {
  if (state.enreg) {
    if (state.enreg === type) arreterSon();
    return;
  }
  const reglage = SONS[type];
  const saisi = cleanBague($("bague").value);
  if (saisi && saisi !== state.bague) chargerBague(saisi);
  if (!state.bague) {
    dire("Écris d'abord le numéro de bague.");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    dire("Enregistreur indisponible sur ce navigateur. Essaie Chrome ou Safari à jour.");
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: reglage.micro, video: false });
    const piste = stream.getAudioTracks()[0];
    if (type === "cri" && piste?.applyConstraints) {
      await piste.applyConstraints({
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      }).catch(() => {});
    }
    const mime = mimeCri();
    const options = { audioBitsPerSecond: reglage.debit };
    if (mime) options.mimeType = mime;
    const recorder = new MediaRecorder(stream, options);
    const chunks = [];
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data?.size) chunks.push(event.data);
    });
    recorder.addEventListener("stop", async () => {
      couperFlux(stream);
      const duree = Date.now() - state.sonDebut;
      state.enreg = "";
      clearInterval(state.sonTicker);
      const brut = new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" });
      if (duree < 400 || brut.size < 200) {
        dire(reglage.court);
        renderBague();
        return;
      }
      let garde = brut;
      try {
        const tagged = tagAudio(
          new Uint8Array(await brut.arrayBuffer()),
          etiquette(state.bague, state.code, reglage.marque),
        );
        garde = new Blob([tagged], { type: brut.type || "audio/webm" });
      } catch {
        garde = brut;
      }
      const record = assurerRecord();
      record[type] = { blob: garde, mime: brut.type, duree, ts: new Date().toISOString() };
      const ecriture = state.base ? ecrire(state.base, record) : Promise.resolve();
      ecriture.then(() => {
        dire(`${state.bague}, ${reglage.garde}.`);
        renderBague();
      }).catch(() => dire(reglage.rate));
    });
    state.sonFlux = recorder;
    state.enreg = type;
    state.sonDebut = Date.now();
    recorder.start(200);
    vibrer(40);
    state.sonTicker = setInterval(() => {
      if (state.enreg !== type) return;
      const ecoule = Date.now() - state.sonDebut;
      $(type).textContent = `Stop ${Math.floor(ecoule / 1000)} s`;
      if (ecoule >= reglage.max) arreterSon();
    }, 200);
    renderBague();
  } catch {
    dire("Micro refusé. Autorise le microphone pour ce site.");
  }
}

function arreterSon() {
  const recorder = state.sonFlux;
  if (recorder && recorder.state !== "inactive") {
    recorder.stop();
    vibrer([30, 60, 30]);
  }
}

async function demarrer() {
  brancher();
  appliquerSoleil(localStorage.getItem(SOLEIL_KEY) === "1");
  garderEveille();
  if (!window.isSecureContext) {
    dire("Ouvre la page depuis son adresse https, pas depuis un fichier.");
  }
  state.bague = localStorage.getItem(BAGUE_KEY) || "";
  state.code = localStorage.getItem(CODE_KEY) || "";
  state.mode = localStorage.getItem(MODE_KEY) === "controle" ? "controle" : "serie";
  state.serie = localStorage.getItem(SERIE_KEY) || "";
  state.codeSerie = localStorage.getItem(CODE_SERIE_KEY) || "";
  if (state.mode === "serie") state.serie = state.bague || state.serie;
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  try {
    const reponse = await fetch("./especes.json");
    state.list = indexEspeces(await reponse.json());
    state.byCode = new Map(state.list.map((espece) => [espece.c, espece]));
  } catch {
    dire("Liste des codes pas chargée.");
  }
  try {
    state.base = await ouvrirBase();
    for (const oiseau of await lireTous(state.base)) state.oiseaux.set(oiseau.bague, oiseau);
    const ouvert = state.oiseaux.get(state.bague);
    if (ouvert) {
      const code = codeApresOuverture(state.code, ouvert);
      if (code !== state.code) {
        state.code = code;
        sauverSession();
      }
    }
  } catch {
    dire("Mémoire locale indisponible.");
  }
  renderBague();
}

demarrer();
