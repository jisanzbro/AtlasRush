"""Pack bridge/icon/png/*.png into bridge/atlasrush.ico (stdlib only).

The PNGs are rendered from bridge/icon/atlasrush-icon.svg by tools/render_icon.py.
"""
from pathlib import Path
import struct

BASE = Path(__file__).resolve().parents[1]
ICONS_DIR = BASE / "bridge" / "icon" / "png"
OUTPUT = BASE / "bridge" / "atlasrush.ico"
PNG_SIG = b"\x89PNG\r\n\x1a\n"
SIZES = (16, 20, 24, 32, 40, 48, 64, 96, 128, 256)


def build_ico(icons_dir=ICONS_DIR, output=OUTPUT, sizes=SIZES):
    images = []
    for size in sizes:
        data = (Path(icons_dir) / f"{size}.png").read_bytes()
        if not data.startswith(PNG_SIG) or len(data) < 24:
            raise ValueError(f"Invalid PNG asset: {size}.png")
        width, height = struct.unpack(">II", data[16:24])
        if width != size or height != size:
            raise ValueError(f"Expected {size}x{size} PNG, got {width}x{height}")
        images.append((width, height, data))

    header = struct.pack("<HHH", 0, 1, len(images))
    entries = bytearray()
    payload = bytearray()
    offset = 6 + 16 * len(images)
    for width, height, data in images:
        w = 0 if width >= 256 else width
        h = 0 if height >= 256 else height
        entries.extend(struct.pack("<BBBBHHII", w, h, 0, 0, 1, 32, len(data), offset))
        payload.extend(data)
        offset += len(data)

    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(header + bytes(entries) + bytes(payload))
    return output


if __name__ == "__main__":
    path = build_ico()
    print(f"Built {path} ({path.stat().st_size} bytes)")
