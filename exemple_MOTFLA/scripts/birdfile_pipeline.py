#!/usr/bin/env python3
"""BirdFile : croise un export BirdFile avec une saisie de baguage et analyse les cris d'une espèce.

Exemple :
    python scripts/birdfile_pipeline.py --export donnees/birdfile_20261127_2235 \
        --bio donnees/saisie_MOTFLA.csv --species MOTFLA --outdir resultats

L'export peut être le ZIP de BirdFile ou ce ZIP décompressé. Le script ne modifie
jamais les fichiers d'entrée. Il écrit dans le dossier de sortie :

    <ESPECE>_individus.csv   une ligne par capture de l'espèce, avec ses médias
    <ESPECE>_medias.csv      une ligne par média, avec la capture associée
    <ESPECE>_cris.csv        une ligne par cri détecté et mesuré
    <ESPECE>_anomalies.csv   ce qui mérite une vérification (rien n'est corrigé)
    <ESPECE>_planche.png     un cri par oiseau, prêt à partager

Auteur : Kevin Guille. BirdFile : https://kevin-guille.github.io/birdfile/
"""

from __future__ import annotations

import argparse
import csv
import ctypes
import ctypes.util
import io
import logging
import math
import re
import shutil
import struct
import subprocess
import sys
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Optional

import matplotlib

matplotlib.use("Agg")
# DejaVu Sans est livrée avec matplotlib : la planche est la même sur toutes les machines.
matplotlib.rcParams["font.family"] = "DejaVu Sans"
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import scipy.io.wavfile as wavfile  # noqa: E402
from scipy import signal  # noqa: E402

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
log = logging.getLogger("birdfile")

SR = 48_000
DPI_PLANCHE = 200
VUES_SON = {"cri"}
VUES_MEMO = {"memo"}

# Colonnes retirées par --anonymize : lieux, coordonnées, personnes, session.
COLONNES_SENSIBLES = {
    "LON", "LAT", "LIEU", "LIEUDIT", "NUM SITE", "RESPONSABLE", "BAGUEUR", "OBSERVATEUR",
    "MEMO SESSION", "RE_SESSION", "FS", "HS", "DS",
}
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
        "septembre", "octobre", "novembre", "décembre"]


@dataclass(frozen=True)
class Reglages:
    """Réglages de détection et de mesure. Les seuils ont été calés sur Motacilla flava."""
    bande_khz: tuple[float, float] = (3.5, 9.5)   # bande où chercher les cris
    duree_min_s: float = 0.11                     # durée minimale d'un cri retenu
    tonalite_min_db: float = 22.0                 # pic étroit au-dessus de la médiane de la bande
    niveau_min_db: float = -55.0                  # niveau minimal du pic
    planche_ms: float = 250.0                     # largeur d'une vignette
    dynamique_db: float = 40.0                    # couleurs : du pic à 40 dB sous le pic


# ---------------------------------------------------------------------------
# Lecture tolérante des CSV et normalisation
# ---------------------------------------------------------------------------
def lire_csv(raw: bytes, nom: str) -> pd.DataFrame:
    """Lit un CSV en UTF-8 ou en Windows-1252 (export Excel), séparateur ; , ou tabulation."""
    for enc in ("utf-8-sig", "cp1252"):
        try:
            texte = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise SystemExit(f"{nom} : encodage illisible (ni UTF-8 ni Windows-1252).")
    premiere = texte.splitlines()[0] if texte else ""
    sep = max((";", ",", "\t"), key=premiere.count)
    df = pd.read_csv(io.StringIO(texte), sep=sep, dtype=str, keep_default_na=False)
    df.columns = [c.strip() for c in df.columns]
    return df.mask(df == "")


def nettoie_bague(v) -> str:
    """Même règle que cleanBague dans logic.js : majuscules, lettres et chiffres seulement."""
    return re.sub(r"[^A-Z0-9]", "", str(v if isinstance(v, str) else "").upper())


def nettoie_code(v) -> str:
    return re.sub(r"\s+", " ", str(v if isinstance(v, str) else "")).strip().upper()


def nom_fichier(code: str) -> str:
    return re.sub(r"[^A-Z0-9]+", "_", code).strip("_") or "ESPECE"


def nombre(v) -> float:
    try:
        return float(str(v).replace(",", "."))
    except (TypeError, ValueError):
        return math.nan


def colonne(df: pd.DataFrame, *noms: str) -> Optional[str]:
    """Retrouve une colonne sans tenir compte de la casse."""
    index = {c.upper(): c for c in df.columns}
    for n in noms:
        if n.upper() in index:
            return index[n.upper()]
    return None


# ---------------------------------------------------------------------------
# Accès à l'export (ZIP ou dossier), sans sortir de l'export
# ---------------------------------------------------------------------------
class Export:
    def __init__(self, chemin: Path):
        self.chemin = chemin
        self.zip = zipfile.ZipFile(chemin) if chemin.is_file() else None
        if self.zip is None and not chemin.is_dir():
            raise SystemExit(f"Export introuvable : {chemin}")
        self.noms = set(self.zip.namelist()) if self.zip else None

    @staticmethod
    def chemin_sur(rel: str) -> Optional[str]:
        rel = str(rel).replace("\\", "/").strip()
        p = PurePosixPath(rel)
        if not rel or p.is_absolute() or ".." in p.parts or re.match(r"^[A-Za-z]:", rel):
            return None
        return p.as_posix()

    def lire(self, rel: str) -> bytes:
        sur = self.chemin_sur(rel)
        if sur is None:
            raise ValueError(f"chemin refusé : {rel}")
        if self.zip is not None:
            if sur not in self.noms:
                raise FileNotFoundError(sur)
            return self.zip.read(sur)
        f = (self.chemin / sur).resolve()
        if self.chemin.resolve() not in f.parents:
            raise ValueError(f"chemin refusé : {rel}")
        return f.read_bytes()


# ---------------------------------------------------------------------------
# Décodage audio : ffmpeg si présent, sinon WebM/Opus par libopus
# ---------------------------------------------------------------------------
class LibOpus:
    """Lecteur WebM/Opus minimal adossé à la libopus du système."""

    _MAITRES = {0x1A45DFA3, 0x18538067, 0x1654AE6B, 0xAE, 0x1F43B675, 0xA0}

    def __init__(self) -> None:
        lib = ctypes.util.find_library("opus") or "libopus.so.0"
        self.lib = ctypes.CDLL(lib)
        self.lib.opus_decoder_create.argtypes = [ctypes.c_int32, ctypes.c_int, ctypes.POINTER(ctypes.c_int)]
        self.lib.opus_decoder_create.restype = ctypes.c_void_p
        self.lib.opus_decode.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_ubyte), ctypes.c_int32,
                                         ctypes.POINTER(ctypes.c_int16), ctypes.c_int, ctypes.c_int]
        self.lib.opus_decode.restype = ctypes.c_int
        self.lib.opus_decoder_destroy.argtypes = [ctypes.c_void_p]

    @staticmethod
    def _vint(buf: bytes, pos: int, taille: bool) -> tuple[Optional[int], int]:
        premier = buf[pos]
        masque, n = 0x80, 1
        while n <= 8 and not (premier & masque):
            masque >>= 1
            n += 1
        if not taille:
            return int.from_bytes(buf[pos:pos + n], "big"), pos + n
        v = premier & (masque - 1)
        for i in range(1, n):
            v = (v << 8) | buf[pos + i]
        return (None if v == (1 << (7 * n)) - 1 else v), pos + n

    def paquets(self, data: bytes) -> tuple[Optional[bytes], list[bytes]]:
        tete, sortie, pos = None, [], 0
        while pos < len(data):
            eid, pos = self._vint(data, pos, False)
            taille, pos = self._vint(data, pos, True)
            if eid in self._MAITRES:
                continue
            if taille is None:
                break
            charge = data[pos:pos + taille]
            pos += taille
            if eid == 0x63A2:
                tete = charge
            elif eid in (0xA3, 0xA1):
                _, b = self._vint(charge, 0, True)
                lacing = (charge[b + 2] >> 1) & 3
                b += 3
                if lacing == 0:
                    sortie.append(charge[b:])
                    continue
                n = charge[b] + 1
                b += 1
                tailles: list[int] = []
                if lacing == 1:
                    for _ in range(n - 1):
                        t = 0
                        while charge[b] == 255:
                            t += 255
                            b += 1
                        t += charge[b]
                        b += 1
                        tailles.append(t)
                elif lacing == 2:
                    tailles = [(len(charge) - b) // n] * (n - 1)
                else:
                    t, b = self._vint(charge, b, True)
                    tailles = [t]
                    for _ in range(n - 2):
                        p0 = b
                        d, b = self._vint(charge, b, True)
                        t += d - ((1 << (7 * (b - p0) - 1)) - 1)
                        tailles.append(t)
                for t in tailles:
                    sortie.append(charge[b:b + t])
                    b += t
                sortie.append(charge[b:])
        return tete, sortie

    def decode(self, data: bytes) -> np.ndarray:
        tete, paquets = self.paquets(data)
        canaux, pre_skip = 1, 0
        if tete and tete.startswith(b"OpusHead"):
            canaux, pre_skip = tete[9], struct.unpack("<H", tete[10:12])[0]
        err = ctypes.c_int(0)
        dec = self.lib.opus_decoder_create(SR, canaux, ctypes.byref(err))
        if err.value or not dec:
            raise RuntimeError(f"libopus : erreur {err.value}")
        tampon = (ctypes.c_int16 * (5760 * canaux))()
        morceaux = []
        try:
            for p in paquets:
                if not p:
                    continue
                c = (ctypes.c_ubyte * len(p)).from_buffer_copy(p)
                n = self.lib.opus_decode(dec, c, len(p), tampon, 5760, 0)
                if n > 0:
                    a = np.ctypeslib.as_array(tampon)[: n * canaux].astype(np.float32)
                    morceaux.append(a.reshape(-1, canaux).mean(axis=1))
        finally:
            self.lib.opus_decoder_destroy(dec)
        if not morceaux:
            raise RuntimeError("aucun échantillon décodé")
        return np.concatenate(morceaux)[pre_skip:] / 32768.0


def decode_audio(data: bytes, fichier: str) -> np.ndarray:
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        p = subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ac", "1",
                            "-ar", str(SR), "-f", "s16le", "pipe:1"], input=data, capture_output=True)
        if p.returncode == 0 and p.stdout:
            return np.frombuffer(p.stdout, dtype=np.int16).astype(np.float32) / 32768.0
        raise RuntimeError(f"ffmpeg n'a pas pu lire le fichier ({p.stderr.decode(errors='replace').strip()[:120]})")
    if not fichier.lower().endswith(".webm"):
        raise RuntimeError("installer ffmpeg pour lire ce format (les .m4a viennent de l'iPhone)")
    try:
        return LibOpus().decode(data)
    except OSError:
        raise RuntimeError("ni ffmpeg ni libopus trouvés : installer ffmpeg") from None


# ---------------------------------------------------------------------------
# Détection et mesure des cris
# ---------------------------------------------------------------------------
def spectro_db(x: np.ndarray, nper: int, hop: int, nfft: Optional[int] = None):
    f, t, s = signal.spectrogram(x, fs=SR, window="hann", nperseg=nper, noverlap=nper - hop,
                                 nfft=nfft or nper, scaling="spectrum", mode="psd")
    return f, t, 10.0 * np.log10(s + 1e-20)


def detecte_cris(x: np.ndarray, r: Reglages) -> list[dict]:
    """Repère les sons tonals dans la bande de l'espèce (les bruits de manipulation sont larges bande)."""
    if len(x) < 1024:
        return []
    f, t, s = spectro_db(x, 512, 64)
    bande = (f >= r.bande_khz[0] * 1000) & (f <= r.bande_khz[1] * 1000)
    pic = s[bande].max(axis=0)
    tonal = pic - np.median(s[bande], axis=0)
    actif = (pic > np.percentile(pic, 20) + 15) & (tonal > 14)
    evts, i, n, trou = [], 0, len(actif), 15            # trou de 15 trames = 20 ms
    while i < n:
        if not actif[i]:
            i += 1
            continue
        j = i
        while j + 1 < n and (actif[j + 1] or actif[j + 1:j + 1 + trou].any()):
            j += 1
        while not actif[j]:
            j -= 1
        if t[j] - t[i] >= 0.025:
            m = actif[i:j + 1]
            evts.append(dict(debut=float(t[i]), fin=float(t[j]), niveau=float(pic[i:j + 1].max()),
                             tonalite=float(np.median(tonal[i:j + 1][m]))))
        i = j + 1
    return [e for e in evts if e["fin"] - e["debut"] >= r.duree_min_s
            and e["tonalite"] >= r.tonalite_min_db and e["niveau"] >= r.niveau_min_db]


def viterbi(S: np.ndarray, penalite: float = 1.0, saut: int = 14) -> np.ndarray:
    """Suit la ligne de fréquence la plus forte d'une trame à l'autre, avec un coût sur les sauts."""
    nf, nt = S.shape
    score = S[:, 0].copy()
    retour = np.zeros((nf, nt), dtype=np.int32)
    idx = np.arange(nf)
    for j in range(1, nt):
        meilleur = np.full(nf, -1e18)
        arg = np.zeros(nf, dtype=np.int32)
        for d in range(-saut, saut + 1):
            src = idx - d
            ok = (src >= 0) & (src < nf)
            cand = np.full(nf, -1e18)
            cand[ok] = score[src[ok]] - penalite * abs(d)
            mieux = cand > meilleur
            meilleur[mieux], arg[mieux] = cand[mieux], src[mieux]
        score = meilleur + S[:, j]
        retour[:, j] = arg
    chemin = np.zeros(nt, dtype=np.int32)
    chemin[-1] = int(np.argmax(score))
    for j in range(nt - 1, 0, -1):
        chemin[j - 1] = retour[chemin[j], j]
    return chemin


def mesure_cri(x: np.ndarray, e: dict, r: Reglages) -> dict:
    """Fréquences du cri, et modulation de son élément principal (seconde moitié du cri)."""
    hop, lo, hi = 16, r.bande_khz[0] - 0.2, r.bande_khz[1] + 0.1
    i0 = max(0, int((e["debut"] - 0.05) * SR) // hop * hop)
    i1 = min(len(x), int((e["fin"] + 0.05) * SR))
    f, t, s = spectro_db(x[i0:i1], 256, hop, 1024)
    t = t + i0 / SR
    fm = (f >= lo * 1000) & (f <= hi * 1000)
    fk = f[fm] / 1000.0
    out = dict(f_min_kHz=np.nan, f_max_kHz=np.nan, f_pic_kHz=np.nan, pente_kHz_s=np.nan,
               indice_modulation_kHz=np.nan, inversions=np.nan)
    tout = (t >= e["debut"]) & (t <= e["fin"] + 0.004)
    S = s[np.ix_(fm, tout)]
    if S.size == 0:
        return out
    k = np.unravel_index(np.argmax(S), S.shape)
    out["f_pic_kHz"] = round(float(fk[k[0]]), 2)
    ch = viterbi(np.clip(S, S.max() - 30, None))
    pw = S[ch, np.arange(S.shape[1])]
    fr = fk[ch][pw >= pw.max() - 20]
    out["f_min_kHz"], out["f_max_kHz"] = round(float(np.percentile(fr, 5)), 2), round(float(np.percentile(fr, 95)), 2)
    # élément principal : on saute les éléments d'introduction et la montée
    a2 = e["debut"] + 0.42 * (e["fin"] - e["debut"])
    tm = (t >= a2) & (t <= e["fin"] + 0.004)
    S, tt = s[np.ix_(fm, tm)], t[tm]
    if S.shape[1] < 20:
        return out
    ch = viterbi(np.clip(S, S.max() - 30, None))
    y, pw = fk[ch], S[ch, np.arange(S.shape[1])]
    garde = np.where(pw >= pw.max() - 22)[0]
    y, tt = y[garde[0]:garde[-1] + 1], tt[garde[0]:garde[-1] + 1]
    ap = int(np.argmax(y[:max(3, int(0.35 * len(y)))]))           # départ au sommet de l'élément
    y, tt = y[ap:], tt[ap:]
    if len(y) < 120 or np.median(y) < r.bande_khz[0] + 0.7:        # moins de 40 ms, ou ligne perdue
        return out
    ys = signal.savgol_filter(y, 9, 2)
    coef = np.polyfit(tt - tt[0], ys, 1)
    reste = ys - np.polyval(coef, tt - tt[0])
    hauts, _ = signal.find_peaks(ys, prominence=0.45)
    bas, _ = signal.find_peaks(-ys, prominence=0.45)
    out.update(pente_kHz_s=round(float(coef[0]), 1),
               indice_modulation_kHz=round(float(np.sqrt(np.mean(reste ** 2))), 2),
               inversions=int(len(hauts) + len(bas)))
    return out


# ---------------------------------------------------------------------------
# Photos : retirer l'EXIF sans réencoder
# ---------------------------------------------------------------------------
def jpeg_sans_exif(data: bytes) -> bytes:
    """Retire les blocs APP1 (EXIF, XMP) : modèle de téléphone, date, position. L'image ne change pas."""
    if data[:2] != b"\xff\xd8":
        return data
    out, pos = bytearray(b"\xff\xd8"), 2
    while pos + 4 <= len(data) and data[pos] == 0xFF:
        marque = data[pos + 1]
        if marque == 0xDA:                                   # début des données image
            break
        long = struct.unpack(">H", data[pos + 2:pos + 4])[0]
        if marque != 0xE1:
            out += data[pos:pos + 2 + long]
        pos += 2 + long
    return bytes(out + data[pos:])


# ---------------------------------------------------------------------------
# Planche
# ---------------------------------------------------------------------------
def periode(dates: pd.Series) -> str:
    d = pd.to_datetime(dates, dayfirst=True, errors="coerce").dropna()
    if d.empty:
        return ""
    a, b = d.min(), d.max()
    j = lambda x: f"{x.day} {MOIS[x.month - 1]}"
    if a.date() == b.date():
        return f"le {j(a)} {a.year}"
    if a.year == b.year and a.month == b.month:
        return f"du {a.day} au {j(b)} {b.year}"
    if a.year == b.year:
        return f"du {j(a)} au {j(b)} {b.year}"
    return f"du {j(a)} {a.year} au {j(b)} {b.year}"


def dessine_planches(oiseaux: list[dict], sons: dict, titre: str, sous_titre: str, notes: list[str],
                     r: Reglages, sortie: Path, base: str) -> list[Path]:
    INK, INK2, AXE = "#191919", "#666666", "#c2c2c2"
    lo, hi = r.bande_khz[0] - 1.0, r.bande_khz[1] + 1.0
    ticks_f = [v for v in range(math.ceil(lo), int(hi) + 1) if v % 2 == 1] or [math.ceil(lo)]
    pages = [oiseaux[i:i + 16] for i in range(0, len(oiseaux), 16)]
    fichiers = []
    for np_, page in enumerate(pages, 1):
        lignes = math.ceil(len(page) / 4)
        W, L, R, GX, PH, HEAD, GY, TOP = 8.0, 0.62, 0.28, 0.17, 1.30, 0.40, 0.20, 1.02
        PW = (W - L - R - 3 * GX) / 4
        pied = 0.30 + 0.17 * (len(notes) + 2)
        H = TOP + lignes * (HEAD + PH + GY) + 0.22 + pied
        fig = plt.figure(figsize=(W, H), dpi=DPI_PLANCHE, facecolor="white")
        rend = fig.canvas.get_renderer()

        def ligne(x_in, y_in, morceaux):
            x = x_in
            for txt, kw in morceaux:
                t = fig.text(x / W, y_in / H, txt, va="baseline", ha="left", **kw)
                x += t.get_window_extent(rend).width / fig.dpi

        suite = f"  ({np_}/{len(pages)})" if len(pages) > 1 else ""
        ligne(L, H - 0.42, [(titre + suite, dict(fontsize=16.5, fontweight="bold", color=INK))])
        ligne(L, H - 0.68, sous_titre)
        ligne(L, H - 0.87, [("Classés du cri le plus lisse, en haut à gauche, au plus modulé, en bas à droite.",
                             dict(fontsize=8.8, color=INK2))])
        for i, o in enumerate(page):
            li, co = divmod(i, 4)
            x0 = L + co * (PW + GX)
            y_haut = H - TOP - li * (HEAD + PH + GY) - HEAD
            ax = fig.add_axes([x0 / W, (y_haut - PH) / H, PW / W, PH / H])
            x = sons[o["fichier"]]
            mil = (o["debut"] + o["fin"]) / 2
            i0 = max(0, int((mil - r.planche_ms / 2000 - 0.01) * SR))
            i1 = min(len(x), int((mil + r.planche_ms / 2000 + 0.01) * SR))
            f, t, s = spectro_db(x[i0:i1], 256, 24, 1024)
            t = t + i0 / SR - (mil - r.planche_ms / 2000)
            fm, tm = (f >= lo * 1000) & (f <= hi * 1000), (t >= 0) & (t <= r.planche_ms / 1000)
            S = s[np.ix_(fm, tm)]
            pk = S.max()
            ax.imshow(S, origin="lower", aspect="auto", cmap="inferno", vmin=pk - r.dynamique_db, vmax=pk,
                      extent=[t[tm][0] * 1000, t[tm][-1] * 1000, lo, hi], interpolation="bilinear")
            for v in ticks_f:
                ax.axhline(v, color="white", alpha=0.12, lw=0.4)
            for v in range(100, int(r.planche_ms), 100):
                ax.axvline(v, color="white", alpha=0.12, lw=0.4)
            ax.set_xlim(0, r.planche_ms)
            ax.set_ylim(lo, hi)
            for sp in ax.spines.values():
                sp.set_visible(False)
            ax.set_yticks(ticks_f)
            ax.set_xticks(list(range(0, int(r.planche_ms), 100)))
            ax.tick_params(length=2.5, width=0.6, color=AXE, labelsize=7.6, labelcolor=INK2, pad=2.5)
            if co == 0:
                ax.set_ylabel("kHz", fontsize=7.6, color=INK2, labelpad=2)
            else:
                ax.tick_params(left=False, labelleft=False)
            if li == lignes - 1 or i + 4 >= len(page):
                ax.set_xlabel("ms", fontsize=7.6, color=INK2, labelpad=1.5)
            else:
                ax.tick_params(bottom=False, labelbottom=False)
            ax.annotate(o["bague"], xy=(0, 1), xycoords="axes fraction", xytext=(0, 18.5), textcoords="offset points",
                        fontsize=10.6, fontweight="bold", color=INK, ha="left", va="baseline")
            ax.annotate(o["age_sexe"], xy=(1, 1), xycoords="axes fraction", xytext=(0, 18.5),
                        textcoords="offset points", fontsize=9.4, color=INK, ha="right", va="baseline")
            ax.annotate("    ".join(o["mesures"]), xy=(0, 1), xycoords="axes fraction", xytext=(0, 5.5),
                        textcoords="offset points", fontsize=8.6, color=INK2, ha="left", va="baseline")
        y = pied - 0.12
        virgule = lambda v: f"{v:g}".replace(".", ",")
        lignes_pied = [f"Un cri par oiseau, le plus fort. Chaque vignette : {r.planche_ms:.0f} ms de large, de "
                       f"{virgule(lo)} à {virgule(hi)} kHz."] + notes
        for n in lignes_pied:
            ligne(L, y, [(n, dict(fontsize=7.9, color=INK2))])
            y -= 0.17
        cax = fig.add_axes([L / W, (y - 0.045) / H, 1.15 / W, 0.085 / H])
        cax.imshow(np.linspace(0, 1, 256)[None, :], aspect="auto", cmap="inferno", extent=[0, 1, 0, 1])
        cax.set_axis_off()
        ligne(L + 1.25, y - 0.04, [(f"Intensité : de {r.dynamique_db:.0f} dB sous le pic du cri, en noir, "
                                    "jusqu'au pic, en clair.", dict(fontsize=7.9, color=INK2))])
        nom = f"{base}_planche.png" if len(pages) == 1 else f"{base}_planche_{np_}.png"
        fig.savefig(sortie / nom, dpi=DPI_PLANCHE, facecolor="white", metadata={"Software": None})
        plt.close(fig)
        fichiers.append(sortie / nom)
    return fichiers


def sonogramme_complet(x: np.ndarray, cris: list[dict], titre: str, chemin: Path) -> None:
    f, t, s = spectro_db(x, 256, 48, 512)
    m = f <= 12000
    dur = len(x) / SR
    fig, ax = plt.subplots(figsize=(min(30.0, max(6.0, 1.2 * dur)), 3.2), dpi=150)
    pk = s[m].max()
    ax.imshow(s[m], origin="lower", aspect="auto", cmap="inferno", vmin=pk - 60, vmax=pk,
              extent=[0, dur, 0, 12], interpolation="nearest")
    for c in cris:
        ax.axvspan(c["debut"], c["fin"], ymin=0.97, ymax=1.0, color="#7fd4ff")
    ax.set_xlabel("s")
    ax.set_ylabel("kHz")
    ax.set_title(titre, fontsize=10, loc="left")
    fig.tight_layout()
    fig.savefig(chemin)
    plt.close(fig)


# ---------------------------------------------------------------------------
# Programme
# ---------------------------------------------------------------------------
def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Croise un export BirdFile avec une saisie de baguage et analyse les cris.")
    ap.add_argument("--export", "--zip", dest="export", required=True, type=Path,
                    help="ZIP exporté par BirdFile, ou ce ZIP décompressé")
    ap.add_argument("--bio", required=True, type=Path, help="CSV de saisie de baguage (format CRBPO)")
    ap.add_argument("--species", required=True, help="code espèce, par exemple MOTFLA")
    ap.add_argument("--outdir", type=Path, default=Path("resultats"), help="dossier de sortie")
    ap.add_argument("--fuseau", default="UTC",
                    help="fuseau des heures de la saisie, par exemple Europe/Paris (défaut UTC)")
    ap.add_argument("--anonymize", action="store_true",
                    help="retire lieux, coordonnées, personnes et session des CSV, l'EXIF des photos copiées, "
                         "et ne copie pas les mémos vocaux")
    ap.add_argument("--titre", help="titre de la planche (défaut : Cris de <nom de l'espèce>)")
    ap.add_argument("--lieu", default="", help="texte de lieu pour la planche, par exemple 'en Mauritanie'")
    ap.add_argument("--bande", default="3.5-9.5", help="bande de recherche des cris en kHz (défaut 3.5-9.5)")
    ap.add_argument("--wav", action="store_true", help="écrire aussi chaque son en WAV 48 kHz")
    ap.add_argument("--sonogrammes", action="store_true", help="écrire aussi un sonogramme complet par son")
    ap.add_argument("--copier-medias", action="store_true", help="copier les médias de l'espèce dans la sortie")
    a = ap.parse_args(argv)

    try:
        b0, b1 = (float(v) for v in a.bande.replace(",", ".").split("-"))
    except ValueError:
        ap.error("--bande attend deux nombres, par exemple 3.5-9.5")
    r = Reglages(bande_khz=(b0, b1))
    code = nettoie_code(a.species)
    base = nom_fichier(code)
    a.outdir.mkdir(parents=True, exist_ok=True)
    anomalies: list[dict] = []

    def signale(bague, quoi, detail=""):
        anomalies.append(dict(bague=bague, anomalie=quoi, detail=detail))

    # 1. Saisie
    if not a.bio.is_file():
        raise SystemExit(f"Saisie introuvable : {a.bio}")
    bio = lire_csv(a.bio.read_bytes(), a.bio.name)
    c_bague, c_esp = colonne(bio, "BAGUE"), colonne(bio, "ESPECE")
    if not c_bague or not c_esp:
        raise SystemExit("La saisie doit avoir les colonnes BAGUE et ESPECE.")
    if a.anonymize:
        bio = bio.drop(columns=[c for c in bio.columns if c.upper() in COLONNES_SENSIBLES])
    sp = bio[bio[c_esp].map(nettoie_code) == code].copy()
    sp["_bague"] = sp[c_bague].map(nettoie_bague)

    # 2. Export
    exp = Export(a.export)
    idx = lire_csv(exp.lire("index.csv"), "index.csv")
    for c in ("bague", "code", "vue", "fichier"):
        if c not in idx.columns:
            raise SystemExit(f"index.csv : colonne {c} absente.")
    for c in ("nom", "latin", "prise", "duree_s"):
        if c not in idx.columns:
            idx[c] = np.nan
    idx["_bague"] = idx["bague"].map(nettoie_bague)
    idx["_code"] = idx["code"].map(nettoie_code)
    med = idx[(idx["_code"] == code) | idx["_bague"].isin(set(sp["_bague"]))].copy()
    refuse = med["fichier"].map(Export.chemin_sur).isna()
    for _, m in med[refuse].iterrows():
        signale(m["bague"], "chemin refusé dans index.csv", str(m["fichier"]))
    med = med[~refuse].copy()                              # signalé une fois, ni lu, ni compté

    if sp.empty and med.empty:
        dispo = sorted(set(bio[c_esp].dropna().map(nettoie_code)) | set(idx["_code"].dropna()))
        log.error("Aucune ligne pour %s. Codes présents : %s", code, ", ".join(dispo[:30]))
        return 2
    if sp.empty:
        log.warning("%s n'est pas dans la saisie : médias sans biométrie.", code)

    # 3. Association média et capture : même bague, capture la plus proche dans le temps
    c_date, c_heure = colonne(sp, "DATE"), colonne(sp, "HEURE")
    if c_date:
        quand = sp[c_date].fillna("") + " " + (sp[c_heure].fillna("0:00") if c_heure else "0:00")
        loc = pd.to_datetime(quand.str.strip(), format="%d/%m/%Y %H:%M", errors="coerce")
        repli = pd.to_datetime(quand.str.strip(), dayfirst=True, errors="coerce", format="mixed")
        loc = loc.fillna(repli)
        try:
            sp["_t"] = loc.dt.tz_localize(a.fuseau, ambiguous="NaT", nonexistent="NaT").dt.tz_convert("UTC")
        except Exception as e:  # fuseau inconnu
            raise SystemExit(f"Fuseau inconnu : {a.fuseau} ({e})")
    else:
        sp["_t"] = pd.NaT
    med["_prise"] = pd.to_datetime(med["prise"], utc=True, errors="coerce")
    lien, ecart = [], []
    for _, m in med.iterrows():
        cand = sp[sp["_bague"] == m["_bague"]]
        if cand.empty:
            lien.append(None)
            ecart.append(np.nan)
            signale(m["bague"], "média sans capture dans la saisie", m["fichier"])
            continue
        d = ((m["_prise"] - cand["_t"]).dt.total_seconds() / 60) if pd.notna(m["_prise"]) else pd.Series(np.nan, cand.index)
        k = d.abs().idxmin() if d.notna().any() else cand.index[0]
        lien.append(k)
        ecart.append(int(round(float(d[k]))) if pd.notna(d[k]) else None)
        cap = cand.loc[k]
        if nettoie_code(cap[c_esp]) != m["_code"]:
            signale(m["bague"], "code espèce différent", f"saisie {cap[c_esp]}, BirdFile {m['code']}")
        if pd.notna(d[k]) and (d[k] < -10 or d[k] > 60):
            signale(m["bague"], "média loin de l'heure de capture", f"{m['fichier']} : {d[k]:+.0f} min")
    med["_ligne"] = pd.Series([float(k) if k is not None else np.nan for k in lien], index=med.index)
    med["ecart_capture_min"] = pd.array(ecart, dtype="Int64")

    def ligne_de(m) -> Optional[int]:
        return int(m["_ligne"]) if pd.notna(m["_ligne"]) else None

    # 4. Biométrie : valeurs absentes ou loin du reste de l'espèce
    douteux: set[tuple[str, str]] = set()
    c_memo = colonne(sp, "MEMO")
    for nom_m in ("LP", "LT", "MA"):
        c = colonne(sp, nom_m)
        if not c:
            continue
        v = sp[c].map(nombre)
        for i in sp.index[v.isna()]:
            signale(sp.at[i, c_bague], f"{nom_m} absent",
                    f"note de terrain : {sp.at[i, c_memo]}" if c_memo and pd.notna(sp.at[i, c_memo]) else "")
        ok = v.dropna()
        if len(ok) >= 10:
            mad = 1.4826 * (ok - ok.median()).abs().median()
            if mad > 0:
                for i in ok.index[((ok - ok.median()) / mad).abs() > 3.5]:
                    douteux.add((i, nom_m))
                    memo = f", note de terrain : {sp.at[i, c_memo]}" if c_memo and pd.notna(sp.at[i, c_memo]) else ""
                    signale(sp.at[i, c_bague], f"{nom_m} loin du reste de l'espèce",
                            f"{sp.at[i, c]} (médiane {ok.median():g}){memo}".replace(".", ","))

    # 5. Sons
    sons, cris_lignes, meilleur, cris_par_ligne = {}, [], {}, {}
    son_med = med[med["vue"].str.strip().str.lower().isin(VUES_SON)]
    for _, m in son_med.sort_values(["_bague", "fichier"]).iterrows():
        try:
            x = decode_audio(exp.lire(m["fichier"]), m["fichier"])
        except Exception as e:
            signale(m["bague"], "son illisible", f"{m['fichier']} : {e}")
            continue
        cris = detecte_cris(x, r)
        li = ligne_de(m)
        cap = sp.loc[li] if li is not None else None
        n, gardes = 0, []
        for e in cris:
            mes = mesure_cri(x, e, r)
            if not (r.bande_khz[0] <= mes["f_pic_kHz"] <= r.bande_khz[1]):
                continue                                   # son tonal hors de la bande de l'espèce
            n += 1
            gardes.append(e)
            ligne = dict(bague=m["bague"], fichier=m["fichier"], cri=n, debut_s=round(e["debut"], 2),
                         duree_ms=round((e["fin"] - e["debut"]) * 1000), niveau_pic_dB=round(e["niveau"], 1), **mes)
            for nom_m in ("DATE", "AGE", "SEXE", "LP", "LT", "MA"):
                c = colonne(sp, nom_m)
                ligne[nom_m] = cap[c] if cap is not None and c else np.nan
            cris_lignes.append(ligne)
            b = m["_bague"]
            if not np.isnan(mes["indice_modulation_kHz"]) and (b not in meilleur or e["niveau"] > meilleur[b]["niveau"]):
                meilleur[b] = dict(e, fichier=m["fichier"], indice=mes["indice_modulation_kHz"], ligne=li,
                                   bague=m["bague"])
        if li is not None:
            cris_par_ligne[li] = cris_par_ligne.get(li, 0) + n
        if n == 0:
            signale(m["bague"], "aucun cri net détecté", m["fichier"])
        if m["fichier"] in {o["fichier"] for o in meilleur.values()}:
            sons[m["fichier"]] = x
        rel = Export.chemin_sur(m["fichier"]) or "son"
        if a.wav:
            dest = a.outdir / "wav" / (str(PurePosixPath(rel).with_suffix("")) + "_48k.wav")
            dest.parent.mkdir(parents=True, exist_ok=True)
            wavfile.write(dest, SR, np.clip(x * 32767, -32768, 32767).astype(np.int16))
        if a.sonogrammes:
            dest = a.outdir / "sonogrammes" / (str(PurePosixPath(rel).with_suffix("")).replace("/", "_") + ".png")
            dest.parent.mkdir(parents=True, exist_ok=True)
            age = f", {cap[colonne(sp, 'AGE')]}" if cap is not None and colonne(sp, "AGE") else ""
            sonogramme_complet(x, gardes, f"{m['bague']}{age}  ({len(x) / SR:.1f} s, {n} cri(s) mesuré(s))", dest)
        del x

    # 6. Tables
    def compte(vues: set) -> pd.Series:
        sel = med[med["vue"].str.strip().str.lower().isin(vues)] if vues else \
            med[~med["vue"].str.strip().str.lower().isin(VUES_SON | VUES_MEMO)]
        n = sel.groupby("_ligne").size()
        n.index = n.index.astype(int)
        return n

    ind = sp.drop(columns=["_bague", "_t"]).copy()
    for nom_c, vues in (("NB_PHOTOS", set()), ("NB_SONS", VUES_SON), ("NB_MEMOS", VUES_MEMO)):
        ind[nom_c] = compte(vues).reindex(ind.index).fillna(0).astype(int)
    ind["NB_CRIS_MESURES"] = pd.Series(cris_par_ligne, dtype=float).reindex(ind.index).fillna(0).astype(int)
    ind["A_MEDIA"] = np.where(ind[["NB_PHOTOS", "NB_SONS", "NB_MEMOS"]].sum(axis=1) > 0, "OUI", "NON")
    garder = [colonne(sp, n) for n in ("ACTION", "CENTRE", "BAGUE", "DATE", "HEURE", "ESPECE", "AGE", "SEXE",
                                         "LP", "LT", "MA", "ADK", "MU", "MEMO")]
    capt = sp[[c for c in garder if c]].copy()
    capt["_ligne"] = capt.index.astype(float)
    tab_med = med[["bague", "code", "vue", "fichier", "prise", "duree_s", "ecart_capture_min", "_ligne"]].merge(
        capt, on="_ligne", how="left").drop(columns="_ligne")
    tab_med.index = med.index
    if a.anonymize:
        tab_med = tab_med[~med["vue"].str.strip().str.lower().isin(VUES_MEMO)]

    ecrit = dict(sep=";", index=False, encoding="utf-8-sig", decimal=",", quoting=csv.QUOTE_MINIMAL,
                 lineterminator="\n")
    ind.to_csv(a.outdir / f"{base}_individus.csv", **ecrit)
    tab_med.to_csv(a.outdir / f"{base}_medias.csv", **ecrit)
    pd.DataFrame(cris_lignes).to_csv(a.outdir / f"{base}_cris.csv", **ecrit)
    pd.DataFrame(anomalies, columns=["bague", "anomalie", "detail"]).to_csv(a.outdir / f"{base}_anomalies.csv", **ecrit)

    # 7. Copie des médias
    if a.copier_medias:
        dest_root = a.outdir / "medias"
        lignes_idx = []
        for _, m in med.iterrows():
            vue = str(m["vue"]).strip().lower()
            if a.anonymize and vue in VUES_MEMO:
                continue
            rel = Export.chemin_sur(m["fichier"])
            if rel is None:
                continue                                   # déjà signalé : chemin refusé
            try:
                data = exp.lire(m["fichier"])
            except Exception as e:
                signale(m["bague"], "média absent de l'export", f"{m['fichier']} : {e}")
                continue
            if a.anonymize and rel.lower().endswith((".jpg", ".jpeg")):
                data = jpeg_sans_exif(data)
            (dest_root / rel).parent.mkdir(parents=True, exist_ok=True)
            (dest_root / rel).write_bytes(data)
            lignes_idx.append(m)
        if lignes_idx:
            pd.DataFrame(lignes_idx)[[c for c in idx.columns if not c.startswith("_")]].to_csv(
                dest_root / "index.csv", sep=";", index=False, encoding="utf-8-sig", lineterminator="\n")
        pd.DataFrame(anomalies, columns=["bague", "anomalie", "detail"]).to_csv(a.outdir / f"{base}_anomalies.csv", **ecrit)

    # 8. Planche
    planches = []
    if meilleur:
        c_age, c_sexe = colonne(sp, "AGE"), colonne(sp, "SEXE")
        oiseaux, caches = [], 0
        for b, o in meilleur.items():
            li = o["ligne"]
            age = sp.at[li, c_age] if li is not None and c_age and pd.notna(sp.at[li, c_age]) else ""
            sexe = sp.at[li, c_sexe] if li is not None and c_sexe and pd.notna(sp.at[li, c_sexe]) else ""
            mesures = []
            for nom_m in ("LP", "LT", "MA"):
                c = colonne(sp, nom_m)
                if li is None or not c or pd.isna(sp.at[li, c]):
                    continue
                if (li, nom_m) in douteux:
                    caches += 1
                    continue
                mesures.append(f"{nom_m} {sp.at[li, c]}")
            oiseaux.append(dict(o, age_sexe=", ".join(v for v in (age, sexe) if v), mesures=mesures))
        oiseaux.sort(key=lambda o: (o["indice"], o["bague"]))
        lignes_esp = idx[idx["_code"] == code]
        nom_fr = lignes_esp["nom"].dropna().iloc[0] if lignes_esp["nom"].notna().any() else code
        latin = lignes_esp["latin"].dropna().iloc[0] if lignes_esp["latin"].notna().any() else ""
        titre = a.titre or f"Cris de {nom_fr}"
        dates = sp.loc[[o["ligne"] for o in oiseaux if o["ligne"] is not None], c_date] if c_date else pd.Series(dtype=str)
        phrase = f"{len(oiseaux)} oiseaux" + (f" bagués {a.lieu}" if a.lieu else "")
        quand = periode(dates)
        phrase += (f", {quand}." if quand else ".")
        sous_titre = ([(latin, dict(fontsize=10.2, fontstyle="italic", color="#191919")), (".  ", dict(fontsize=10.2, color="#191919"))]
                      if latin else []) + [(phrase, dict(fontsize=10.2, color="#191919"))]
        sans_cri = son_med["_bague"].nunique() - len(meilleur)
        notes = ["Âge et sexe selon la saisie (1A : oiseau de l'année, +1A : adulte, ? : incertain). "
                 "LP : aile pliée (mm). LT : tarse (mm). MA : masse (g)."]
        extra = []
        if sans_cri > 0:
            extra.append(f"{sans_cri} enregistrement{'s' if sans_cri > 1 else ''} sans cri net non montré{'s' if sans_cri > 1 else ''}.")
        if caches:
            extra.append("Mesures douteuses non affichées.")
        extra.append("Enregistré avec BirdFile, kevin-guille.github.io/birdfile.")
        notes.append("  ".join(extra))
        planches = dessine_planches(oiseaux, sons, titre, sous_titre, notes, r, a.outdir, base)

    log.info("%s : %d captures, %d médias, %d sons, %d cris mesurés sur %d oiseaux, %d anomalies.",
             code, len(sp), len(med), len(son_med), len(cris_lignes), len(meilleur), len(anomalies))
    for p in planches:
        log.info("Planche : %s", p)
    log.info("Résultats dans %s", a.outdir.resolve())
    return 0


if __name__ == "__main__":
    sys.exit(main())
