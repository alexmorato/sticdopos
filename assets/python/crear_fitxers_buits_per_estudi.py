
import argparse
from pathlib import Path


EXTENSIONS = (".md", ".ask.json", ".tts", ".html")


def carregar_noms_fitxers(fitxer_noms: Path) -> list[str]:
    with fitxer_noms.open(encoding="utf-8-sig") as fitxer:
        return [linia.strip() for linia in fitxer if linia.strip()]


def crear_fitxers_buits(fitxer_noms: Path) -> tuple[int, int]:
    fitxer_noms = fitxer_noms.resolve()

    if not fitxer_noms.is_file():
        raise FileNotFoundError(f"No s'ha trobat el fitxer: {fitxer_noms}")

    carpeta_desti = fitxer_noms.parent
    creats = 0
    existents = 0

    for nom_base in carregar_noms_fitxers(fitxer_noms):
        if Path(nom_base).name != nom_base:
            raise ValueError(
                f'El nom "{nom_base}" no és vàlid. Cada línia ha de contenir '
                "només el nom base del fitxer."
            )

        for extensio in EXTENSIONS:
            fitxer_desti = carpeta_desti / f"{nom_base}{extensio}"
            try:
                fitxer_desti.touch(exist_ok=False)
                creats += 1
                print(f"Creat: {fitxer_desti}")
            except FileExistsError:
                existents += 1
                print(f"Ja existeix: {fitxer_desti}")

    return creats, existents


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Crea fitxers d'estudi buits a partir d'un fitxer de noms."
    )
    parser.add_argument(
        "fitxer",
        type=Path,
        help="Ruta del fitxer que conté un nom base per línia.",
    )
    args = parser.parse_args()

    try:
        creats, existents = crear_fitxers_buits(args.fitxer)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Error: {error}\n")

    print(
        f"Procés finalitzat. Fitxers creats: {creats}. "
        f"Fitxers existents sense modificar: {existents}."
    )


if __name__ == "__main__":
    main()
