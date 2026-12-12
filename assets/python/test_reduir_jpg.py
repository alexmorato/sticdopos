import random
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from PIL import Image


SCRIPT = Path(__file__).with_name("reduir_jpg.py")


class ReduirJpgTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.carpeta = Path(self.temp.name)
        self.origen = self.carpeta / "imatge.JPG"
        pixels = random.Random(42).randbytes(200 * 200 * 3)
        Image.frombytes("RGB", (200, 200), pixels).save(self.origen, quality=95)
        self.original = self.origen.read_bytes()
        self.desti = self.carpeta / "jpg_reduits" / self.origen.name

    def executa(self, *args):
        return subprocess.run(
            [sys.executable, str(SCRIPT), str(self.carpeta), *args],
            capture_output=True, text=True,
        )

    def test_copia_fitxer_que_ja_compleix_limit(self):
        resultat = self.executa()
        self.assertEqual(resultat.returncode, 0, resultat.stderr)
        self.assertEqual(self.desti.read_bytes(), self.original)
        self.assertEqual(self.origen.read_bytes(), self.original)

    def test_redueix_sota_el_limit_sense_modificar_original(self):
        resultat = self.executa("--max-mb", "0.01")
        self.assertEqual(resultat.returncode, 0, resultat.stderr)
        self.assertLessEqual(self.desti.stat().st_size, 10_000)
        with Image.open(self.desti) as imatge:
            self.assertLess(imatge.width, 200)
            self.assertLess(imatge.height, 200)
        self.assertEqual(self.origen.read_bytes(), self.original)

    def test_limit_impossible_no_deixa_cap_resultat(self):
        resultat = self.executa("--max-mb", "0.000001")
        self.assertNotEqual(resultat.returncode, 0)
        self.assertIn("No es pot assolir", resultat.stderr)
        self.assertEqual(list(self.desti.parent.iterdir()), [])
        self.assertEqual(self.origen.read_bytes(), self.original)

    def test_no_sobreescriu_resultats(self):
        self.desti.parent.mkdir()
        self.desti.write_bytes(b"resultat existent")
        resultat = self.executa("--max-mb", "0.01")
        self.assertNotEqual(resultat.returncode, 0)
        self.assertEqual(self.desti.read_bytes(), b"resultat existent")
        self.assertEqual(list(self.desti.parent.iterdir()), [self.desti])

    def test_rebutja_limit_invalid(self):
        for limit in ("0", "nan", "1e308"):
            with self.subTest(limit=limit):
                self.assertNotEqual(self.executa("--max-mb", limit).returncode, 0)
                self.assertFalse(self.desti.parent.exists())


if __name__ == "__main__":
    unittest.main()
