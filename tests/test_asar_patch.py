import hashlib
import importlib.util
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LIB = ROOT / "lib" / "asar_patch.py"
BIN = ROOT / "bin" / "pdmaas-patch"

spec = importlib.util.spec_from_file_location("asar_patch", LIB)
patch_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch_mod)

MAIN = """/* eslint-disable */
const {app, BrowserWindow} = require('electron');
const path = require('path');
const url = require('url');
require('@electron/remote/main').initialize();

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1220,
    height: 600,
    backgroundColor: 'transparent',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      enableRemoteModule: true,
    }
  });

  require("@electron/remote/main").enable(win.webContents);

let urls = []
  win.loadURL(url.format({ pathname: path.join(__dirname, 'index.html') }));
}
"""


def build_asar(path, main_text=MAIN, version="2.3.5"):
    header = {"files": {}}
    chunks = []
    offsets = {}
    entries = [
        ("package.json", json.dumps({"name": "PDMaas-Pro", "version": version, "main": "./build/main.js"}).encode()),
        ("build/main.js", main_text.encode()),
        ("build/a.txt", b"shared-content"),
        ("build/b.txt", None),
        ("build/unique.txt", b"unique-content"),
    ]
    offset = 0
    for rel, data in entries:
        parts = rel.split("/")
        node = header
        for part in parts[:-1]:
            node = node["files"].setdefault(part, {"files": {}})
        if data is None:
            shared_off, shared_size, shared_hash, shared_blocks = offsets["build/a.txt"]
            node["files"][parts[-1]] = {"size": shared_size, "offset": str(shared_off)}
            continue
        size = len(data)
        block_size = 4 * 1024 * 1024
        integrity = {
            "algorithm": "SHA256",
            "hash": hashlib.sha256(data).hexdigest(),
            "blockSize": block_size,
            "blocks": [hashlib.sha256(data).hexdigest()],
        }
        node["files"][parts[-1]] = {"size": size, "offset": str(offset), "integrity": integrity}
        offsets[rel] = (offset, size, integrity["hash"], integrity["blocks"])
        chunks.append(data)
        offset += size

    header_json = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode()
    raw_len = 4 + len(header_json)
    pad = (-raw_len) % 4
    payload_size = raw_len + pad
    header_pickle = struct.pack("<II", payload_size, len(header_json)) + header_json + (b"\0" * pad)
    with open(path, "wb") as f:
        f.write(struct.pack("<II", 4, len(header_pickle)))
        f.write(header_pickle)
        for chunk in chunks:
            f.write(chunk)


def run(args):
    return subprocess.run(
        [sys.executable, str(LIB), *args],
        capture_output=True,
        text=True,
    )


def inspect(asar):
    result = run(["inspect", "--asar", str(asar)])
    if result.returncode != 0:
        raise AssertionError(result.stderr)
    return json.loads(result.stdout)


class AsarPatchTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="pdmaas-patch-test-"))
        self.asar = self.tmp / "app.asar"
        build_asar(self.asar)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_inspect_clean(self):
        info = inspect(self.asar)
        self.assertEqual(info["version"], "2.3.5")
        self.assertEqual(info["state"], "clean")
        self.assertEqual(info["mainPath"], "build/main.js")

    def test_corrupt_archive_fails_cleanly(self):
        broken = self.tmp / "broken.asar"
        broken.write_bytes(b"not-an-asar-archive")
        result = run(["inspect", "--asar", str(broken)])
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("错误", result.stderr)

    def test_check_reports_compatibility(self):
        result = run(["check", "--asar", str(self.asar)])
        self.assertEqual(result.returncode, 0, result.stderr)
        info = json.loads(result.stdout)
        self.assertEqual(info["version"], "2.3.5")
        self.assertEqual(info["state"], "clean")
        self.assertTrue(info["anchorsOk"])
        self.assertEqual(info["error"], "")

    def test_apply_and_restore_roundtrip(self):
        original_hash = hashlib.sha256(self.asar.read_bytes()).hexdigest()
        base = self.tmp / "base.js"
        patched = self.tmp / "patched.asar"
        restored = self.tmp / "restored.asar"

        result = run(["base-main", "--asar", str(self.asar), "--out", str(base)])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(base.read_bytes(), MAIN.encode())

        result = run(["apply", "--asar", str(self.asar), "--base-main", str(base), "--out", str(patched)])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(hashlib.sha256(self.asar.read_bytes()).hexdigest(), original_hash)
        self.assertEqual(inspect(patched)["state"], "patched")

        header, data_start = patch_mod.read_header(patched)
        main_text = patch_mod.read_entry(patched, header, data_start, "build/main.js").decode()
        self.assertIn("pdmaas-patch-inject", main_text)
        self.assertIn('".config", "pdmaas-patch", "assets"', main_text)
        self.assertIn("disable-gpu-rasterization", main_text)
        self.assertIn("pdmaas-patch-preload", main_text)

        a_ent = patch_mod.entry_at(header, "build/a.txt")
        b_ent = patch_mod.entry_at(header, "build/b.txt")
        self.assertEqual(a_ent["offset"], b_ent["offset"])
        self.assertEqual(patch_mod.read_entry(patched, header, data_start, "build/a.txt"),
                         patch_mod.read_entry(patched, header, data_start, "build/b.txt"))

        result = run(["restore", "--asar", str(patched), "--main", str(base), "--out", str(restored)])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(inspect(restored)["state"], "clean")
        header, data_start = patch_mod.read_header(restored)
        self.assertEqual(patch_mod.read_entry(restored, header, data_start, "build/main.js").decode(), MAIN)

    def test_legacy_markers_migrate_to_clean_base(self):
        legacy = MAIN
        legacy = legacy.replace(
            patch_mod.BACKGROUND_ORIGINAL,
            "backgroundColor: '#282828', // [dark-boot-patch]",
        )
        legacy = legacy.replace(
            patch_mod.ANCHOR_INIT,
            patch_mod.ANCHOR_INIT + '\napp.commandLine.appendSwitch("disable-gpu-rasterization"); // [gpu-raster-patch]',
        )
        legacy = legacy.replace(
            patch_mod.ANCHOR_REMOTE,
            patch_mod.ANCHOR_REMOTE + '\n      preload: require("path").join(require("os").homedir(), ".config", "PDMaas-Pro", "preload.js"), // [dark-boot-patch]',
        )
        legacy = legacy.replace(patch_mod.ANCHOR_ENABLE, patch_mod.ANCHOR_ENABLE + patch_mod.LEGACY_INJECT_BLOCK)
        legacy_asar = self.tmp / "legacy.asar"
        build_asar(legacy_asar, legacy)
        self.assertEqual(inspect(legacy_asar)["state"], "legacy")

        base = self.tmp / "legacy-base.js"
        result = run(["base-main", "--asar", str(legacy_asar), "--out", str(base)])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(base.read_text(), MAIN)

        patched = self.tmp / "legacy-patched.asar"
        result = run(["apply", "--asar", str(legacy_asar), "--base-main", str(base), "--out", str(patched)])
        self.assertEqual(result.returncode, 0, result.stderr)
        header, data_start = patch_mod.read_header(patched)
        main_text = patch_mod.read_entry(patched, header, data_start, "build/main.js").decode()
        self.assertIn("pdmaas-patch-inject", main_text)
        self.assertNotIn("gruvbox-theme-patch", main_text)
        self.assertNotIn("gpu-raster-patch", main_text)
        self.assertNotIn("dark-boot-patch", main_text)

    def test_missing_anchor_fails_without_output(self):
        broken = self.tmp / "broken.asar"
        build_asar(broken, MAIN.replace(patch_mod.ANCHOR_ENABLE, "// removed anchor"))
        base = self.tmp / "base.js"
        result = run(["base-main", "--asar", str(broken), "--out", str(base)])
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(base.exists())
        self.assertEqual(inspect(broken)["state"], "clean")
        check_result = run(["check", "--asar", str(broken)])
        self.assertEqual(check_result.returncode, 0, check_result.stderr)
        self.assertFalse(json.loads(check_result.stdout)["anchorsOk"])

    def test_cli_state_is_isolated_per_app_dir(self):
        config = self.tmp / "config"
        (config / "lib").mkdir(parents=True)
        (config / "assets").mkdir(parents=True)
        shutil.copy2(LIB, config / "lib" / "asar_patch.py")
        shutil.copy2(ROOT / "versions.json", config / "versions.json")
        for name in ("theme.css", "theme.js", "preload.js", "layout-engine.js", "layout-button.js", "layout-elk.js", "elk.bundled.js", "LICENSE-elkjs.txt", "sql-button.js", "sql-generator.js"):
            (config / "assets" / name).write_text("", encoding="utf-8")

        app1 = self.tmp / "app1"
        app2 = self.tmp / "app2"
        for app in (app1, app2):
            (app / "resources").mkdir(parents=True)
            build_asar(app / "resources" / "app.asar")

        env = dict(os.environ, PDMAAS_PATCH_HOME=str(config))
        for app in (app1, app2):
            result = subprocess.run(
                ["bash", str(BIN), "apply", "--app-dir", str(app)],
                capture_output=True, text=True, env=env,
            )
            self.assertEqual(result.returncode, 0, result.stderr)

        instances = config / "instances"
        self.assertEqual(len([p for p in instances.iterdir() if p.is_dir()]), 2)
        self.assertEqual(inspect(app1 / "resources" / "app.asar")["state"], "patched")
        self.assertEqual(inspect(app2 / "resources" / "app.asar")["state"], "patched")

        result = subprocess.run(
            ["bash", str(BIN), "restore", "--app-dir", str(app1)],
            capture_output=True, text=True, env=env,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(inspect(app1 / "resources" / "app.asar")["state"], "clean")
        self.assertEqual(inspect(app2 / "resources" / "app.asar")["state"], "patched")

    def test_restore_pauses_launch_auto_apply_and_uninstall_cleans_launcher(self):
        config = self.tmp / "config"
        (config / "lib").mkdir(parents=True)
        (config / "assets").mkdir(parents=True)
        shutil.copy2(LIB, config / "lib" / "asar_patch.py")
        shutil.copy2(ROOT / "versions.json", config / "versions.json")
        for name in ("theme.css", "theme.js", "preload.js", "layout-engine.js", "layout-button.js", "layout-elk.js", "elk.bundled.js", "LICENSE-elkjs.txt", "sql-button.js", "sql-generator.js"):
            (config / "assets" / name).write_text("", encoding="utf-8")

        home = self.tmp / "home"
        (home / ".local" / "bin").mkdir(parents=True)
        installed_bin = home / ".local" / "bin" / "pdmaas-patch"
        installed_bin.write_text("#!/usr/bin/env bash\n", encoding="utf-8")
        installed_bin.chmod(0o755)

        app = self.tmp / "app"
        (app / "resources").mkdir(parents=True)
        asar = app / "resources" / "app.asar"
        build_asar(asar)
        app_bin = app / "pdmaas-pro"
        app_bin.write_text("#!/usr/bin/env bash\necho LAUNCHED\n", encoding="utf-8")
        app_bin.chmod(0o755)

        env = dict(
            os.environ,
            HOME=str(home),
            XDG_DATA_HOME=str(home / ".local" / "share"),
            PDMAAS_PATCH_HOME=str(config),
            PDMAAS_PATCH_BIN=str(installed_bin),
        )

        def run_cli(*args):
            return subprocess.run(
                ["bash", str(BIN), *args, "--app-dir", str(app)],
                capture_output=True, text=True, env=env,
            )

        result = run_cli("install-launcher", "--desktop")
        self.assertEqual(result.returncode, 0, result.stderr)
        result = run_cli("apply")
        self.assertEqual(result.returncode, 0, result.stderr)
        result = run_cli("restore")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue((config / "auto-apply-disabled").exists())
        self.assertEqual(inspect(asar)["state"], "clean")

        result = run_cli("launch")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("已暂停", result.stdout)
        self.assertIn("LAUNCHED", result.stdout)
        self.assertEqual(inspect(asar)["state"], "clean")

        result = run_cli("apply")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse((config / "auto-apply-disabled").exists())

        result = run_cli("uninstall")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse((config).exists())
        self.assertFalse(installed_bin.exists())
        self.assertFalse((home / ".local" / "share" / "applications" / "pdmaas-patch.desktop").exists())
        self.assertFalse((home / "Desktop" / "PDMaas.desktop").exists())
        self.assertEqual(inspect(asar)["state"], "clean")

    def test_launcher_install_replaces_and_restores(self):
        home = self.tmp / "home"
        apps = home / ".local" / "share" / "applications"
        desktop = home / "Desktop"
        apps.mkdir(parents=True)
        desktop.mkdir(parents=True)
        old_entry = apps / "pdmaas-old.desktop"
        old_content = "[Desktop Entry]\nType=Application\nName=PDMaas\nExec=/opt/PDMaas-Pro/pdmaas-pro %U\nIcon=pdmaas-pro\n"
        old_entry.write_text(old_content, encoding="utf-8")
        env = dict(os.environ, HOME=str(home), XDG_DATA_HOME=str(home / ".local" / "share"), PDMAAS_PATCH_BIN=str(BIN))
        result = subprocess.run(
            ["bash", str(BIN), "install-launcher", "--desktop", "--replace-existing", "--app-dir", "/opt/PDMaas-Pro"],
            capture_output=True, text=True, env=env,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        launcher = apps / "pdmaas-patch.desktop"
        self.assertTrue(launcher.exists())
        launcher_text = launcher.read_text(encoding="utf-8")
        self.assertIn("X-PDMAAS-PATCH=1", launcher_text)
        self.assertIn("launch --app-dir", launcher_text)
        self.assertTrue((desktop / "PDMaas.desktop").exists())
        replaced = old_entry.read_text(encoding="utf-8")
        self.assertIn("launch --app-dir", replaced)
        self.assertTrue((apps / "pdmaas-old.desktop.pdmaas-patch.bak").exists())

        result = subprocess.run(
            ["bash", str(BIN), "uninstall-launcher"],
            capture_output=True, text=True, env=env,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(launcher.exists())
        self.assertFalse((desktop / "PDMaas.desktop").exists())
        self.assertEqual(old_entry.read_text(encoding="utf-8"), old_content)

    def test_cli_detects_pdmaas_upgrade(self):
        config = self.tmp / "config"
        (config / "lib").mkdir(parents=True)
        (config / "assets").mkdir(parents=True)
        shutil.copy2(LIB, config / "lib" / "asar_patch.py")
        shutil.copy2(ROOT / "versions.json", config / "versions.json")
        for name in ("theme.css", "theme.js", "preload.js", "layout-engine.js", "layout-button.js", "layout-elk.js", "elk.bundled.js", "LICENSE-elkjs.txt", "sql-button.js", "sql-generator.js"):
            (config / "assets" / name).write_text("", encoding="utf-8")
        app = self.tmp / "app"
        (app / "resources").mkdir(parents=True)
        asar = app / "resources" / "app.asar"
        build_asar(asar)
        env = dict(os.environ, PDMAAS_PATCH_HOME=str(config))
        result = subprocess.run(["bash", str(BIN), "apply", "--app-dir", str(app)], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        # Simulate PDMaas update replacing app.asar with an unpatched archive.
        build_asar(asar)
        result = subprocess.run(["bash", str(BIN), "status", "--app-dir", str(app)], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("可能已升级", result.stdout)
        result = subprocess.run(["bash", str(BIN), "check", "--app-dir", str(app)], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("历史安装记录", result.stdout)


if __name__ == "__main__":
    unittest.main()
