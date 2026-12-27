"""Render the AtlasRush Windows icon from its SVG source and rebuild bridge/atlasrush.ico.

Usage:  python -m pip install cairosvg   (once)
        python tools/render_icon.py

bridge/icon/atlasrush-icon.svg is the one source of truth. If
bridge/icon/atlasrush-icon-small.svg exists it is used for 24 px and below,
so tiny sizes stay readable. To swap in a new logo, replace those SVGs and run
this script; it rewrites bridge/icon/png/*.png and bridge/atlasrush.ico.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_icon import ICONS_DIR, SIZES, build_ico  # noqa: E402

SOURCE_DIR = Path(__file__).resolve().parents[1] / "bridge" / "icon"
SMALL_MAX = 24


def render(source_dir=SOURCE_DIR, out_dir=ICONS_DIR, sizes=SIZES):
    import cairosvg

    main = source_dir / "atlasrush-icon.svg"
    small = source_dir / "atlasrush-icon-small.svg"
    out_dir.mkdir(parents=True, exist_ok=True)
    for size in sizes:
        svg = small if size <= SMALL_MAX and small.is_file() else main
        cairosvg.svg2png(url=str(svg), write_to=str(out_dir / f"{size}.png"),
                         output_width=size, output_height=size)


if __name__ == "__main__":
    render()
    path = build_ico()
    print(f"Built {path} ({path.stat().st_size} bytes)")
