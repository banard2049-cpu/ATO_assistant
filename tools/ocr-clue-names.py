#!/usr/bin/env python3
"""OCR each clue card front and dump a first-pass title list.

Output goes to assets/clues/clue-names-ocr.json — a *draft*. The file the console reads,
assets/clues/clue-names.json, is hand-corrected (the OCR still misses wrapped Chinese
titles and glues words together), so this tool never overwrites it.

The front carries a black title band: the printed title (Chinese for cycles 1–3, English
for cycles 4–5, sometimes two English lines) followed by a smaller card-type word
(CLUE / PURSUIT / ALLY / PHOS MAP / INFINITE CLIMB …).

Usage:
  python tools/ocr-clue-names.py            # write the draft
  python tools/ocr-clue-names.py --check    # only list cards missing cn or en
"""
from __future__ import annotations

import json
import re
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CLUES = ROOT / "assets" / "clues"
MANIFEST = CLUES / "manifest.json"
OUT = CLUES / "clue-names-ocr.json"
ENGLISH_SOURCE = ROOT / "story" / "data" / "english-source-data.js"
CJK = re.compile(r"[\u3400-\u9fff]")
ROMAN = {"i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"}
SPLIT_MIN = 9
# 卡面标题下方那行小字是卡型（CLUE / PURSUIT / ALLY / PHOS MAP / INFINITE CLIMB…），不是名字。
SUBTYPES = {
    "clue", "clues", "pursuit", "ally", "item", "map", "story", "doom", "rule",
    "phosmap", "ignitionkey", "infiniteclimb", "technology", "title",
    "线索", "追逐", "盟友", "物品", "地图",
}


def load_vocab() -> set[str]:
    words: set[str] = set()
    if ENGLISH_SOURCE.exists():
        text = ENGLISH_SOURCE.read_text(encoding="utf-8", errors="replace")
        words.update(word.lower() for word in re.findall(r"[A-Za-z][A-Za-z'’-]{1,}", text))
    words.update(
        """
        intel the of and a an in on at to for with from into over under by out up down
        north south east west central outer inner upper lower great small old new
        location capital map clue pursuit ally item rule one two three four five six
        seven eight nine ten first second third fourth fifth sixth seventh eighth
        estuary river course deadly shallows maze canal reshaped statue
        labyrinth minotaur temple palace harbor harbour market agora wall gate bridge
        tower shrine tomb vault archive library workshop forge dock ship fleet
        tablet eclipse wish veil garden hanging thief cloud sky titan meteor
        law bargain royal game murals mural pandora jar atlantean unrealiable unreliable
        liaison envoy trader scholar priest captain guard hunter scout spy merchant
        """.split()
    )
    return words


def split_words(token: str, vocab: set[str]) -> str:
    """Re-insert spaces in a glued OCR token using the story vocabulary."""
    raw = token.replace("'", "").replace("’", "")
    if " " in token or len(token) < SPLIT_MIN:
        return token
    lower = raw.lower()
    if lower in ROMAN:
        return token
    n = len(lower)
    best: list[int] | None = None
    best_cost = float("inf")
    # dp[i] = (cost, position list) covering lower[:i]
    dp: list[tuple[float, list[int]] | None] = [None] * (n + 1)
    dp[0] = (0.0, [])
    for end in range(1, n + 1):
        for start in range(max(0, end - 18), end):
            if dp[start] is None:
                continue
            piece = lower[start:end]
            if piece in vocab or piece in ROMAN:
                cost = dp[start][0] + (1.0 if len(piece) > 2 else 1.6)
                if cost < (dp[end][0] if dp[end] else float("inf")):
                    dp[end] = (cost, dp[start][1] + [end])
    if dp[n] is None:
        return token
    cuts = dp[n][1]
    words = []
    prev = 0
    for cut in cuts:
        words.append(token[prev:cut])
        prev = cut
    # 单字母碎片太多说明切错了（例如把 UNRELIABLE 切成 U N RELIABLE）。
    if sum(1 for word in words if len(word) == 1) > 2:
        return token
    return " ".join(words)


def normalize(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip(" ·-—|")
    text = re.sub(r"(?<=[\u3400-\u9fff])(?=[A-Za-z])", " ", text)
    text = re.sub(r"(?<=[A-Za-z])(?=[\u3400-\u9fff])", " ", text)
    return text


def read_band(ocr, path: Path, workdir: Path) -> list[dict]:
    image = Image.open(path).convert("RGB")
    width, height = image.size
    band = image.crop((0, 0, width, int(height * 0.24)))
    temp = workdir / (path.stem + ".png")
    band.save(temp)
    result, _ = ocr(str(temp))
    rows = []
    for item in result or []:
        box, text, _score = item[0], str(item[1]), item[2]
        xs = [float(point[0]) for point in box]
        ys = [float(point[1]) for point in box]
        rows.append({
            "top": min(ys), "bottom": max(ys), "left": min(xs),
            "height": max(ys) - min(ys), "text": normalize(text),
        })
    return rows


def merge_lines(rows: list[dict]) -> list[dict]:
    """同一行里的中英文常被拆成几块（中文绕排到英文两侧），按 y 重叠合并。"""
    lines: list[dict] = []
    for row in sorted(rows, key=lambda item: item["top"]):
        for line in lines:
            overlap = min(line["bottom"], row["bottom"]) - max(line["top"], row["top"])
            if overlap > min(line["height"], row["height"]) * 0.45:
                line["parts"].append(row)
                line["top"] = min(line["top"], row["top"])
                line["bottom"] = max(line["bottom"], row["bottom"])
                line["height"] = line["bottom"] - line["top"]
                break
        else:
            lines.append({**row, "parts": [row]})
    merged = []
    for line in lines:
        parts = sorted(line["parts"], key=lambda item: item["left"])
        line["text"] = " ".join(part["text"] for part in parts if part["text"]).strip()
        merged.append(line)
    return merged


def split_title(rows: list[dict], vocab: set[str]) -> tuple[str, str]:
    if not rows:
        return "", ""
    lines = merge_lines(rows)
    tallest = max(line["height"] for line in lines)
    titled = [
        line for line in lines
        if line["text"] and line["height"] >= tallest * 0.72
        and line["text"].lower().replace(" ", "") not in {word.replace(" ", "") for word in SUBTYPES}
    ]
    cn_lines, en_lines = [], []
    for line in titled:
        text = line["text"]
        if CJK.search(text):
            cn_lines.append(text)
        if re.search(r"[A-Za-z]{3}", text):
            latin = re.sub(r"[\u3400-\u9fff]+", " ", text)
            for chunk in latin.split():
                en_lines.append(split_words(chunk, vocab))
    cn = re.sub(r"\s+", " ", " ".join(cn_lines)).strip()
    en = re.sub(r"\s+", " ", " ".join(en_lines)).strip()
    if cn and en and cn.lower() == en.lower():
        cn = ""
    return cn, en


def main(check_only: bool = False) -> int:
    from rapidocr_onnxruntime import RapidOCR

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    vocab = load_vocab()
    ocr = RapidOCR()
    names: dict[str, dict[str, str]] = {}
    weak: list[tuple[str, str, str]] = []
    with tempfile.TemporaryDirectory(prefix="ato-clue-ocr-") as tmp:
        workdir = Path(tmp)
        for entry in manifest:
            relative = entry.get("front") or entry.get("file")
            path = CLUES / relative
            if not path.exists():
                continue
            rows = read_band(ocr, path, workdir)
            cn, en = split_title(rows, vocab)
            names[entry["code"]] = {"cn": cn, "en": en}
            if not cn or not en:
                weak.append((entry["code"], cn, en))
    if check_only:
        for code, cn, en in weak:
            print(f"{code}: cn={cn!r} en={en!r}")
        print(f"weak {len(weak)} / {len(names)}")
        return 0
    OUT.write_text(json.dumps(names, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(names)} cards, weak {len(weak)}")
    for code, cn, en in weak:
        print(f"  weak {code}: {cn!r} / {en!r}")
    return 0


if __name__ == "__main__":
    sys.exit(main("--check" in sys.argv))
