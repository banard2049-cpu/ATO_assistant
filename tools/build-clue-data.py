#!/usr/bin/env python3
"""Build assets/clues/clue-data.js from the hand-maintained clue tables.

Inputs (do not edit by hand):
  assets/clues/manifest.json         — 115 cards, front/back paths, back label
  assets/clues/clue-groups.json      — 35 acquisition groups (kind / codes / trigger)
  assets/clues/clue-card-effects.json — reviewed per-card triggers and exceptions

Output:
  assets/clues/clue-data.js      — window.ATO_CLUE_DATA used by index.html

Derived fields:
  gateTrack / gateStep  parsed from the group source ("故事卡 2A", "灾祸卡 2B"…),
                        so the console shows the random/deck button only after the
                        story or doom track reaches that face.
  minProgress           parsed from the trigger ("在第 2 枚进度…", "3+ W 指示物"),
                        matching the printed condition on top of the step gate.
  repeat                true only for c5 3A ("Gain another, random Story 3A Clue"),
                        which can be rolled more than once.

Usage: python tools/build-clue-data.py
"""
from __future__ import annotations

import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLUES = ROOT / "assets" / "clues"

KIND_CN = {
    "story_gain": "剧情指定获得",
    "story_random": "剧情随机抽取",
    "story_deck": "组成牌堆",
    "story_pick": "剧情·按板块择一获得",
    "cipher": "密文卡",
    "special": "特殊 / 常驻",
    "aside": "备用·放在一边",
}
ACTION = {
    "story_gain": "direct",
    "cipher": "direct",
    "special": "direct",
    "story_random": "random",
    "story_deck": "deck",
    "story_pick": "tile",
    "aside": "aside",
}

EFFECT_TRIGGER_CN = {
    "onDraw": "抽到/揭示",
    "onDiscard": "被弃置",
    "onGain": "获得时",
    "onDismiss": "遣散时",
    "onResolve": "结算时",
    "onBoardReveal": "板块揭示",
    "onSearch": "搜索时",
    "onMap": "指定板块",
    "passive": "持有期间",
    "modeRule": "模式规则",
    "none": "无额外效果",
}


def parse_gate(group: dict) -> tuple[str | None, str | None]:
    source = group.get("source") or ""
    match = re.search(r"(故事卡|灾祸卡)\s*(\d+)\s*([AB]{1,2})", source)
    if not match:
        return None, None
    track = "doom" if match.group(1) == "灾祸卡" else "story"
    return track, match.group(2) + match.group(3)[0]


def parse_min_progress(group: dict) -> int:
    text = " ".join(filter(None, [group.get("trigger"), group.get("condition")]))
    match = re.search(r"第\s*(\d+)\s*枚\s*(?:进度|进展)", text)
    if match:
        return int(match.group(1))
    # 按板块择一首张发生在段落触发时，不能把后续“3+ W 再随机一张”误当成首张门槛。
    if group.get("kind") == "story_pick":
        return 0
    match = re.search(r"(\d+)\s*\+\s*(?:W|➤)", text)
    if match:
        return int(match.group(1))
    return 0


def main() -> None:
    manifest = json.loads((CLUES / "manifest.json").read_text(encoding="utf-8"))
    groups_in = json.loads((CLUES / "clue-groups.json").read_text(encoding="utf-8"))
    effects_doc = json.loads((CLUES / "clue-card-effects.json").read_text(encoding="utf-8"))
    names = json.loads((CLUES / "clue-names.json").read_text(encoding="utf-8"))
    paragraphs = json.loads((CLUES / "clue-paragraphs.json").read_text(encoding="utf-8"))
    card_effects = effects_doc.get("cards") or {}
    manifest_codes = {card["code"] for card in manifest}
    manifest_by_code = {card["code"]: card for card in manifest}
    unknown_effect_codes = sorted(set(card_effects) - manifest_codes)
    if unknown_effect_codes:
        raise ValueError("card effect table contains unknown cards: " + ", ".join(unknown_effect_codes))

    # 段落 → 卡／组：卡片带上自己的段落号，组也带，控制台搜索时按段落反查。
    card_paragraphs: dict[str, list[str]] = {}
    group_paragraphs: dict[str, list[str]] = {}
    for cycle, entries in paragraphs.items():
        if cycle.startswith("_"):
            continue
        for number, entry in entries.items():
            for code in entry.get("cards") or []:
                card_paragraphs.setdefault(code, []).append(number)
            if entry.get("group"):
                group_paragraphs.setdefault(entry["group"], []).append(number)

    code_to_group: dict[str, str] = {}
    groups = []
    groups_by_id: dict[str, dict] = {}
    for index, group in enumerate(groups_in):
        group_id = f"{group['cycle']}-{index}"
        track, step = parse_gate(group)
        kind = group["kind"]
        groups.append(
            {
                "id": group_id,
                "cycle": group["cycle"],
                "label": group["back_label"],
                "kind": kind,
                "kindLabel": KIND_CN[kind],
                "action": ACTION[kind],
                "gateTrack": track,
                "gateStep": step,
                "minProgress": parse_min_progress(group),
                "repeat": kind == "story_random" and "another" in (group.get("trigger") or "").lower(),
                "codes": group["codes"],
                "source": group["source"],
                "trigger": group["trigger"],
                "usage": group["usage"],
                "paragraphs": group_paragraphs.get(group_id, []),
            }
        )
        # 按板块择一：段落 0577 要求「看当前地图板块取对应那一张」，'
        # 面板据此列出板块按钮，而不是洗牌堆。
        if group.get("tilePicks"):
            groups[-1]["tilePicks"] = group["tilePicks"]
        # 牌堆构建规则（先放一边/先随机抽/先不看移除/初始抽牌/2 选 1…）
        if group.get("rule"):
            groups[-1]["rule"] = group["rule"]
        groups_by_id[group_id] = groups[-1]
        for code in group["codes"]:
            code_to_group.setdefault(code, group_id)

    cards = []
    for card in manifest:
        label = names.get(card["code"]) or {}
        group_id = code_to_group.get(card["code"], "")
        group = groups_by_id.get(group_id)
        effect = card_effects.get(card["code"])
        rule = group.get("rule") if group else {}
        resolution = (
            (effect or {}).get("text")
            or (rule or {}).get("settle")
            or (group or {}).get("usage")
            or "按卡面结算。"
        )
        cards.append(
            {
                "code": card["code"],
                "cycle": card["cycle"],
                "front": "./assets/clues/" + card["front"],
                "back": "./assets/clues/" + card["back"],
                "backLabel": card.get("back_label") or "",
                "name": {"cn": label.get("cn") or "", "en": label.get("en") or ""},
                "groupId": group_id,
                "acquisition": card.get("acquisition") or "",
                "acquisitionCn": card.get("acquisition_cn") or "",
                "paragraphs": card_paragraphs.get(card["code"], []),
                "resolution": resolution,
                **({"effect": effect} if effect else {}),
            }
        )

    payload = {
        "generatedFrom": "assets/clues/manifest.json + clue-groups.json + clue-card-effects.json + clue-names.json + clue-paragraphs.json",
        "note": "线索卡正面/背面已裁切到 assets/clues/<cycle>/；gateStep/minProgress 由分组来源与触发文本推导；effect/resolution 来自逐卡卡面核对。",
        "cards": cards,
        "groups": groups,
    }
    text = "/* 自动生成：线索卡数据（勿手改；改 manifest.json / clue-groups.json 后运行 tools/build-clue-data.py）。 */\n"
    text += "window.ATO_CLUE_DATA = " + json.dumps(payload, ensure_ascii=False, indent=1) + ";\n"
    (CLUES / "clue-data.js").write_text(text, encoding="utf-8")

    with (CLUES / "clue-acquisition.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow([
            "循环", "编号", "卡背标注", "组ID", "获得方式", "动作",
            "引入来源", "条件与时机", "单卡触发", "单卡效果/结算",
            "组级结算/牌堆去向", "正面文件", "卡背文件",
        ])
        for card in cards:
            source = manifest_by_code[card["code"]]
            group = groups_by_id.get(card["groupId"], {})
            effect = card.get("effect") or {}
            rule = group.get("rule") or {}
            writer.writerow([
                card["cycle"].upper(),
                card["code"],
                card["backLabel"],
                card["groupId"],
                group.get("kindLabel", card["acquisitionCn"]),
                group.get("action", ""),
                group.get("source", ""),
                "｜".join(filter(None, [group.get("trigger"), rule.get("scope")])),
                EFFECT_TRIGGER_CN.get(effect.get("trigger"), "默认组规则"),
                card["resolution"],
                "｜".join(filter(None, [rule.get("settle"), effect.get("addToDeck") and f"加入牌堆 {effect['addToDeck']}"])),
                source["front"],
                source["back"],
            ])
    print(f"wrote {CLUES / 'clue-data.js'} — {len(cards)} cards, {len(groups)} groups")


if __name__ == "__main__":
    main()
