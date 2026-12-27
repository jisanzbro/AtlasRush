"""Run against generated local media, with network restrictions relaxed only for the fixture."""
import functools
import http.server
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import host

TOOLS = {key:shutil.which(key) for key in ("ffmpeg","ffprobe","node")}


class Validation(unittest.TestCase):
    def test_urls(self):
        for url in ("file:///etc/passwd", "--exec", "http://127.0.0.1/x", "https://user:pass@a/", "https://[::1]/", "http://10.0.0.2/", "javascript:alert(1)", "https://ex ample.com"):
            with self.assertRaises(ValueError):
                host.validate({"url":url, "format":"best"})

    def test_cuts(self):
        with patch.object(host,"public_host",return_value=True):
            for span in ([10,2],[0,0],[1,True],[-1,7],[0,86401],[0,float('nan')],[], "01:23"):
                with self.assertRaises(ValueError):
                    host.validate({"url":"https://example.org", "format":"best", "range":span})

    def test_filename(self):
        self.assertEqual(host.filename("../a\\b:\x00 c?"),"a b c")
        self.assertEqual(host.filename("NUL"),"AtlasRush")

    def test_arguments(self):
        req = {"url":"https://example.org/video", "format":"720", "range":[5,15]}
        args = host.command(req,{"ffmpeg":"ffmpeg"})
        self.assertIn("*5-15",args)
        self.assertIn("--no-plugin-dirs", args)
        self.assertIn("--ignore-config", args)
        self.assertEqual(args[-2:],["--",req["url"]])


class LocalMedia(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


@unittest.skipUnless(TOOLS["ffmpeg"] and TOOLS["ffprobe"],"Requires FFmpeg")
class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.base = Path(cls.temp.name)
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(LocalMedia,directory=cls.temp.name))
        cls.url = "http://127.0.0.1:%s/" % cls.server.server_port
        threading.Thread(target=cls.server.serve_forever,daemon=True).start()
        subprocess.run([TOOLS["ffmpeg"],"-loglevel","error","-f","lavfi","-i","testsrc2=size=320x180:rate=30:duration=6",
                        "-f","lavfi","-i","anullsrc","-shortest","-c:a","aac","-c:v","libx264","-movflags","+faststart",
                        str(cls.base/"source.mp4")], check=True)
        (cls.base/"index.html").write_text('<title>Sample</title><video src="/source.mp4" controls></video>')

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.temp.cleanup()

    def export(self, name, span, fmt="best", source="source.mp4", direct=True):
        req = {"url":self.url+source, "format":fmt, "title":name, "range":span, "direct":direct}
        with (patch.object(host,"public_host",side_effect=lambda name,port: name == "127.0.0.1" and port == self.server.server_port),
              patch.object(host,"TARGET",self.base/"output"), patch.object(host,"send") as send):
            host.run_transfer(req, TOOLS)
            self.assertEqual(send.call_args.kwargs["status"], "complete")
            filename = Path(send.call_args.kwargs["detail"]).name
            file = host.TARGET / filename
            info = json.loads(subprocess.check_output([TOOLS["ffprobe"],"-v","error","-of","json","-show_entries",
                                                           "format=duration:stream=codec_type",str(file)]))
            length = float(info["format"]["duration"])
            print(f"{filename}: {length:.3f} s")
            self.assertAlmostEqual(length, span[1]-span[0] if span else 6, delta=0.15)
            return file, info

    def test_clip_and_duplicates(self):
        file,_ = self.export("Test",[1.25,3.75])
        file2,_ = self.export("Test",[1.25,3.75])
        self.assertNotEqual(file,file2)
        self.assertTrue(file.exists())

    def test_audio(self):
        _, info = self.export("Mute",[1,3],"mp3")
        self.assertEqual([s["codec_type"] for s in info["streams"]],["audio"])

    @unittest.skipUnless(importlib.util.find_spec("yt_dlp"), "Requires yt-dlp")
    def test_web_page(self):
        self.export("Web",None,source="index.html",direct=False)
        self.export("Web clip",[1,4],source="index.html",direct=False)


if __name__ == "__main__":
    unittest.main(verbosity=2)
