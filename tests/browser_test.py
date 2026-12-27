"""Integration test on a throwaway Chrome for Testing profile, never a personal browser profile."""
import functools
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright, expect

BASE = Path(__file__).resolve().parents[1]


class Fixture(http.server.SimpleHTTPRequestHandler):
    """Chrome needs byte range responses to seek in an MP4."""
    def do_GET(self):
        if self.path != '/sample.mp4':
            return super().do_GET()
        data = (Path(self.directory)/"sample.mp4").read_bytes()
        offset = int(self.headers.get("Range", "bytes=0-").split("=")[1].split("-")[0])
        self.send_response(206 if "Range" in self.headers else 200)
        self.send_header("Content-Type","video/mp4")
        self.send_header("Accept-Ranges","bytes")
        self.send_header("Content-Length", str(len(data)-offset))
        if "Range" in self.headers:
            self.send_header("Content-Range", f"bytes {offset}-{len(data)-1}/{len(data)}")
        self.end_headers()
        self.wfile.write(data[offset:])


def run():
    with tempfile.TemporaryDirectory() as directory, sync_playwright() as pw:
        path = Path(directory)
        extension = path / "atlas"
        shutil.copytree(BASE/"extension",extension)
        # Expose the root to test selectors and grant only the local test origin.
        # The real toolbar supplies activeTab. Headless Chrome has no toolbar.
        overlay = extension/"overlay.js"
        overlay.write_text(overlay.read_text("utf-8").replace("mode:'closed'","mode:'open'"),"utf-8")
        manifest = json.loads((extension/"manifest.json").read_text())
        manifest["host_permissions"] = ["http://127.0.0.1/*"]
        (extension/"manifest.json").write_text(json.dumps(manifest))
        site = path / "site"
        site.mkdir()
        if os.getenv("ATLAS_FIXTURE"):
            shutil.copyfile(os.environ["ATLAS_FIXTURE"],site/"sample.mp4")
        else:
            subprocess.run(["ffmpeg","-loglevel","error","-f","lavfi","-i","testsrc2=size=640x360:rate=24:duration=10",
                            "-c:v","libx264","-movflags","+faststart",str(site/"sample.mp4")], check=True)
        (site/"index.html").write_text("""<!doctype html><title>Ridge Lines | A study in light</title>
        <style>body{background:#111a22;color:white;font:16px Arial;margin:3% 6%}video{width:75%}a{color:teal}
        header{font-size:24px;letter-spacing:5px;margin-bottom:4%}aside{float:right;width:22%}
        aside div{background:#27524e;border-radius:10px;height:120px;margin-bottom:20px}</style>
        <header>FIELDWORK &nbsp; / &nbsp; FILMS</header><aside><div></div><div></div><div></div></aside>
        <video src="sample.mp4" controls muted preload="auto"></video>
        <h1>Ridge Lines</h1><a href="sample.mp4">Source file</a><a href="notes.pdf">Production notes</a>""")
        server = http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Fixture,directory=str(site)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = "http://127.0.0.1:%d/" % server.server_port
        ctx = pw.chromium.launch_persistent_context(str(path/"profile"), channel="chromium", headless=True,
            viewport={"width":1280,"height":900}, accept_downloads=True, downloads_path=path/"downloads",
            args=[f"--disable-extensions-except={extension}",f"--load-extension={extension}"])
        try:
            ctx.set_default_timeout(7000)
            page = ctx.pages[0]
            page.on("pageerror",lambda e:print("Page error:",e))
            page.goto(origin)
            page.wait_for_function("document.querySelector('video').readyState>=2")
            worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
            print("Worker",worker.url)
            assert "fedkfmoajfceephlgocjjpmkjjeamoaj" in worker.url
            def launch():
                worker.evaluate("async () => open((await chrome.tabs.query({active:true, currentWindow:true}))[0])")
                expect(page.locator("dialog")).to_be_visible()
            launch()
            def button(id):
                page.locator("#"+id).click()
            def shot(name):
                if os.getenv("ATLAS_SHOTS"):
                    page.screenshot(path=Path(os.environ["ATLAS_SHOTS"])/name)
            expect(page.locator("#title")).to_have_text("Ridge Lines | A study in light")
            button("clip")
            for key, value in (("start","1.25"),("duration","2.5")):
                field = page.locator("#"+key)
                field.fill(value)
                field.press("Tab")
            expect(page.locator("#end")).to_have_value("00:03.75")
            expect(page.locator("#clip")).to_have_attribute("aria-pressed","true")
            expect(page.locator("#strip")).to_be_visible()
            expect(page.locator("#download")).to_be_enabled()
            page.locator("#start").blur()
            page.locator("[data-seconds]").first.blur()
            page.wait_for_function("Math.abs(document.querySelector('video').currentTime-1.25)<.05")
            expect(page.locator("#in")).to_have_value("1.25")
            expect(page.locator("#out")).to_have_value("3.75")
            page.evaluate("() => Promise.all(document.getAnimations().map(a=>a.finished))")
            shot("clip.png")
            page.set_viewport_size({"width":690,"height":890})
            shot("tablet.png")
            page.set_viewport_size({"width":1280,"height":900})
            button("play")
            page.wait_for_function("document.querySelector('video').currentTime > 1.4")
            button("play")
            page.locator('[data-seconds="3"]').click()
            expect(page.locator("#end")).to_have_value("00:04.25")
            page.locator("#in").press("ArrowRight")
            expect(page.locator("#start")).to_have_value("00:01.26")
            page.locator("#duration").fill("no")
            page.locator("#duration").press("Tab")
            expect(page.locator("#notice")).to_be_visible()
            button("download")
            expect(page.locator("#editor")).to_be_visible()
            page.locator('[data-seconds="3"]').click()
            button("collect")
            expect(page.locator("#collect")).to_have_class("secondary on")
            button("saved")
            expect(page.locator("#items .item")).to_have_count(1)
            page.get_by_text("Remove",exact=True).click()
            expect(page.locator("#items .item")).to_have_count(0)
            button("back")
            button("full")
            button("sources")
            expect(page.locator("#items .item")).to_have_count(3)
            page.locator("#link").fill(origin+"sample.mp4")
            page.get_by_text("Add",exact=True).click()
            button("download")
            expect(page.locator("#items")).to_contain_text("complete",timeout=15000)
            print("Browser download:",page.locator("#items").inner_text())
            real = worker.evaluate("async () => (await chrome.downloads.search({})).map(x=>[x.state,x.fileSize,x.bytesReceived])")
            assert real[0][0]=="complete" and real[0][2] == (site/"sample.mp4").stat().st_size, real
            button("clear")
            expect(page.locator("#items .item")).to_have_count(0)
            if os.getenv("ATLAS_PUBLIC_TEST"):
                button("back")
                button("sources")
                page.locator("#link").fill("https://developer.mozilla.org/shared-assets/videos/flower.mp4")
                page.get_by_text("Add",exact=True).click()
                button("clip")
                for key, value in (("start","1.25"),("duration","2.5")):
                    page.locator("#"+key).fill(value)
                    page.locator("#"+key).press("Tab")
                button("download")
                expect(page.locator("#items")).to_contain_text("complete",timeout=30000)
                print("Native export:",page.locator("#items").inner_text())
                button("clear")
            button("close")
            launch()
            page.set_viewport_size({"width":375,"height":650})
            button("clip")
            expect(page.locator("#download")).to_be_enabled()
            expect(page.locator("#strip")).to_be_visible()
            page.evaluate("() => Promise.all(document.getAnimations().map(a=>a.finished))")
            shot("mobile.png")
            assert page.locator("dialog").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            page.keyboard.press("Escape")
            expect(page.locator("dialog")).to_have_count(0)
            page.wait_for_function("Math.abs(document.querySelector('video').currentTime)<.01")
            page.set_viewport_size({"width":1100,"height":950})
            page.goto(worker.url.rsplit("/",1)[0]+"/guide.html")
            expect(page.locator("#check")).to_be_enabled()
            status = page.locator("#status").inner_text()
            print("Native messaging:",status)
            if os.getenv("ATLAS_REQUIRE_BRIDGE"):
                assert "Connected" in status
            shot("guide.png")
            print("Browser smoke test passed")
        finally:
            ctx.close()
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    run()
