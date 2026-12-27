"""Install only for this user. Run with the Python interpreter containing yt-dlp."""
from importlib.util import find_spec
from pathlib import Path
import json
import os
import shlex
import shutil
import sys

NAME = "org.atlasrush.bridge"
CHROME = "fedkfmoajfceephlgocjjpmkjjeamoaj"
FIREFOX = "atlasrush@jisanzbro.github.io"
WIN = os.name == "nt"
MAC = sys.platform == "darwin"
BASE = Path(os.environ["LOCALAPPDATA"]) if WIN else Path.home() / ("Library/Application Support" if MAC else ".local/share")
DEST = BASE / "AtlasRush" / "bridge"
LAUNCH = DEST / ("atlasrush.cmd" if WIN else "atlasrush")
CHROME_PATHS = (["Google/Chrome", "Microsoft Edge", "BraveSoftware/Brave-Browser", "Chromium"] if MAC
                else ["google-chrome", "microsoft-edge", "BraveSoftware/Brave-Browser", "chromium"])


def manifest(firefox=False):
    data = {"type":"stdio", "name":NAME, "description":"AtlasRush local media downloads", "path":str(LAUNCH)}
    if firefox:
        data["allowed_extensions"] = [FIREFOX]
    else:
        data["allowed_origins"] = ["chrome-extension://" + CHROME + "/"]
    return json.dumps(data, indent=2)


def register(remove):
    if WIN:
        import winreg
        for browser in [r"Google\Chrome", r"Microsoft\Edge", r"Chromium", "Mozilla"]:
            firefox = browser == "Mozilla"
            path = DEST / ("firefox.json" if firefox else "chromium.json")
            key = "Software\\" + browser + "\\NativeMessagingHosts\\" + NAME
            if remove:
                try:
                    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as handle:
                        if winreg.QueryValue(handle, None) != str(path):
                            continue
                    winreg.DeleteKey(winreg.HKEY_CURRENT_USER, key)
                except FileNotFoundError:
                    pass
            else:
                path.write_text(manifest(firefox), encoding="utf-8")
                with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key) as handle:
                    winreg.SetValue(handle, "", winreg.REG_SZ, str(path))
    else:
        root = BASE if MAC else Path.home() / ".config"
        dirs = [root / folder / "NativeMessagingHosts" for folder in CHROME_PATHS]
        moz = BASE / "Mozilla/NativeMessagingHosts" if MAC else Path.home() / ".mozilla/native-messaging-hosts"
        for directory in dirs + [moz]:
            path = directory / (NAME + ".json")
            if remove:
                if path.exists() and json.loads(path.read_text()).get("path") == str(LAUNCH):
                    path.unlink()
            else:
                directory.mkdir(exist_ok=True, parents=True)
                path.write_text(manifest(directory == moz), encoding="utf-8")


def main():
    if sys.argv[1:] == ["--uninstall"]:
        register(True)
        for file in ("host.py", "atlasrush.ico", "tools.json", "firefox.json", "chromium.json", LAUNCH.name):
            (DEST / file).unlink(missing_ok=True)
        print("AtlasRush Bridge disconnected. Downloads and Python environment kept.")
        return
    cfg = {name: shutil.which(name) for name in ("ffmpeg", "ffprobe", "node")}
    if not cfg["ffmpeg"] or not cfg["ffprobe"] or not find_spec("yt_dlp"):
        sys.exit("Install FFmpeg, ffprobe and yt-dlp[default] first. See README.")
    DEST.mkdir(parents=True, exist_ok=True)
    host_src = Path(__file__).with_name("host.py")
    host = DEST / "host.py"
    shutil.copyfile(host_src, host)
    ico_src = Path(__file__).with_name("atlasrush.ico")
    ico_dest = DEST / "atlasrush.ico"
    if ico_src.is_file():
        shutil.copyfile(ico_src, ico_dest)
    (DEST / "tools.json").write_text(json.dumps(cfg), encoding="utf-8")
    if WIN:
        quoted = [p.replace("%", "%%") for p in (sys.executable, str(host))]
        LAUNCH.write_text('@echo off\nsetlocal DisableDelayedExpansion\n"{}" -I "{}"\n'.format(*quoted), encoding="mbcs")
        if ico_dest.is_file():
            sys.path.insert(0, str(DEST))
            try:
                import host as installed_host
                folder = installed_host.resolve_destination(None, create=True, check_writable=False)
                installed_host.apply_folder_icon(folder, ico_dest)
            except Exception:
                pass
    else:
        LAUNCH.write_text("#!/bin/sh\nexec " + shlex.join([sys.executable, "-I", str(host)]) + "\n")
        LAUNCH.chmod(0o700)
    register(False)
    print("AtlasRush Bridge connected for this user.")
    if not cfg["node"]:
        print("Some sites need a JavaScript runtime. Install Node.js and run setup again.")


if __name__ == "__main__":
    main()
