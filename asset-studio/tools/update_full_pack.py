#!/usr/bin/env python3
"""Rebuild a complete .atopack from a prior full pack and project overlays.

混合媒体素材（``story/assets/mixed-media/``）：按「工程覆盖目录 → 素材库副本 → 底包成员」
的顺序取 ``mapping.js`` 与 ``images/c1..c5/*.png|.svg``。这三处都没有就不写
``mixedMediaFiles`` 段，并在 stdout 明确提示——**这是已知缺口，不会静默漏**：需要这条段
的包请先用素材库导入一份带该段的 .atopack（``--bgm-library`` 指向该素材库）再重跑。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import os
import sys
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath


PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT))

from app.bgm_resources import add_to_archive as add_bgm_to_archive  # noqa: E402
from app.bgm_resources import allowed_target as is_bgm_target  # noqa: E402
from app.icon_resources import add_to_archive as add_icon_to_archive  # noqa: E402
from app.cryptic_resources import add_to_archive as add_cryptic_to_archive  # noqa: E402
from app.clue_resources import add_to_archive as add_clue_to_archive  # noqa: E402
from app.cryptic_resources import allowed_target as is_cryptic_target  # noqa: E402
from app.mixed_media_resources import add_to_archive as add_mixed_media_to_archive  # noqa: E402
from app.official_resources import add_to_archive
from app.official_assets import resolve as resolve_official_asset  # noqa: E402
from app.fixed_catalog import fixed_catalog_payload  # noqa: E402
from app.packages import PACKAGE_VERSION, safe_member  # noqa: E402
from app.story_extras import entity_index_javascript, parse_entity_index  # noqa: E402


CHUNK = 4 * 1024 * 1024


def copy_stream(source, destination, digest) -> None:
    while chunk := source.read(CHUNK):
        digest.update(chunk)
        destination.write(chunk)


from app.map_resources import collect as collect_map_files, covered_targets as covered_map_targets
from app.map_resources import add_to_archive as add_map_to_archive, copy_from_archive as copy_map_from_archive


def update_full_pack(
    base_pack: Path, destination: Path, overlay_root: Path,
    bgm_library: Path | None = None, include_official_scans: bool = False,
    include_cryptic: bool = True, include_mixed_media: bool = True,
    include_clues: bool = True,
) -> dict:
    if base_pack == destination:
        raise ValueError("输出资料包不能覆盖输入资料包")
    if destination.exists():
        raise FileExistsError(f"输出资料包已存在：{destination}")

    fixed = fixed_catalog_payload()
    items = [{**item, "faces": {face: target for face, target in item["faces"].items()
                              if not is_cryptic_target(target)}} for item in fixed["items"]]
    items = [item for item in items if item["faces"]]
    faces = [
        (item, face, target)
        for item in items
        for face, target in item["faces"].items()
        # BGM 音频由使用者自备，随资料包的 bgmFiles 段分发，不参与固定素材包。
        if not is_bgm_target(target)
    ]
    map_files = collect_map_files(overlay_root, bgm_library, targets=[target for _, _, target in faces])
    destination.parent.mkdir(parents=True, exist_ok=True)
    partial = destination.with_suffix(destination.suffix + ".partial")
    partial.unlink(missing_ok=True)

    assets = []
    overlay_count = 0
    official_asset_count = 0
    reused_count = 0
    bgm_count = 0
    icon_count = 0
    cryptic_count = 0
    clue_count = 0
    mixed_media_count = 0
    try:
        with zipfile.ZipFile(base_pack) as source_zip:
            source_manifest = json.loads(source_zip.read("manifest.json").decode("utf-8"))
            if source_manifest.get("format") != "ato-asset-pack":
                raise ValueError("输入文件不是有效的 ATO 素材包")
            if int(source_manifest.get("version", 0)) > PACKAGE_VERSION:
                raise ValueError("输入素材包版本高于当前工具支持的版本")
            map_coverage = map_files or [(entry['target'], Path()) for entry in source_manifest.get('mapFiles', [])]
            covered_maps = covered_map_targets(map_coverage, [target for _, _, target in faces])
            faces = [(item, face, target) for item, face, target in faces if target not in covered_maps]

            old_assets = {
                (asset["itemId"], asset["face"]): asset
                for asset in source_manifest.get("assets", [])
            }
            with zipfile.ZipFile(
                partial, "w", compression=zipfile.ZIP_STORED, allowZip64=True
            ) as output_zip:
                written_members: dict[str, str] = {}
                for index, (item, face, target) in enumerate(faces, 1):
                    # Keep the resource tree and filename from the catalog.
                    member = str(safe_member(target))
                    overlay, official_override = resolve_official_asset(
                        overlay_root, target,
                        overlay_root / Path(*PurePosixPath(target).parts),
                    )
                    old_asset = old_assets.get((item["id"], face))
                    digest = hashlib.sha256()

                    if official_override:
                        official_asset_count += 1
                    if overlay.is_file():
                        source = overlay.open("rb")
                        overlay_count += 1
                    elif old_asset:
                        source = source_zip.open(old_asset["member"])
                        reused_count += 1
                    else:
                        raise ValueError(
                            f"新增资源缺少本地文件，旧包也无可复用内容：{target}"
                        )

                    previous_hash = written_members.get(member)
                    if previous_hash is None:
                        with source, output_zip.open(member, "w", force_zip64=True) as output:
                            copy_stream(source, output, digest)
                    else:
                        # Every card keeps its manifest relation, while a shared
                        # back has one physical member. Check older per-card
                        # sources before reusing it so conflicting backs fail.
                        with source:
                            while chunk := source.read(CHUNK):
                                digest.update(chunk)
                    sha256 = digest.hexdigest()
                    if not overlay.is_file() and old_asset and sha256 != old_asset["sha256"]:
                        raise ValueError(f"旧包资源哈希不匹配：{old_asset['member']}")
                    if previous_hash is not None and previous_hash != sha256:
                        raise ValueError(f"清单资源路径冲突：{member}")
                    written_members[member] = sha256
                    assets.append({
                        "itemId": item["id"],
                        "face": face,
                        "sha256": sha256,
                        "member": member,
                        "mimeType": mimetypes.guess_type(target)[0] or "application/octet-stream",
                        "originalName": PurePosixPath(target).name,
                    })
                    if index == 1 or index % 100 == 0 or index == len(faces):
                        print(f"图片 {index}/{len(faces)}", flush=True)

                for story_file in source_manifest.get("storyFiles", []):
                    member = story_file.get("member")
                    if member:
                        with source_zip.open(member) as source, output_zip.open(
                            member, "w", force_zip64=True
                        ) as output:
                            digest = hashlib.sha256()
                            copy_stream(source, output, digest)
                        if digest.hexdigest() != story_file.get("sha256"):
                            raise ValueError(f"故事附加文件哈希不匹配：{member}")

                manifest_items = [
                    {**item, "source_version": fixed["source"]["catalog_version"]}
                    for item in items
                ]
                manifest = {
                    "format": "ato-asset-pack",
                    "version": 2,
                    "createdAt": datetime.now(timezone.utc).isoformat(),
                    "catalogSource": fixed["source"],
                    "items": manifest_items,
                    "assets": assets,
                    "stories": source_manifest.get("stories", {"books": []}),
                    "storyFiles": source_manifest.get("storyFiles", []),
                    "progress": source_manifest.get("progress", {}),
                    "retiredItems": source_manifest.get("retiredItems", []),
                    "build": {
                        **source_manifest.get("build", {}),
                        "kind": "full-resource-pack",
                        "updatedFrom": base_pack.name,
                        "correctedProjectOverlay": True,
                        # 民间版资源包默认丢掉旧包里的官方版故事书截图；显式要求时保留。
                        "officialScans": include_official_scans,
                    },
                }
                # Use the current fan-only dataset rather than carrying an old
                # combined official/fan dataset forward from the base pack.
                story_overlay = overlay_root / "story/data/storybook-data.js"
                if story_overlay.is_file():
                    from tools.build_full_pack import parse_story
                    manifest["stories"] = parse_story(story_overlay.read_bytes())
                # Materialize story/data files so the pack can reconstruct the
                # project directly, even when the base pack only stored stories
                # inside manifest.json.
                story_payload = manifest.get("stories", {"books": []})
                storybook_text = "window.STORYBOOK_DATA = " + json.dumps(
                    story_payload, ensure_ascii=False, separators=(",", ":")
                ) + ";\n"
                output_zip.writestr("story/data/storybook-data.js", storybook_text)
                entity_raw = source_zip.read("story/entity-index.json")
                entity = parse_entity_index(entity_raw, Path("story/entity-index.json"))
                output_zip.writestr("story/data/entity-index.json", entity.json_bytes)
                output_zip.writestr("story/data/entity-index.js", entity_index_javascript(entity))
                add_to_archive(
                    output_zip, manifest, overlay_root, source_zip, source_manifest,
                    include_scans=include_official_scans,
                )
                # 主控台 BGM：音频由使用者自备，随 bgmFiles 段分发（根目录没有音频时
                # 退回素材库里的副本）。BGM 不参与上面的固定素材遍历，见文件开头的过滤。
                bgm_count = add_bgm_to_archive(
                    output_zip, manifest, overlay_root, fallback_library=bgm_library
                )
                # 主控台界面图标：同样是本地私有的字形，随 iconFiles 段分发。
                icon_count = add_icon_to_archive(
                    output_zip, manifest, overlay_root, fallback_library=bgm_library
                )
                # 密语字形（巴别语／塞壬语）：同样是本地私有素材，随 crypticFiles 段分发。
                if include_cryptic:
                    cryptic_count = add_cryptic_to_archive(
                        output_zip, manifest, overlay_root, fallback_library=bgm_library
                    )
                # 线索卡：工程覆盖目录 → 素材库 → 底包已有的那份，随 clueFiles 段分发。
                if include_clues:
                    clue_count = add_clue_to_archive(
                        output_zip, manifest, overlay_root, fallback_library=bgm_library,
                        fallback_archive=source_zip,
                    )
                # 混合媒体（私有映射表 + 书籍裁图）：先工程覆盖目录，再素材库副本，
                # 最后看底包里有没有（底包可能是带 mixedMediaFiles 段的资料包）。
                if include_mixed_media:
                    mixed_media_count = add_mixed_media_to_archive(
                        output_zip, manifest, overlay_root, fallback_library=bgm_library,
                        fallback_archive=source_zip,
                    )
                    if not mixed_media_count:
                        # 已知缺口：三处来源都没有这条段，明确说出来而不是静默漏掉。
                        print(
                            "提示：工程覆盖目录、素材库与底包里都没有混合媒体素材，"
                            "本包不含 mixedMediaFiles 段；需要时先用素材库导入带该段的 .atopack 再重跑。",
                            flush=True,
                        )
                if map_files:
                    add_map_to_archive(output_zip, manifest, files=map_files)
                else:
                    copy_map_from_archive(source_zip, output_zip, source_manifest, manifest)
                manifest.setdefault("build", {})["audioIncluded"] = bool(bgm_count)
                manifest["build"]["iconsIncluded"] = bool(icon_count)
                manifest["build"]["crypticIncluded"] = bool(cryptic_count)
                manifest["build"]["cluesIncluded"] = bool(clue_count)
                manifest["build"]["mixedMediaIncluded"] = bool(mixed_media_count)
                output_zip.writestr(
                    "manifest.json",
                    json.dumps(manifest, ensure_ascii=False, separators=(",", ":")),
                )
        # Windows Defender/indexers may briefly hold a newly-closed ZIP.
        # Retry the atomic rename instead of deleting a fully built package.
        last_error = None
        for attempt in range(12):
            try:
                os.replace(partial, destination)
                last_error = None
                break
            except PermissionError as error:
                last_error = error
                time.sleep(2)
        if last_error is not None:
            raise last_error
    except Exception:
        # Preserve completed/partially completed output for recovery and
        # diagnostics when the filesystem refuses the final rename.
        raise

    return {
        "path": str(destination),
        "items": len(items),
        "assets": len(assets),
        "overlay_assets": overlay_count,
        "official_assets": official_asset_count,
        "reused_assets": reused_count,
        "official_files": len(manifest.get("resourceFiles", [])),
        "bgm_files": bgm_count,
        "icon_files": icon_count,
        "cryptic_files": cryptic_count,
        "clue_files": clue_count,
        "mixed_media_files": mixed_media_count,
        "bytes": destination.stat().st_size,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("base_pack", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument(
        "--overlay-root", type=Path, required=True,
        help="修正版 ATO_assistant 根目录；其中 official-assets/ 官中图片优先级最高",
    )
    parser.add_argument(
        "--bgm-library",
        type=Path,
        help="工程目录里没有音频 / 界面图标 / 密语字形 / 混合媒体素材时，从这里（素材库目录）读取已导入的副本",
    )
    parser.add_argument(
        "--include-official-scans",
        action="store_true",
        help="构建官方版资料包：保留旧包/本地目录里的官方版故事书截图"
             "（story/data/ato-storybook-key-scans/*，后缀 .jpg/.jpeg/.png/.webp 均可，不限大小写）。"
             "默认不打包截图，只带官方故事书正文数据。",
    )
    parser.add_argument("--no-cryptic", action="store_true", help="不带密语字形")
    parser.add_argument("--no-clues", action="store_true", help="不带线索卡（assets/clues/c[1-5]/*.png）")
    parser.add_argument(
        "--no-mixed-media", action="store_true",
        help="不带混合媒体素材（story/assets/mixed-media/ 下的映射表与裁图）",
    )
    args = parser.parse_args()
    result = update_full_pack(
        args.base_pack.expanduser().resolve(),
        args.destination.expanduser().resolve(),
        args.overlay_root.expanduser().resolve(),
        args.bgm_library.expanduser().resolve() if args.bgm_library else None,
        args.include_official_scans,
        not args.no_cryptic,
        not args.no_mixed_media,
        not args.no_clues,
    )
    print(json.dumps(result, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
