"""Run against generated local media, with network restrictions relaxed only for the fixture."""
import ctypes
import functools
import hashlib
import http.server
import importlib.util
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

ROOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT_DIR / "bridge"))
import host

TOOLS = {key: shutil.which(key) for key in ("ffmpeg", "ffprobe", "node")}


class Validation(unittest.TestCase):
    def test_urls(self):
        for url in ("file:///etc/passwd", "--exec", "http://127.0.0.1/x", "https://user:pass@a/", "https://[::1]/", "http://10.0.0.2/", "javascript:alert(1)", "https://ex ample.com"):
            with self.assertRaises(ValueError):
                host.validate({"url": url, "format": "best"})

    def test_cuts(self):
        with patch.object(host, "public_host", return_value=True):
            for span in ([10, 2], [0, 0], [1, True], [-1, 7], [0, 86401], [0, float("nan")], [], "01:23"):
                with self.assertRaises(ValueError):
                    host.validate({"url": "https://example.org", "format": "best", "range": span})

    def test_filename(self):
        self.assertEqual(host.filename("../a\\b:\x00 c?"), "a b c")
        self.assertEqual(host.filename("NUL"), "AtlasRush")

    def test_arguments(self):
        req = {"url": "https://example.org/video", "format": "720", "range": [5, 15]}
        args = host.command(req, {"ffmpeg": "ffmpeg"})
        self.assertIn("*5-15", args)
        self.assertIn("--no-plugin-dirs", args)
        self.assertIn("--ignore-config", args)
        self.assertEqual(args[-2:], ["--", req["url"]])

    def test_destinations(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            fake_target = base / "Downloads" / "AtlasRush"
            existing_file = base / "not_a_dir.txt"
            existing_file.write_text("data", encoding="utf-8")

            with patch.object(host, "TARGET", fake_target):
                self.assertEqual(host.resolve_destination(None, create=True), fake_target)
                self.assertEqual(host.resolve_destination("", create=True), fake_target)
                sub = host.resolve_destination("Clips/2026", create=True)
                self.assertEqual(sub, base / "Downloads" / "Clips" / "2026")
                self.assertTrue(sub.is_dir())

                custom = base / "CustomOut"
                self.assertEqual(host.resolve_destination(str(custom), create=True), custom)
                self.assertTrue(custom.is_dir())

                for bad in (
                    "../Outside",
                    "a/../b",
                    "CON",
                    "a/NUL",
                    "COM1",
                    "LPT9",
                    "bad*name",
                    "bad|name",
                    "bad?name",
                    "trailing.",
                    "\\\\server\\share\\dir",
                    "//server/share",
                    "C:relative",
                    "a\x00b",
                    "a\u202eb",
                    str(existing_file),
                    123,
                ):
                    with self.assertRaises(ValueError, msg=f"Expected ValueError for {bad!r}"):
                        host.resolve_destination(bad, create=True)


class FolderIcon(unittest.TestCase):
    def test_ico_asset_embeds_every_windows_size(self):
        ico = ROOT_DIR / "bridge" / "atlasrush.ico"
        self.assertTrue(ico.is_file(), "bridge/atlasrush.ico should exist")
        raw = ico.read_bytes()
        sizes = (16, 20, 24, 32, 40, 48, 64, 96, 128, 256)
        reserved, icon_type, count = struct.unpack("<HHH", raw[:6])
        self.assertEqual((reserved, icon_type, count), (0, 1, len(sizes)))
        for idx, size in enumerate(sizes):
            entry = raw[6 + idx * 16:6 + (idx + 1) * 16]
            w, h, _, _, planes, bpp, length, offset = struct.unpack("<BBBBHHII", entry)
            stored = 0 if size >= 256 else size
            self.assertEqual((w, h, planes, bpp), (stored, stored, 1, 32))
            png_bytes = (ROOT_DIR / "bridge" / "icon" / "png" / f"{size}.png").read_bytes()
            self.assertEqual(raw[offset:offset + length], png_bytes)
            self.assertEqual(struct.unpack(">II", png_bytes[16:24]), (size, size))

    @unittest.skipUnless(os.name == "nt", "Windows folder icon test")
    def test_windows_folder_icon_and_untouched_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            atlas_dir = base / "Downloads" / "AtlasRush"
            atlas_dir.mkdir(parents=True)
            other_dir = base / "Downloads" / "OtherFolder"
            other_dir.mkdir(parents=True)

            # Put a sample downloaded file in AtlasRush and verify its bytes are never modified.
            sample = atlas_dir / "sample.bin"
            payload = b"\x00\x01AtlasRush-Untouched-Payload\xff" * 64
            sample.write_bytes(payload)
            digest_before = hashlib.sha256(sample.read_bytes()).hexdigest()

            with patch.object(host, "TARGET", atlas_dir):
                applied = host.apply_folder_icon(atlas_dir)
                self.assertTrue(applied)

                ini = atlas_dir / "desktop.ini"
                self.assertTrue(ini.is_file())
                ini_text = host._read_desktop_ini(ini)
                self.assertIn("[.ShellClassInfo]", ini_text)
                self.assertIn("atlasrush.ico,0", ini_text.lower())

                ini_attrs = ctypes.windll.kernel32.GetFileAttributesW(str(ini))
                dir_attrs = ctypes.windll.kernel32.GetFileAttributesW(str(atlas_dir))
                self.assertTrue(ini_attrs & host.FILE_ATTRIBUTE_HIDDEN)
                self.assertTrue(ini_attrs & host.FILE_ATTRIBUTE_SYSTEM)
                self.assertTrue(dir_attrs & host.FILE_ATTRIBUTE_READONLY)

                # File contents must remain byte-for-byte identical.
                self.assertEqual(hashlib.sha256(sample.read_bytes()).hexdigest(), digest_before)

                # Non-AtlasRush folder should not get an icon applied.
                self.assertFalse(host.apply_folder_icon(other_dir))
                self.assertFalse((other_dir / "desktop.ini").exists())

                # Existing unrelated desktop.ini inside an AtlasRush-named folder must not be overwritten.
                custom_atlas = base / "Custom" / "AtlasRush"
                custom_atlas.mkdir(parents=True)
                custom_ini = custom_atlas / "desktop.ini"
                custom_ini.write_text("[.ShellClassInfo]\r\nIconResource=custom.ico,0\r\n", encoding="utf-8")
                self.assertFalse(host.apply_folder_icon(custom_atlas))
                self.assertIn("custom.ico", custom_ini.read_text(encoding="utf-8"))


class LocalMedia(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@unittest.skipUnless(TOOLS["ffmpeg"] and TOOLS["ffprobe"], "Requires FFmpeg")
class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.base = Path(cls.temp.name)
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(LocalMedia, directory=cls.temp.name))
        cls.url = "http://127.0.0.1:%s/" % cls.server.server_port
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        subprocess.run([TOOLS["ffmpeg"], "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=6",
                        "-f", "lavfi", "-i", "anullsrc", "-shortest", "-c:a", "aac", "-c:v", "libx264", "-movflags", "+faststart",
                        str(cls.base / "source.mp4")], check=True)
        (cls.base / "index.html").write_text('<title>Sample</title><video src="/source.mp4" controls></video>')

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.temp.cleanup()

    def export(self, name, span, fmt="best", source="source.mp4", direct=True, destination=None):
        req = {"url": self.url + source, "format": fmt, "title": name, "range": span, "direct": direct}
        if destination is not None:
            req["destination"] = destination
        default_target = self.base / "Downloads" / "AtlasRush"
        with (patch.object(host, "public_host", side_effect=lambda name, port: name == "127.0.0.1" and port == self.server.server_port),
              patch.object(host, "TARGET", default_target), patch.object(host, "send") as send):
            host.run_transfer(req, TOOLS)
            self.assertEqual(send.call_args.kwargs["status"], "complete")
            file = Path(send.call_args.kwargs["path"])
            self.assertTrue(file.is_file())
            info = json.loads(subprocess.check_output([TOOLS["ffprobe"], "-v", "error", "-of", "json", "-show_entries",
                                                       "format=duration:stream=codec_type", str(file)]))
            length = float(info["format"]["duration"])
            print(f"{file.name}: {length:.3f} s")
            self.assertAlmostEqual(length, span[1] - span[0] if span else 6, delta=0.15)
            return file, info

    def test_clip_and_duplicates(self):
        file, _ = self.export("Test", [1.25, 3.75])
        file2, _ = self.export("Test", [1.25, 3.75])
        self.assertNotEqual(file, file2)
        self.assertEqual(file.parent.name, "AtlasRush")
        self.assertTrue(file.exists())
        if os.name == "nt":
            self.assertTrue((file.parent / "desktop.ini").is_file())

    def test_custom_destination_and_invalid_destination_error(self):
        custom_dir = self.base / "MyCustomFolder"
        file, _ = self.export("Custom", [1, 2.5], destination=str(custom_dir))
        self.assertEqual(file.parent.resolve(), custom_dir.resolve())

        req = {"url": self.url + "source.mp4", "format": "best", "title": "Bad", "range": [1, 2], "direct": True, "destination": "../Escape"}
        with (patch.object(host, "public_host", return_value=True),
              patch.object(host, "TARGET", self.base / "Downloads" / "AtlasRush")):
            with self.assertRaises(ValueError):
                host.run_transfer(req, TOOLS)

    def test_audio(self):
        _, info = self.export("Mute", [1, 3], "mp3")
        self.assertEqual([s["codec_type"] for s in info["streams"]], ["audio"])

    @unittest.skipUnless(importlib.util.find_spec("yt_dlp"), "Requires yt-dlp")
    def test_web_page(self):
        self.export("Web", None, source="index.html", direct=False)
        self.export("Web clip", [1, 4], source="index.html", direct=False)


if __name__ == "__main__":
    unittest.main(verbosity=2)
