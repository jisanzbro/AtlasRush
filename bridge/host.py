"""One native messaging port per transfer. No localhost listener or cookie import."""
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
TARGET = Path.home() / "Downloads" / "AtlasRush"
FORMATS = {"best", "2160", "1080", "720", "480", "mp3"}
EXTENSIONS = {".webm", ".mkv", ".mp4", ".mov", ".m4v", ".mp3", ".ogg", ".opus", ".aac", ".m4a", ".wav", ".flac", ".ts", ".avi", ".ogv"}
FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)
CANCELED = threading.Event()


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


def filename(title):
    text = re.sub(r'[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]', " ", str(title))
    text = " ".join(text.split())[:85].strip(" .")
    if not text or re.match(r"^(con|prn|aux|nul|com\d|lpt\d)(\.|$)", text, re.I):
        return "AtlasRush"
    return text


def publish(source, name):
    # Use an exclusive file creation even when two jobs finish at once.
    for i in range(10000):
        dest = TARGET / (name + (f" ({i})" if i else "") + source.suffix.lower())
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


def run_transfer(req, cfg):
    validate(req)
    name = filename(req.get("title") or "AtlasRush")
    span = req.get("range")
    if span:
        name += f" [{span[0]:g}-{span[1]:g}s]"
    TARGET.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=TARGET, prefix=".rush-") as folder:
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
                    elif "sign in" in low or "login required" in low:
                        reason = "This source requires a login. Bridge uses public links only."
                    elif "requested format" in low:
                        reason = "No matching format. Try Best quality."
                    elif "403" in low:
                        reason = "The site denied access. Try a fresh public page link."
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
            probe = subprocess.run([cfg["ffprobe"], "-v", "error", "-show_entries", "format=duration",
                                    "-of", "csv=p=0", str(files[0])], capture_output=True, text=True,
                                   timeout=20, creationflags=FLAGS)
            length = float(probe.stdout.strip() or "0")
            if not math.isfinite(length) or abs(length - (span[1] - span[0])) > 0.35 or length <= 0:
                raise ValueError("Source did not yield the requested duration. Try another range.")
        if CANCELED.is_set():
            send(status="canceled", detail="Canceled")
            return
        result = publish(files[0], name)
        send(status="complete", pct=100, detail="Downloads/AtlasRush/" + result.name)


def main():
    try:
        req = receive()
        cfg = json.loads((ROOT / "tools.json").read_text("utf-8"))
        if req.get("action") == "check":
            from importlib.util import find_spec
            send(ready=bool(find_spec("yt_dlp")) and all(Path(cfg[k]).is_file() for k in ("ffmpeg", "ffprobe")),
                 node=bool(cfg.get("node") and Path(cfg["node"]).is_file()))
        elif req.get("action") == "save":
            threading.Thread(target=watch, daemon=True).start()
            run_transfer(req, cfg)
        else:
            raise ValueError("Unknown action.")
    except EOFError:
        return
    except (ValueError, TypeError, OverflowError) as exc:
        send(status="failed", detail=str(exc)[:160])
    except (OSError, KeyError, subprocess.SubprocessError):
        send(status="failed", detail="Check your Bridge installation and Downloads folder.")


if __name__ == "__main__":
    main()
