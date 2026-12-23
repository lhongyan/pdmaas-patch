import hashlib
import os
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path

from test_asar_patch import build_asar, inspect

ROOT = Path(__file__).resolve().parents[1]
INSTALLER = ROOT / "install.sh"


def make_source(dest):
    (dest / "lib").mkdir(parents=True, exist_ok=True)
    (dest / "bin").mkdir(parents=True, exist_ok=True)
    shutil.copytree(ROOT / "assets", dest / "assets", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copy2(ROOT / "lib" / "asar_patch.py", dest / "lib" / "asar_patch.py")
    shutil.copy2(ROOT / "versions.json", dest / "versions.json")
    shutil.copy2(ROOT / "bin" / "pdmaas-patch", dest / "bin" / "pdmaas-patch")
    (dest / "bin" / "pdmaas-patch").chmod(0o755)


class InstallerCliTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="pdmaas-install-test-"))
        self.home = self.tmp / "home"
        self.app = self.tmp / "app"
        (self.home / ".local" / "bin").mkdir(parents=True)
        (self.app / "resources").mkdir(parents=True)
        self.asar = self.app / "resources" / "app.asar"
        build_asar(self.asar)
        self.env = dict(self.env_base())
        self.env["HOME"] = str(self.home)
        self.env["XDG_CONFIG_HOME"] = str(self.home / ".config")
        self.env["XDG_DATA_HOME"] = str(self.home / ".local" / "share")
        self.env.pop("PDMAAS_PATCH_HOME", None)

    def env_base(self):
        return dict(os.environ)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_installer(self, *args):
        return subprocess.run(
            ["bash", str(INSTALLER), "--app-dir", str(self.app), *args],
            capture_output=True, text=True, env=self.env, cwd=str(ROOT),
        )

    def run_installed(self, *args):
        binary = self.home / ".local" / "bin" / "pdmaas-patch"
        return subprocess.run(
            [str(binary), *args, "--app-dir", str(self.app)],
            capture_output=True, text=True, env=self.env,
        )

    def make_archive(self):
        source = self.tmp / "source"
        make_source(source)
        archive = self.tmp / "pdmaas-patch-test.tar.gz"
        with tarfile.open(archive, "w:gz") as tf:
            for item in sorted(source.rglob("*")):
                rel = item.relative_to(source).as_posix()
                tf.add(str(item), arcname="pdmaas-patch-fixture/" + rel, recursive=False)
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        return archive, digest

    def test_source_install_and_uninstall(self):
        result = self.run_installer("--source", str(ROOT))
        self.assertEqual(result.returncode, 0, result.stderr + "\n" + result.stdout)
        config = self.home / ".config" / "pdmaas-patch"
        self.assertTrue((config / "assets" / "sql-generator.js").exists())
        for extra in ("layout-elk.js", "elk.bundled.js", "LICENSE-elkjs.txt"):
            self.assertTrue((config / "assets" / extra).exists(), extra)
        self.assertTrue((self.home / ".local" / "bin" / "pdmaas-patch").exists())
        self.assertEqual(inspect(self.asar)["state"], "patched")
        instances = list((config / "instances").glob("*/state.json"))
        self.assertEqual(len(instances), 1)

        # Install launcher then uninstall: launcher and config must both be removed.
        result = self.run_installed("install-launcher", "--desktop")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue((self.home / ".local" / "share" / "applications" / "pdmaas-patch.desktop").exists())
        result = self.run_installed("uninstall")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(config.exists())
        self.assertFalse((self.home / ".local" / "bin" / "pdmaas-patch").exists())
        self.assertFalse((self.home / ".local" / "share" / "applications" / "pdmaas-patch.desktop").exists())
        self.assertEqual(inspect(self.asar)["state"], "clean")

    def test_archive_checksum_mismatch_refuses_write(self):
        archive, digest = self.make_archive()
        bad = "0" * 64
        result = self.run_installer("--archive", str(archive), "--checksum", bad)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("SHA256", result.stderr)
        self.assertEqual(inspect(self.asar)["state"], "clean")
        self.assertFalse((self.home / ".config" / "pdmaas-patch" / "assets" / "theme.css").exists())

        result = self.run_installer("--archive", str(archive), "--checksum", digest)
        self.assertEqual(result.returncode, 0, result.stderr + "\n" + result.stdout)
        self.assertEqual(inspect(self.asar)["state"], "patched")

        result = self.run_installer("--uninstall")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(inspect(self.asar)["state"], "clean")


if __name__ == "__main__":
    unittest.main()
