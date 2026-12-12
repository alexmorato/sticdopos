#!/usr/bin/env python3
"""Redueix els JPG d'una carpeta sense modificar els originals.

Cal tenir instal·lat Pillow: python3 -m pip install Pillow

Exemples:
    python3 reduir_jpg.py "/ruta/amb espais/imatges"
    python3 reduir_jpg.py "/ruta/amb espais/imatges" --max-mb 0.4
    python3 reduir_jpg.py "/ruta/amb espais/imatges" --max-mb 10

El límit és per imatge, en MB decimals (1 MB = 1.000.000 bytes), i per
defecte és de 400 MB. Només es processen els .jpg de la carpeta indicada,
no els de les subcarpetes. Els resultats es desen a la subcarpeta
«jpg_reduits»; els fitxers que ja compleixen el límit s'hi copien sense
modificar-los. No se sobreescriu cap resultat existent.
"""

import argparse
import math
import os
from pathlib import Path
import shutil
import sys
import tempfile

from PIL import Image, ImageOps, UnidentifiedImageError


def mida_maxima(valor):
    try:
        mb = float(valor)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("El límit ha de ser un nombre de MB.") from exc
    if not math.isfinite(mb) or not 0.000001 <= mb <= sys.maxsize / 1_000_000:
        raise argparse.ArgumentTypeError("El límit ha de ser d'almenys 1 byte i no pot superar la mida màxima del sistema.")
    return int(mb * 1_000_000)


def processa_imatge(origen, desti, limit):
    with tempfile.NamedTemporaryFile(dir=desti.parent, suffix=".jpg", delete=False) as fitxer:
        temporal = Path(fitxer.name)

    try:
        if origen.stat().st_size <= limit:
            shutil.copyfile(origen, temporal)
            accio = "copiada sense canvis"
        else:
            with Image.open(origen) as original:
                imatge = ImageOps.exif_transpose(original)
                if imatge.mode not in ("RGB", "L", "CMYK"):
                    imatge = imatge.convert("RGB")
                opcions = {"quality": 85, "optimize": True}
                exif = imatge.getexif()
                if exif:
                    opcions["exif"] = exif.tobytes()
                if original.info.get("icc_profile"):
                    opcions["icc_profile"] = original.info["icc_profile"]

                amplada, altura = imatge.size
                while True:
                    nova_mida = (max(1, int(amplada * 0.8)), max(1, int(altura * 0.8)))
                    if nova_mida == (amplada, altura):
                        raise ValueError("No es pot assolir el límit amb aquesta imatge.")
                    amplada, altura = nova_mida
                    reduida = imatge.resize(nova_mida, Image.Resampling.LANCZOS)
                    reduida.save(temporal, "JPEG", **opcions)
                    if temporal.stat().st_size <= limit:
                        break
                accio = f"reduïda a {amplada}x{altura}"

        mida = temporal.stat().st_size
        os.link(temporal, desti)
        return accio, mida
    finally:
        temporal.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("carpeta", type=Path, help="Carpeta que conté els fitxers .jpg")
    parser.add_argument("--max-mb", type=mida_maxima, default=mida_maxima("400"),
                        help="Mida màxima per imatge en MB decimals (per defecte: 400)")
    args = parser.parse_args()

    if not args.carpeta.is_dir():
        parser.error(f"La carpeta no existeix o no és un directori: {args.carpeta}")

    imatges = sorted(p for p in args.carpeta.iterdir() if p.is_file() and p.suffix.lower() == ".jpg")
    if not imatges:
        print("No s'han trobat fitxers .jpg.")
        return 0

    sortida = args.carpeta / "jpg_reduits"
    try:
        sortida.mkdir(exist_ok=True)
    except OSError as exc:
        print(f"Error creant la carpeta de sortida: {exc}", file=sys.stderr)
        return 1

    errors = 0
    for origen in imatges:
        try:
            accio, mida = processa_imatge(origen, sortida / origen.name, args.max_mb)
            print(f"{origen.name}: {accio} ({mida} bytes)")
        except (OSError, ValueError, UnidentifiedImageError) as exc:
            print(f"Error amb {origen.name}: {exc}", file=sys.stderr)
            errors += 1
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
