"""Build extension archives without any external build dependency."""
from pathlib import Path
import json
import zipfile
import shutil

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / "dist"
SOURCE = BASE / "extension"


def build(browser):
    firefox = browser == "firefox"
    dest = OUT / browser
    dest.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((SOURCE/"manifest.json").read_text())
    if firefox:
        del manifest["key"], manifest["minimum_chrome_version"]
        manifest["background"] = {"scripts":["core.js", "background.js"]}
        manifest["browser_specific_settings"] = {
            "gecko":{"id":"atlasrush@jisanzbro.github.io", "strict_min_version":"140.0",
                     "data_collection_permissions":{"required":["none"]}}}
    files = ["manifest.json", "core.js", "background.js", "style.js", "badge.js", "icons/keys.webp", "face.js", "icons/japyloop.svg", "icons/atlas.svg", "overlay.js", "clean-core.js", "clean.js",
             "guide.js", "guide.html", *[f"icons/{s}.png" for s in (16, 32, 48, 128)]]
    archive = OUT / f"AtlasRush-{browser}.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
        for name in files:
            target = dest/name
            target.parent.mkdir(exist_ok=True)
            if name == "manifest.json":
                target.write_text(json.dumps(manifest, indent=2)+"\n", encoding="utf-8")
            else:
                shutil.copyfile(SOURCE/name, target)
            z.write(target, name)
        z.write(BASE/"LICENSE", "LICENSE")
    print(archive)


if __name__ == "__main__":
    for browser in ("chromium", "firefox"):
        build(browser)
