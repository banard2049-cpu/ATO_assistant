#!/usr/bin/env python3
"""Extract clue-card front text and line boxes with the local Tesseract install.

The generated JSON is an OCR draft.  The browser reads the reviewed
assets/clues/clue-card-translations.json instead, because short line fragments
and decorative initials still need a visual check.

Usage:
  python tools/ocr-clue-cards.py
  python tools/ocr-clue-cards.py --cycle c4 --cycle c5
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CLUES = ROOT / "assets" / "clues"
MANIFEST = CLUES / "manifest.json"
OUTPUT = CLUES / "clue-card-ocr.json"
DEFAULT_TESSERACT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")


def find_tesseract(explicit: str | None) -> Path:
    if explicit:
        path = Path(explicit)
        if path.exists():
            return path
        raise FileNotFoundError(path)
    if DEFAULT_TESSERACT.exists():
        return DEFAULT_TESSERACT
    raise FileNotFoundError("Tesseract was not found; pass --tesseract <path>.")


def clean_line(text: str) -> str:
    return " ".join(text.replace("|", "I").split()).strip()


def tsv_lines(tesseract: Path, image: Path, language: str) -> list[dict]:
    result = subprocess.run(
        [
            str(tesseract),
            str(image),
            "stdout",
            "-l",
            language,
            "--psm",
            "6",
            "tsv",
        ],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    raw = result.stdout

    words_by_line: dict[tuple[int, int, int, int], list[dict]] = {}
    for row in csv.DictReader(io.StringIO(raw), delimiter="\t"):
        text = clean_line(row.get("text", ""))
        if not text:
            continue
        key = tuple(
            int(row.get(field) or 0)
            for field in ("block_num", "par_num", "line_num")
        )
        words_by_line.setdefault(key, []).append({
            "text": text,
            "left": int(row.get("left") or 0),
            "top": int(row.get("top") or 0),
            "width": int(row.get("width") or 0),
            "height": int(row.get("height") or 0),
            "confidence": float(row.get("conf") or -1),
        })

    lines = []
    for words in words_by_line.values():
        words.sort(key=lambda word: word["left"])
        left = min(word["left"] for word in words)
        top = min(word["top"] for word in words)
        right = max(word["left"] + word["width"] for word in words)
        bottom = max(word["top"] + word["height"] for word in words)
        confidence = sum(word["confidence"] for word in words) / len(words)
        lines.append({
            "text": clean_line(" ".join(word["text"] for word in words)),
            "box": [left, top, right, bottom],
            "confidence": round(confidence, 1),
        })
    return sorted(lines, key=lambda line: (line["box"][1], line["box"][0]))


def region_for(box: list[int], height: int) -> str:
    centre = (box[1] + box[3]) / 2 / height
    if centre < 0.205:
        return "title"
    if centre > 0.955:
        return "code"
    if centre > 0.82:
        return "flavor"
    return "body"


def ocr_card(tesseract: Path, entry: dict) -> dict:
    relative = entry.get("front") or entry["file"]
    image = CLUES / relative
    with Image.open(image) as opened:
        width, height = opened.size
    language = "chi_sim+eng" if entry["cycle"] in {"c1", "c2", "c3"} else "eng"
    lines = tsv_lines(tesseract, image, language)
    for line in lines:
        line["region"] = region_for(line["box"], height)
    return {
        "code": entry["code"],
        "cycle": entry["cycle"],
        "image": f"./{relative.replace(chr(92), '/')}",
        "size": [width, height],
        "language": language,
        "lines": lines,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="OCR clue-card fronts into a review draft.")
    parser.add_argument("--cycle", action="append", choices=["c1", "c2", "c3", "c4", "c5"])
    parser.add_argument("--tesseract", help="Path to tesseract.exe")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()

    tesseract = find_tesseract(args.tesseract)
    selected = set(args.cycle or ["c1", "c2", "c3", "c4", "c5"])
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    entries = [entry for entry in manifest if entry["cycle"] in selected]
    cards = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(ocr_card, tesseract, entry): entry for entry in entries}
        for future in as_completed(futures):
            entry = futures[future]
            try:
                card = future.result()
            except Exception as exc:  # Keep a complete draft when one bad scan fails.
                card = {
                    "code": entry["code"],
                    "cycle": entry["cycle"],
                    "image": f"./{entry['file']}",
                    "error": str(exc),
                    "lines": [],
                }
            cards.append(card)
            print(f"{card['code']}: {len(card['lines'])} line(s)", file=sys.stderr)

    cards.sort(key=lambda card: (card["cycle"], card["code"]))
    payload = {
        "schema": 1,
        "engine": str(tesseract),
        "note": "OCR draft only; visually review text and boxes before editing clue-card-translations.json.",
        "cards": cards,
    }
    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    failed = [card["code"] for card in cards if card.get("error")]
    print(f"wrote {OUTPUT.relative_to(ROOT)}: {len(cards)} cards, {len(failed)} failed")
    if failed:
        print("failed: " + ", ".join(failed), file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
