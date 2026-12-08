#!/usr/bin/env python3
"""Lay out clue-card translation plates as A4 cut-out stickers.

All 43 card faces are rendered by the browser clue-card renderer in
assets/clues/clue-card-localization.js. This script only tiles those canonical
plates and adds crop marks, page labels, and a 50 mm calibration line.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import json

import fitz
from PIL import Image, ImageChops, ImageDraw, ImageFont
from reportlab import rl_config
from reportlab.lib.colors import HexColor
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


ROOT = Path(__file__).resolve().parent.parent
CLUES = ROOT / "assets" / "clues"
PLATES = ROOT / "dist" / "clue-card-localization-plates"
WORK = ROOT / "tmp" / "pdfs" / "clue-stickers"
OUTPUT = ROOT / "output" / "pdf" / "C4-C5 线索卡中文贴条（A4）.pdf"
PREVIEW = ROOT / "output" / "pdf" / "C4-C5 线索卡中文贴条（A4）-预览.png"

CARD_W = 41
CARD_H = 63
A4_W = 210
A4_H = 297
X = 23
Y = 23
COLUMNS = 4
ROWS = 4
CAPACITY = COLUMNS * ROWS
CYCLES = ("c4", "c5")


@dataclass(frozen=True)
class Card:
    code: str
    cycle: str
    image: Path


@dataclass(frozen=True)
class Sheet:
    cycle: str
    number: int
    total: int
    cards: list[Card]


def load_cards() -> list[Card]:
    translations = json.loads(
        (CLUES / "clue-card-translations.json").read_text(encoding="utf-8")
    )
    external_codes = set(translations.get("externalTranslationCodes") or [])
    cards = []
    for code, entry in sorted(translations["cards"].items()):
        image = PLATES / f"{code}.png"
        if not image.exists():
            raise FileNotFoundError(
                f"Missing canonical browser-rendered plate {image}; "
                "run tools/render-clue-localization-previews.cjs first."
            )
        with Image.open(image) as opened:
            if opened.size != tuple(translations["canvas"]):
                raise ValueError(
                    f"{image} is {opened.size}, expected {translations['canvas']}"
                )
        if code in external_codes:
            source_image = CLUES / entry["sourceImage"]
            title_boxes = [
                block["box"]
                for block in entry["blocks"]
                if block["kind"] in {"header", "title"}
            ]
            with Image.open(source_image) as original, Image.open(image) as rendered:
                difference = ImageChops.difference(
                    original.convert("RGB"), rendered.convert("RGB")
                ).convert("L")
                allowed = Image.new("L", rendered.size, 0)
                allowed_draw = ImageDraw.Draw(allowed)
                for left, top, right, bottom in title_boxes:
                    # The translated name sits in the blank band directly
                    # above the printed title, so allow that band while still
                    # rejecting changes to the rest of the card artwork.
                    allowed_draw.rectangle(
                        (
                            max(0, left - 2),
                            max(0, top - 40),
                            min(rendered.width - 1, right + 1),
                            min(rendered.height - 1, bottom - 1),
                        ),
                        fill=255,
                    )
                outside = ImageChops.subtract(difference, allowed)
                if outside.getbbox() is not None:
                    raise ValueError(
                        f"{code} changed pixels outside the translated card name"
                    )
        cards.append(Card(code, entry["cycle"], image))
    return cards


def plan(cards: list[Card]) -> list[Sheet]:
    sheets = []
    for cycle in CYCLES:
        cycle_cards = sorted(
            (card for card in cards if card.cycle == cycle),
            key=lambda card: card.code,
        )
        groups = [
            cycle_cards[start : start + CAPACITY]
            for start in range(0, len(cycle_cards), CAPACITY)
        ]
        if len(groups) > 1 and len(groups[-1]) < COLUMNS:
            remainder = groups[-2] + groups[-1]
            groups[-2], groups[-1] = remainder[:-4], remainder[-4:]
        sheets.extend(
            Sheet(cycle, number, len(groups), group)
            for number, group in enumerate(groups, 1)
        )
    assert len(cards) == 43
    assert sum(len(sheet.cards) for sheet in sheets) == len(cards)
    return sheets


def tile_rect(index: int) -> tuple[float, float, float, float]:
    left = X + index % COLUMNS * CARD_W
    top = Y + index // COLUMNS * CARD_H
    return left, top, left + CARD_W, top + CARD_H


def line(canvas: Canvas, x1: float, y1: float, x2: float, y2: float) -> None:
    canvas.line(x1 * mm, (A4_H - y1) * mm, x2 * mm, (A4_H - y2) * mm)


def trim_marks(canvas: Canvas, count: int) -> None:
    occupied = [tile_rect(index) for index in range(count)]
    horizontal = set()
    vertical = set()
    for left, top, right, bottom in occupied:
        for y in (top, bottom):
            horizontal.update(
                ((y, left - 3.5, left - 0.4), (y, right + 0.4, right + 3.5))
            )
        for x in (left, right):
            vertical.update(
                ((x, top - 3, top - 0.4), (x, bottom + 0.4, bottom + 3))
            )
    canvas.setLineWidth(0.25)
    canvas.setStrokeColor(HexColor("#666666"))
    for y, start, end in sorted(horizontal):
        if not any(
            top <= y <= bottom and start < right and end > left
            for left, top, right, bottom in occupied
        ):
            line(canvas, start, y, end, y)
    for x, start, end in sorted(vertical):
        if not any(
            left <= x <= right and start < bottom and end > top
            for left, top, right, bottom in occupied
        ):
            line(canvas, x, start, x, end)


def register_fonts() -> None:
    fonts = Path("C:/Windows/Fonts")
    pdfmetrics.registerFont(
        TTFont("YaHei", str(fonts / "msyh.ttc"), subfontIndex=0)
    )
    pdfmetrics.registerFont(
        TTFont("YaHei Bold", str(fonts / "msyhbd.ttc"), subfontIndex=0)
    )


def build(path: Path, sheets: list[Sheet]) -> None:
    rl_config.useA85 = 0
    register_fonts()
    canvas = Canvas(
        str(path), pagesize=(A4_W * mm, A4_H * mm), pageCompression=1
    )
    canvas.setTitle("C4-C5 线索卡中文贴条")
    canvas.setAuthor("ATO Assistant")
    canvas.setSubject(
        "41 × 63 mm · A4 实际大小 · 卡面与网页共用同一 Canvas 渲染器"
    )
    canvas.setViewerPreference("PrintScaling", "None")

    for page, sheet in enumerate(sheets, 1):
        cycle = sheet.cycle.upper()
        if sheet.number == 1:
            canvas.bookmarkPage(cycle)
            canvas.addOutlineEntry(f"{cycle} 线索卡", cycle)
        canvas.setFillColor(HexColor("#161616"))
        canvas.setFont("YaHei Bold", 15)
        canvas.drawCentredString(
            105 * mm, 287 * mm, f"{cycle} 线索卡中文贴条"
        )
        canvas.setFont("YaHei", 8.4)
        canvas.drawCentredString(
            105 * mm,
            281.5 * mm,
            f"{sheet.number}/{sheet.total}  ·  "
            "花纹牌保留完整卡面，仅添加中文卡名  ·  "
            "41 × 63 mm  ·  实际大小（100%）",
        )
        for index, card in enumerate(sheet.cards):
            left, _, _, bottom = tile_rect(index)
            canvas.drawImage(
                ImageReader(str(card.image)),
                left * mm,
                (A4_H - bottom) * mm,
                CARD_W * mm,
                CARD_H * mm,
            )
            canvas.setStrokeColor(HexColor("#777d78"))
            canvas.setLineWidth(0.2)
            canvas.rect(
                left * mm,
                (A4_H - bottom) * mm,
                CARD_W * mm,
                CARD_H * mm,
                fill=0,
                stroke=1,
            )
        trim_marks(canvas, len(sheet.cards))
        canvas.setFont("YaHei", 7.6)
        canvas.drawCentredString(
            105 * mm,
            10.5 * mm,
            "沿裁切线裁成 41 × 63 mm；花纹牌保留完整卡面，仅添加中文卡名。",
        )
        line(canvas, X, 291, X + 50, 291)
        line(canvas, X, 290, X, 292)
        line(canvas, X + 50, 290, X + 50, 292)
        canvas.setFont("YaHei", 8)
        canvas.drawString((X + 53) * mm, 5.5 * mm, "50 mm 校准线")
        canvas.drawRightString(
            (A4_W - X) * mm, 5.5 * mm, f"{page:02d} / {len(sheets):02d}"
        )
        canvas.showPage()
    canvas.save()


def make_preview(page_images: list[Path]) -> None:
    thumbnail_width = 330
    gap = 18
    margin = 24
    title_height = 46
    font_path = Path("C:/Windows/Fonts/msyhbd.ttc")
    title_font = ImageFont.truetype(str(font_path), 18, index=0)
    page_font = ImageFont.truetype(str(font_path), 12, index=0)
    previews = []
    for number, image_path in enumerate(page_images, 1):
        with Image.open(image_path) as opened:
            image = opened.convert("RGB")
            height = round(image.height * thumbnail_width / image.width)
            previews.append(
                (
                    number,
                    image.resize(
                        (thumbnail_width, height), Image.Resampling.LANCZOS
                    ),
                )
            )
    height = max(image.height for _, image in previews)
    width = margin * 2 + len(previews) * thumbnail_width + (len(previews) - 1) * gap
    output = Image.new("RGB", (width, title_height + height + margin), "#e8ece9")
    draw = ImageDraw.Draw(output)
    draw.text(
        (margin, 13),
        "C4-C5 线索卡中文贴条 · 花纹牌完整卡面，仅添加中文卡名",
        fill="#1c2621",
        font=title_font,
    )
    for index, (number, image) in enumerate(previews):
        left = margin + index * (thumbnail_width + gap)
        output.paste(image, (left, title_height))
        draw.rectangle(
            (
                left,
                title_height,
                left + image.width - 1,
                title_height + image.height - 1,
            ),
            outline="#aeb8b2",
            width=1,
        )
        draw.text(
            (left + 5, title_height + 6),
            f"P{number}",
            fill="#5a655f",
            font=page_font,
        )
    output.save(PREVIEW, quality=95)


def verify(path: Path, sheets: list[Sheet]) -> list[Path]:
    proof = WORK / "proof"
    proof.mkdir(parents=True, exist_ok=True)
    rendered = []
    checked_images = 0
    with fitz.open(path) as doc:
        assert len(doc) == len(sheets) == 3
        assert doc.xref_get_key(
            doc.pdf_catalog(), "ViewerPreferences/PrintScaling"
        ) == ("name", "/None")
        assert [entry[2] for entry in doc.get_toc()] == [1, 3]
        for number, (page, sheet) in enumerate(zip(doc, sheets, strict=True), 1):
            assert abs(page.rect.width / mm - A4_W) < 0.001
            assert abs(page.rect.height / mm - A4_H) < 0.001
            text = page.get_text()
            assert "实际大小（100%）" in text
            assert "50 mm 校准线" in text
            assert "41 × 63 mm" in text
            assert "花纹牌保留完整卡面，仅添加中文卡名" in text
            images = [
                image
                for image in page.get_image_info(xrefs=True)
                if image["bbox"][2] - image["bbox"][0] > 100
            ]
            assert len(images) == len(sheet.cards), (number, len(images))
            for index, (image, card) in enumerate(
                zip(images, sheet.cards, strict=True)
            ):
                expected = [point * mm for point in tile_rect(index)]
                assert max(
                    abs(a - b) for a, b in zip(image["bbox"], expected)
                ) < 0.01, (number, card.code)
                pixels = fitz.Pixmap(doc, image["xref"])
                embedded = Image.frombytes(
                    "RGB", (pixels.width, pixels.height), pixels.samples
                )
                with Image.open(card.image) as source:
                    assert embedded.tobytes() == source.convert("RGB").tobytes(), card.code
                checked_images += 1

            target = proof / f"page-{number:02d}.png"
            page.get_pixmap(dpi=180, alpha=False).save(target)
            rendered.append(target)
        assert checked_images == 43
    make_preview(rendered)
    return rendered


def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    cards = load_cards()
    sheets = plan(cards)
    candidate = WORK / "C4-C5-clue-stickers.pdf"
    build(candidate, sheets)
    verify(candidate, sheets)
    candidate.replace(OUTPUT)
    print(
        f"{OUTPUT.name}: {len(cards)} browser-rendered plates, "
        f"{len(sheets)} A4 pages, {OUTPUT.stat().st_size / (1024 * 1024):.1f} MiB"
    )
    print(f"Preview: {PREVIEW}")


if __name__ == "__main__":
    main()
