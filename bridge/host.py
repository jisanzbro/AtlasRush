"""One native messaging port per transfer. No localhost listener or cookie import."""
import ctypes
import ipaddress
import json
import math
import os
from pathlib import Path
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
FORMATS = {"best", "2160", "1080", "720", "480", "mp3"}
EXTENSIONS = {".webm", ".mkv", ".mp4", ".mov", ".m4v", ".mp3", ".ogg", ".opus", ".aac", ".m4a", ".wav", ".flac", ".ts", ".avi", ".ogv"}
FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)
CANCELED = threading.Event()
RESERVED_NAMES = re.compile(r"^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)", re.I)
INVALID_PATH_CHARS = re.compile(r'[<>:"|?*]')
CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]")

FILE_ATTRIBUTE_READONLY = 0x1
FILE_ATTRIBUTE_HIDDEN = 0x2
FILE_ATTRIBUTE_SYSTEM = 0x4
FILE_ATTRIBUTE_NORMAL = 0x80
INVALID_FILE_ATTRIBUTES = 0xFFFFFFFF


def downloads_dir():
    if os.name == "nt":
        try:
            class GUID(ctypes.Structure):
                _fields_ = [
                    ("Data1", ctypes.c_ulong),
                    ("Data2", ctypes.c_ushort),
                    ("Data3", ctypes.c_ushort),
                    ("Data4", ctypes.c_ubyte * 8),
                ]
            folder_id = GUID(0x374DE290, 0x123F, 0x4565, (ctypes.c_ubyte * 8)(0x91, 0x64, 0x39, 0xC4, 0x92, 0x5E, 0x46, 0x7B))
            ptr = ctypes.c_wchar_p()
            hr = ctypes.windll.shell32.SHGetKnownFolderPath(ctypes.byref(folder_id), 0, None, ctypes.byref(ptr))
            if hr == 0 and ptr.value:
                result = Path(ptr.value)
                ctypes.windll.ole32.CoTaskMemFree(ptr)
                return result
        except (AttributeError, OSError, ValueError):
            pass
    return Path.home() / "Downloads"


TARGET = downloads_dir() / "AtlasRush"


def read_exact(n):
    chunks = bytearray()
    while len(chunks) < n:
        chunk = os.read(0, n - len(chunks))
        if not chunk:
            raise EOFError
        chunks.extend(chunk)
    return bytes(chunks)


def receive():
    size, = struct.unpack("=I", read_exact(4))
    if not 0 < size <= 65536:
        raise ValueError("Invalid message size.")
    result = json.loads(read_exact(size))
    if not isinstance(result, dict):
        raise ValueError("Invalid request.")
    return result


def send(**fields):
    data = json.dumps(fields).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def watch():
    try:
        while receive().get("action") != "cancel":
            pass
    except (EOFError, OSError, ValueError):
        pass
    CANCELED.set()


def public_host(host, port):
    try:
        answers = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        return bool(answers) and all(ipaddress.ip_address(row[4][0]).is_global for row in answers)
    except (OSError, ValueError):
        return False


def _validate_segment(segment):
    if not segment or segment in (".", ".."):
        raise ValueError("Destination contains an invalid folder name.")
    if INVALID_PATH_CHARS.search(segment) or segment.endswith((" ", ".")):
        raise ValueError("Destination contains unsupported path characters.")
    if RESERVED_NAMES.match(segment):
        raise ValueError("Destination uses a reserved Windows folder name.")


def resolve_destination(dest=None, *, create=True, check_writable=True):
    if dest is None:
        path = TARGET
    else:
        if not isinstance(dest, str):
            raise ValueError("Choose a valid destination folder.")
        raw = dest.strip()
        if not raw:
            path = TARGET
        else:
            if len(raw) > 240 or CONTROL_CHARS.search(raw):
                raise ValueError("Destination path is invalid or too long.")
            if raw.startswith("~"):
                raw = os.path.expanduser(raw)
            if re.match(r"^[a-zA-Z]:(?![\\/])", raw):
                raise ValueError("Use a full folder path or a subfolder name.")
            is_abs = bool(re.match(r"^[a-zA-Z]:[\\/]", raw)) or raw.startswith(("\\\\", "//", "/"))
            if is_abs:
                if raw.startswith("\\\\") or raw.startswith("//"):
                    raise ValueError("Network paths are not supported. Choose a local folder.")
                path = Path(raw)
                if os.name == "nt":
                    if not path.anchor or not Path(path.anchor).exists():
                        raise ValueError("Destination drive is unavailable.")
                for part in path.parts[1:]:
                    _validate_segment(part)
            else:
                normalized = raw.replace("\\", "/").strip("/")
                if not normalized:
                    path = TARGET
                else:
                    parts = [p for p in normalized.split("/") if p != ""]
                    if not parts:
                        path = TARGET
                    else:
                        for part in parts:
                            _validate_segment(part)
                        path = TARGET.parent.joinpath(*parts)

    if path.exists() and not path.is_dir():
        raise ValueError("Destination path points to a file, not a folder.")
    if create:
        try:
            path.mkdir(parents=True, exist_ok=True)
        except OSError:
            raise ValueError("Could not create destination folder. Check path and permissions.")
    if check_writable:
        probe_dir = path if path.exists() else next((p for p in path.parents if p.exists()), None)
        if probe_dir is None or not probe_dir.is_dir():
            raise ValueError("Destination folder is unavailable.")
        try:
            with tempfile.TemporaryFile(dir=probe_dir):
                pass
        except OSError:
            raise ValueError("Destination folder is not writable. Choose another folder.")
    return path


def find_icon_path():
    for candidate in (ROOT / "atlasrush.ico", ROOT.parent / "bridge" / "atlasrush.ico"):
        if candidate.is_file():
            return candidate
    return None


def is_atlasrush_folder(folder):
    try:
        resolved = Path(folder).resolve()
        if resolved.parent == resolved:
            return False
        return resolved == TARGET.resolve() or resolved.name.lower() == "atlasrush"
    except OSError:
        return False


def _read_desktop_ini(ini_path):
    data = ini_path.read_bytes()
    for enc in ("utf-16", "utf-8-sig", "mbcs"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return ""


def apply_folder_icon(folder, icon_path=None):
    """Apply the AtlasRush Windows folder icon via desktop.ini without modifying media files."""
    if os.name != "nt":
        return False
    folder = Path(folder)
    if not folder.is_dir() or not is_atlasrush_folder(folder):
        return False
    icon = Path(icon_path) if icon_path else find_icon_path()
    if not icon or not icon.is_file():
        return False
    ini = folder / "desktop.ini"
    try:
        if ini.exists():
            if not ini.is_file():
                return False
            existing = _read_desktop_ini(ini)
            if existing.strip() and "atlasrush" not in existing.lower():
                return False
            ctypes.windll.kernel32.SetFileAttributesW(str(ini), FILE_ATTRIBUTE_NORMAL)

        icon_str = str(icon.resolve())
        content = (
            "[.ShellClassInfo]\r\n"
            f"IconResource={icon_str},0\r\n"
            f"IconFile={icon_str}\r\n"
            "IconIndex=0\r\n"
            "InfoTip=AtlasRush downloads\r\n"
        )
        ini.write_bytes(content.encode("utf-16"))
        ctypes.windll.kernel32.SetFileAttributesW(str(ini), FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM)
        attrs = ctypes.windll.kernel32.GetFileAttributesW(str(folder))
        if attrs != INVALID_FILE_ATTRIBUTES:
            ctypes.windll.kernel32.SetFileAttributesW(str(folder), attrs | FILE_ATTRIBUTE_READONLY)
        else:
            ctypes.windll.kernel32.SetFileAttributesW(str(folder), FILE_ATTRIBUTE_READONLY)
        # SHCNE_UPDATEDIR (0x1000) | SHCNE_UPDATEITEM (0x2000), SHCNF_PATHW (0x0005)
        ctypes.windll.shell32.SHChangeNotify(0x00003000, 0x0005, str(folder), None)
        return True
    except (AttributeError, OSError):
        return False


def format_detail(result_path):
    try:
        rel = Path(result_path).resolve().relative_to(TARGET.parent.resolve())
        return "Downloads/" + rel.as_posix()
    except ValueError:
        return str(result_path)


def validate(request):
    url = request.get("url")
    if not isinstance(url, str) or len(url) > 8192 or re.search(r"[\s\\\x00-\x1f]", url):
        raise ValueError("Invalid media address.")
    parsed = urlsplit(url)
    if (parsed.scheme not in ("http", "https") or not parsed.hostname or "@" in parsed.netloc
            or not public_host(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80))):
        raise ValueError("Bridge needs a reachable, public HTTP or HTTPS address.")
    if request.get("format") not in FORMATS:
        raise ValueError("Choose a supported format.")
    span = request.get("range")
    if span is not None and not (
            isinstance(span, list) and len(span) == 2
            and all(type(v) in (int, float) and 0 <= v <= 86400 and math.isfinite(v) for v in span)
            and span[1] - span[0] >= 0.1):
        raise ValueError("Choose a valid start and end time.")
    if "destination" in request and request["destination"] is not None:
        resolve_destination(request["destination"], create=False, check_writable=False)


def filename(title):
    text = re.sub(r'[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]', " ", str(title))
    text = " ".join(text.split())[:85].strip(" .")
    if not text or RESERVED_NAMES.match(text):
        return "AtlasRush"
    return text


def publish(source, name, dest_dir=None):
    target_dir = Path(dest_dir) if dest_dir is not None else TARGET
    # Use an exclusive file creation even when two jobs finish at once.
    for i in range(10000):
        dest = target_dir / (name + (f" ({i})" if i else "") + source.suffix.lower())
        try:
            os.link(source, dest)
            return dest
        except FileExistsError:
            continue
        except OSError:
            try:
                out = dest.open("xb")
            except FileExistsError:
                continue
            try:
                with out, source.open("rb") as inp:
                    shutil.copyfileobj(inp, out)
            except Exception:
                dest.unlink(missing_ok=True)
                raise
            return dest
    raise ValueError("Too many files with the same name.")


def command(req, config):
    url, fmt, span = req["url"], req["format"], req.get("range")
    audio = fmt == "mp3"
    if req.get("direct") is True and (span or audio):
        args = [config["ffmpeg"], "-hide_banner", "-loglevel", "error", "-nostdin",
                "-protocol_whitelist", "http,https,tcp,tls", "-rw_timeout", "30000000"]
        if span:
            args.extend(["-ss", str(span[0])])
        args.extend(["-i", url])
        if span:
            args.extend(["-t", str(round(span[1] - span[0], 3))])
        args += ["-progress", "pipe:1", "-nostats", "-map_metadata", "-1"]
        if audio:
            return args + ["-map", "0:a:0", "-vn", "-c:a", "libmp3lame", "-q:a", "2", "media.mp3"]
        return args + ["-map", "0:v:0", "-map", "0:a:0?", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
                       "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
                       "-c:a", "aac", "-movflags", "+faststart", "media.mp4"]

    ceiling = "" if fmt in ("best", "mp3") else f"[height<={fmt}]"
    selection = "ba/b" if audio else f"bv*{ceiling}+ba/b{ceiling}"
    args = [sys.executable, "-I", "-m", "yt_dlp", "--ignore-config", "--no-plugin-dirs",
            "--no-remote-components", "--no-playlist", "--max-downloads", "1", "--no-overwrites",
            "--playlist-items", "1", "--no-cache-dir", "--newline", "--no-colors", "--no-mtime",
            "--socket-timeout", "25", "--retries", "3", "--concurrent-fragments", "4",
            "--match-filters", "!is_live & !has_drm", "--ffmpeg-location", config["ffmpeg"],
            "--progress-template", "download:PROGRESS %(progress._percent_str)s",
            "-f", selection, "-o", "media.%(ext)s"]
    if config.get("node"):
        args += ["--js-runtimes", "node:" + config["node"]]
    if audio:
        args += ["-x", "--audio-format", "mp3", "--audio-quality", "0"]
    if span:
        args += ["--download-sections", f"*{span[0]}-{span[1]}", "--force-keyframes-at-cuts"]
    return args + ["--", url]


def stop(proc):
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run([os.path.join(os.environ["SystemRoot"], "System32", "taskkill.exe"),
                        "/T", "/F", "/PID", str(proc.pid)], capture_output=True, creationflags=FLAGS)
    else:
        import signal
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    if proc.poll() is None:
        proc.kill()
    proc.wait()


def pick_folder(initial=None):
    start_dir = ""
    if isinstance(initial, str) and initial.strip():
        try:
            candidate = resolve_destination(initial, create=False, check_writable=False)
            if candidate.is_dir():
                start_dir = str(candidate)
        except ValueError:
            pass
    if not start_dir and TARGET.is_dir():
        start_dir = str(TARGET)

    if os.name == "nt":
        ps = (
            "Add-Type -AssemblyName System.Windows.Forms; "
            "$d = New-Object System.Windows.Forms.FolderBrowserDialog; "
            "$d.Description = 'Choose AtlasRush download folder'; "
            "$d.UseDescriptionForTitle = $true; "
            "$d.ShowNewFolderButton = $true; "
            "if ($env:ATLAS_INIT_DIR -and (Test-Path -LiteralPath $env:ATLAS_INIT_DIR)) { $d.SelectedPath = $env:ATLAS_INIT_DIR }; "
            "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }"
        )
        env = os.environ.copy()
        env["ATLAS_INIT_DIR"] = start_dir
        res = subprocess.run(
            ["powershell.exe", "-NoProfile", "-STA", "-Command", ps],
            capture_output=True, text=True, timeout=180, env=env, creationflags=FLAGS,
        )
        chosen = (res.stdout or "").strip()
        if not chosen:
            return {"canceled": True}
        dest = resolve_destination(chosen, create=False, check_writable=True)
        return {"canceled": False, "path": str(dest), "display": format_detail(dest)}
    if sys.platform == "darwin":
        res = subprocess.run(
            ["osascript", "-e", 'POSIX path of (choose folder with prompt "Choose AtlasRush download folder")'],
            capture_output=True, text=True, timeout=180,
        )
        chosen = (res.stdout or "").strip().rstrip("/")
        if res.returncode != 0 or not chosen:
            return {"canceled": True}
        dest = resolve_destination(chosen, create=False, check_writable=True)
        return {"canceled": False, "path": str(dest), "display": format_detail(dest)}
    for cmd in (["zenity", "--file-selection", "--directory", "--title=Choose AtlasRush download folder"],
                ["kdialog", "--getexistingdirectory", start_dir or str(Path.home())]):
        if shutil.which(cmd[0]):
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            chosen = (res.stdout or "").strip()
            if res.returncode != 0 or not chosen:
                return {"canceled": True}
            dest = resolve_destination(chosen, create=False, check_writable=True)
            return {"canceled": False, "path": str(dest), "display": format_detail(dest)}
    raise ValueError("Folder picker is unavailable on this system. Enter a folder path instead.")


def open_folder(dest=None):
    folder = resolve_destination(dest, create=True, check_writable=False)
    apply_folder_icon(folder)
    if os.name == "nt":
        os.startfile(str(folder))
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(folder)])
    else:
        subprocess.Popen(["xdg-open", str(folder)])
    return {"ok": True, "path": str(folder)}


def reveal_file(file_path):
    if not isinstance(file_path, str) or not file_path.strip() or CONTROL_CHARS.search(file_path):
        raise ValueError("Invalid file path.")
    target = Path(file_path)
    if not target.is_file():
        raise ValueError("File was moved or deleted.")
    if os.name == "nt":
        subprocess.Popen(["explorer.exe", f"/select,{target.resolve()}"], creationflags=FLAGS)
    elif sys.platform == "darwin":
        subprocess.Popen(["open", "-R", str(target.resolve())])
    else:
        subprocess.Popen(["xdg-open", str(target.resolve().parent)])
    return {"ok": True}


def run_transfer(req, cfg):
    validate(req)
    dest_dir = resolve_destination(req.get("destination"), create=True, check_writable=True)
    apply_folder_icon(dest_dir)
    name = filename(req.get("title") or "AtlasRush")
    span = req.get("range")
    if span:
        name += f" [{span[0]:g}-{span[1]:g}s]"
    with tempfile.TemporaryDirectory(dir=dest_dir, prefix=".rush-") as folder:
        send(status="running", detail="Preparing media…")
        args = command(req, cfg)
        direct = args[0] == cfg["ffmpeg"]
        proc = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, cwd=folder, creationflags=FLAGS,
                                start_new_session=os.name != "nt", text=True, encoding="utf-8", errors="replace")

        def cancel_on_disconnect():
            while proc.poll() is None:
                if CANCELED.wait(0.2):
                    stop(proc)
                    return

        watcher = threading.Thread(target=cancel_on_disconnect, daemon=True)
        watcher.start()
        reason = "Source unavailable. Check the URL, quality or site support."
        last = 0
        try:
            with proc.stdout:
                for line in proc.stdout:
                    low = line.lower()
                    if "drm" in low:
                        reason = "Protected media is unsupported."
                    elif "sign in" in low or "login required" in low or "private video" in low:
                        reason = "This source requires a login. Bridge uses public links only."
                    elif "requested format" in low:
                        reason = "No matching format. Try Best quality."
                    elif "403" in low:
                        reason = "The site denied access. Try a fresh public page link."
                    elif "404" in low or "not found" in low or "video unavailable" in low:
                        reason = "Media was not found or is no longer available."
                    elif "timed out" in low or "connection refused" in low or "getaddrinfo failed" in low:
                        reason = "Network error while downloading. Check your connection and retry."
                    elif "unsupported url" in low:
                        reason = "This link is not a supported media source."
                    if time.monotonic() < last + 0.35:
                        continue
                    progress = re.match(r"PROGRESS\s+(\d+(?:\.\d+)?)%", line)
                    if progress:
                        pct = float(progress[1])
                    elif span and line.startswith("out_time_us=") and line[12:].strip().isdigit():
                        pct = 100 * int(line[12:]) / (1e6 * (span[1] - span[0]))
                    else:
                        continue
                    send(status="running", detail="Exporting clip…" if span else "Downloading…",
                         pct=max(0, min(99, int(pct))))
                    last = time.monotonic()
            code = proc.wait()
        finally:
            stop(proc)
        if CANCELED.is_set():
            send(status="canceled", detail="Canceled")
            return
        files = [p for p in Path(folder).glob("media.*") if p.suffix.lower() in EXTENSIONS
                 and p.stem == "media" and p.is_file() and p.stat().st_size]
        # yt-dlp returns 101 for its one-download limit.
        if code not in ((0,) if direct else (0, 101)) or len(files) != 1:
            raise ValueError(reason)
        if span:
            try:
                probe = subprocess.run([cfg["ffprobe"], "-v", "error", "-show_entries", "format=duration",
                                        "-of", "csv=p=0", str(files[0])], capture_output=True, text=True,
                                       timeout=20, creationflags=FLAGS)
                length = float(probe.stdout.strip() or "0")
            except (subprocess.SubprocessError, ValueError):
                raise ValueError("Could not verify exported clip duration.")
            if not math.isfinite(length) or abs(length - (span[1] - span[0])) > 0.35 or length <= 0:
                raise ValueError("Source did not yield the requested duration. Try another range.")
        if CANCELED.is_set():
            send(status="canceled", detail="Canceled")
            return
        result = publish(files[0], name, dest_dir)
        send(status="complete", pct=100, detail=format_detail(result), path=str(result))


def main():
    try:
        req = receive()
        action = req.get("action")
        if action == "check":
            cfg = json.loads((ROOT / "tools.json").read_text("utf-8"))
            from importlib.util import find_spec
            if TARGET.is_dir():
                apply_folder_icon(TARGET)
            send(
                ready=bool(find_spec("yt_dlp")) and all(Path(cfg[k]).is_file() for k in ("ffmpeg", "ffprobe")),
                node=bool(cfg.get("node") and Path(cfg["node"]).is_file()),
                defaultDestination=str(TARGET),
                downloadsDir=str(TARGET.parent),
            )
        elif action == "save":
            cfg = json.loads((ROOT / "tools.json").read_text("utf-8"))
            threading.Thread(target=watch, daemon=True).start()
            run_transfer(req, cfg)
        elif action == "ensure_folder":
            dest = resolve_destination(req.get("destination"), create=True, check_writable=True)
            applied = apply_folder_icon(dest)
            send(ok=True, path=str(dest), display=format_detail(dest), iconApplied=applied)
        elif action == "validate_destination":
            dest = resolve_destination(req.get("destination"), create=False, check_writable=True)
            send(valid=True, path=str(dest), display=format_detail(dest))
        elif action == "pick_folder":
            send(**pick_folder(req.get("initial")))
        elif action == "open_folder":
            send(**open_folder(req.get("destination")))
        elif action == "reveal":
            send(**reveal_file(req.get("path")))
        else:
            raise ValueError("Unknown action.")
    except EOFError:
        return
    except (ValueError, TypeError, OverflowError) as exc:
        send(status="failed", error=str(exc)[:180], detail=str(exc)[:180])
    except (OSError, KeyError, subprocess.SubprocessError):
        msg = "Check your Bridge installation and download folder permissions."
        send(status="failed", error=msg, detail=msg)


if __name__ == "__main__":
    main()
