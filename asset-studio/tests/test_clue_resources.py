"""线索卡走资料包通道：导出写 clueFiles、导入进素材库、安装落回 assets/clues/c[1-5]/。

运行（在 asset-studio 目录下）：python -m unittest tests.test_clue_resources -v

和 test_icon_resources.py / test_cryptic_resources.py 同一套路：这批卡图是从原书扫描件
裁切出来的版权素材，不进版本库（.gitignore 的 /assets/* 与 *.png），只能随 .atopack
分发。所以这里盯住五件事——收集器只认 c1..c5 下的规范 PNG、导出/导入/安装的往返、
打成包后版本号不变（附加字段）、打包器与安装侧确实放行 assets/clues/ 下的 PNG，
以及「更新完整资料包」时底包已有的线索卡不会被这次更新丢掉。
"""
from __future__ import annotations

import hashlib
import json
import shutil
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from app.clue_resources import LIBRARY as CLUE_LIBRARY
from app.clue_resources import allowed_target, checked_bytes, collect
from app.db import Database
from app.installer import apply_install, install_plan, installable_relative
from app.packages import export_compat, export_package, import_package, inspect_package
from tools.build_fan_pack import Reporter
from tools.build_fan_pack import build as build_fan_pack
from tools.update_full_pack import update_full_pack

ROOT = Path(__file__).resolve().parents[1]
SCRATCH = ROOT / ".local" / "tests" / "clue-resources"

PNG_FRONT = b"\x89PNG\r\n\x1a\n" + b"clue-front" * 8
PNG_BACK = b"\x89PNG\r\n\x1a\n" + b"clue-back" * 8


class ClueResourceTests(unittest.TestCase):
    def setUp(self) -> None:
        shutil.rmtree(SCRATCH, ignore_errors=True)
        source = SCRATCH / "ato"
        c1 = source / "assets" / "clues" / "c1"
        c5 = source / "assets" / "clues" / "c5"
        c1.mkdir(parents=True)
        c5.mkdir(parents=True)
        self.source = source
        (source / "index.html").touch()
        (c1 / "c1-AC0053.png").write_bytes(PNG_FRONT)
        (c1 / "c1-AC0053-back.png").write_bytes(PNG_BACK)
        (c5 / "c5-EC3210.png").write_bytes(PNG_FRONT)
        # 程序数据与不合规的名字应该被忽略，而不是让整包导出失败。
        (source / "assets" / "clues" / "clue-data.js").write_text("window.ATO_CLUE_DATA={};\n", encoding="utf-8")
        (source / "assets" / "clues" / "clue-groups.json").write_text("{}\n", encoding="utf-8")
        # 目录名与文件名前缀不一致、循环目录越界、后缀大写、非图片文件：一律不收。
        (c1 / "c2-AC0053.png").write_bytes(PNG_FRONT)
        (c1 / "c1-AC0053.PNG").write_bytes(PNG_FRONT)
        (c1 / "notes.txt").write_text("note\n", encoding="utf-8")
        (source / "assets" / "clues" / "c6").mkdir()
        (source / "assets" / "clues" / "c6" / "c6-AC0053.png").write_bytes(PNG_FRONT)
        self.library = SCRATCH / "library"
        self.library.mkdir()
        self.db = Database(self.library / "db.sqlite")
        self.pack = SCRATCH / "clues.atopack"

    def tearDown(self) -> None:
        shutil.rmtree(SCRATCH, ignore_errors=True)

    def test_collect_only_cycle_pngs(self) -> None:
        targets = [target for target, _ in collect(self.source)]
        self.assertEqual(
            [
                "assets/clues/c1/c1-AC0053-back.png",
                "assets/clues/c1/c1-AC0053.png",
                "assets/clues/c5/c5-EC3210.png",
            ],
            targets,
        )
        for rejected in (
            "assets/clues/c1/c2-AC0053.png",
            "assets/clues/c6/c6-AC0053.png",
            "assets/clues/c1/c1-AC0053.PNG",
            "assets/clues/clue-data.js",
            "assets/clues/manifest.json",
            "assets/other/c1/c1-AC0053.png",
        ):
            self.assertFalse(allowed_target(rejected), rejected)

    def test_export_applies_official_clues_only_when_enabled(self) -> None:
        front = "assets/clues/c1/c1-AC0053.png"
        back = "assets/clues/c1/c1-AC0053-back.png"
        official = self.source / "official-assets" / front
        official.parent.mkdir(parents=True)
        official_bytes = PNG_FRONT + b"official"
        official.write_bytes(official_bytes)

        for enabled in (False, True):
            with self.subTest(official_assets=enabled):
                export_package(self.db, self.library, self.pack, {"official_assets": enabled},
                               ato_root=self.source)
                with zipfile.ZipFile(self.pack) as archive:
                    manifest = json.loads(archive.read("manifest.json"))
                    files = {item["target"]: checked_bytes(archive, item) for item in manifest["clueFiles"]}
                    self.assertEqual(3, len(files))
                    self.assertEqual(official_bytes if enabled else PNG_FRONT, files[front])
                    self.assertEqual(PNG_BACK, files[back])

    def test_export_inspect_import_install_roundtrip(self) -> None:
        without = SCRATCH / "without-clues.atopack"
        export_package(self.db, self.library, without, {"include_clues": False}, ato_root=self.source)
        export_package(self.db, self.library, self.pack, ato_root=self.source)
        result = inspect_package(self.db, self.pack)
        self.assertEqual(3, result["clue_files"])
        # clueFiles 是附加字段，不改变资料包版本号，老读取方会直接忽略。
        versions = []
        for path in (without, self.pack):
            with zipfile.ZipFile(path) as archive:
                versions.append(json.loads(archive.read("manifest.json").decode("utf-8"))["version"])
        self.assertEqual(versions[0], versions[1])

        with zipfile.ZipFile(self.pack) as archive:
            names = set(archive.namelist())
            self.assertIn("assets/clues/c1/c1-AC0053.png", names)
            self.assertNotIn("assets/clues/clue-data.js", names)
            self.assertNotIn("assets/clues/c1/c2-AC0053.png", names)
            self.assertNotIn("assets/clues/c6/c6-AC0053.png", names)
            record = result["manifest"]["clueFiles"][0]
            with self.assertRaises(ValueError):
                checked_bytes(archive, {**record, "sha256": "0" * 64})
            with self.assertRaises(ValueError):
                checked_bytes(archive, {**record, "bytes": record["bytes"] + 1})
            with self.assertRaises(ValueError):
                checked_bytes(archive, {**record, "target": "assets/clues/../evil.png"})
            with self.assertRaises(ValueError):
                checked_bytes(archive, {**record, "member": "assets/clues/c1/other.png"})

        imported = import_package(self.db, self.library, self.pack)
        self.assertEqual(3, imported["clue_imported"])
        stored = self.library / CLUE_LIBRARY / "assets" / "clues" / "c1" / "c1-AC0053-back.png"
        self.assertEqual(PNG_BACK, stored.read_bytes())

        installed = SCRATCH / "installed"
        installed.mkdir()
        (installed / "index.html").touch()
        for folder in ("aibp", "map", "story"):
            (installed / folder).mkdir()
        plan = install_plan(self.db, self.library, installed)
        entries = [entry for entry in plan["files"] if entry["item_id"] == "clues"]
        self.assertEqual(3, len(entries))
        self.assertTrue(all(entry["direct_copy"] for entry in entries))
        self.assertTrue(all(entry["status"] == "add" for entry in entries))
        apply_install(self.db, self.library, installed, [])
        self.assertEqual(PNG_FRONT, (installed / "assets" / "clues" / "c5" / "c5-EC3210.png").read_bytes())
        self.assertEqual(PNG_BACK, (installed / "assets" / "clues" / "c1" / "c1-AC0053-back.png").read_bytes())
        # 安装只落卡图，不碰同目录的程序数据。
        self.assertFalse((installed / "assets" / "clues" / "clue-data.js").exists())

        again = install_plan(self.db, self.library, installed)
        self.assertTrue(all(entry["status"] == "same" for entry in again["files"] if entry["item_id"] == "clues"))

    def test_reexport_without_root_uses_library_copy(self) -> None:
        export_package(self.db, self.library, self.pack, ato_root=self.source)
        import_package(self.db, self.library, self.pack)
        shutil.rmtree(self.source / "assets" / "clues" / "c5")  # 模拟只有素材库、工程里没图的机器
        second = SCRATCH / "second.atopack"
        export_package(self.db, self.library, second)
        with zipfile.ZipFile(second) as archive:
            self.assertEqual(PNG_FRONT, archive.read("assets/clues/c5/c5-EC3210.png"))

    def test_compat_export_keeps_clue_section(self) -> None:
        compat = SCRATCH / "compat.atopack"
        result = export_compat(self.db, self.library, compat, {
            "include_stories": False, "include_bgm": False, "include_icons": False,
            "include_cryptic": False, "include_mixed_media": False,
        }, ato_root=self.source)
        self.assertEqual(3, result["clue_files"])
        with zipfile.ZipFile(compat) as archive:
            self.assertIn("assets/clues/c1/c1-AC0053.png", archive.namelist())

    def test_installable_relative_allows_clue_targets(self) -> None:
        self.assertEqual(
            "assets/clues/c1/c1-AC0053.png",
            installable_relative("assets/clues/c1/c1-AC0053.png"),
        )

    def test_build_fan_pack_writes_clue_section(self) -> None:
        """命令行打包器：--no-clues 关掉，默认带上，且 clueFiles 只出现在专用段里。"""
        card = {
            "id": "common:card", "cycle": "common", "module": "决战版图",
            "subgroup": "战斗版图", "name": "决战版图", "number": "card",
            "sort_order": 1, "faces": {"front": "assets/cards/001.jpg"},
            "capture_required": True,
        }
        project = SCRATCH / "project"
        (project / "assets" / "cards").mkdir(parents=True)
        (project / "assets" / "clues" / "c1").mkdir(parents=True)
        (project / "assets" / "cards" / "001.jpg").write_bytes(b"card-bytes")
        (project / "assets" / "clues" / "c1" / "c1-AC0053.png").write_bytes(PNG_FRONT)
        (project / "assets" / "clues" / "clue-data.js").write_text("window.ATO_CLUE_DATA={};\n", encoding="utf-8")
        (project / "index.html").write_text("ATO", encoding="utf-8")

        catalog = {"source": {"catalog_version": "test-clues"}, "items": [card]}
        kwargs = {
            "ato_root": project, "library_path": None, "cycles": [], "modules": [],
            "complete_only": False, "include_story_data": False, "include_bgm": False,
            "include_icons": False, "include_cryptic": False, "include_mixed_media": False,
            "include_story_files": False, "official_story": False, "official_scans": False,
            "official_assets": False, "skip_missing": False, "force": True, "dry_run": False,
            "compression_name": "store", "verify_mode": "full", "verify_sample": 32,
            "reporter": Reporter(quiet=True),
        }
        for name, include, expected in (("with.atopack", True, 1), ("without.atopack", False, 0)):
            output = SCRATCH / name
            with patch("tools.build_fan_pack.fixed_catalog_payload", return_value=catalog):
                result = build_fan_pack(output=output, include_clues=include, **kwargs)
            self.assertEqual(expected, result.clue_files)
            with zipfile.ZipFile(output) as archive:
                manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
                if include:
                    self.assertEqual("assets/clues/c1/c1-AC0053.png", manifest["clueFiles"][0]["target"])
                    self.assertEqual(hashlib.sha256(PNG_FRONT).hexdigest(),
                                     manifest["clueFiles"][0]["sha256"])
                    self.assertEqual(PNG_FRONT, archive.read("assets/clues/c1/c1-AC0053.png"))
                    self.assertTrue(manifest["build"]["cluesIncluded"])
                    # 卡图只走 clueFiles 段，不重复登记进图片清单；程序数据不随包分发。
                    self.assertNotIn("assets/clues/c1/c1-AC0053.png",
                                     [asset["member"] for asset in manifest["assets"]])
                    self.assertNotIn("assets/clues/clue-data.js", archive.namelist())
                else:
                    self.assertNotIn("clueFiles", manifest)

    def test_update_full_pack_carries_clues(self) -> None:
        """重建完整资料包（update_full_pack）时，底包已有的线索卡不能被更新丢掉。"""
        card = {
            "id": "common:card", "cycle": "common", "module": "决战版图",
            "subgroup": "战斗版图", "name": "决战版图", "number": "card",
            "sort_order": 1, "faces": {"front": "assets/cards/001.jpg"},
            "capture_required": True,
        }
        entities = json.dumps({"entities": [{"id": "a", "name": "A"}]}).encode("utf-8")
        base = SCRATCH / "base.atopack"
        with zipfile.ZipFile(base, "w") as archive:
            archive.writestr("assets/cards/001.jpg", b"old card")
            archive.writestr("assets/clues/c1/c1-AC0053.png", PNG_FRONT)
            archive.writestr("story/entity-index.json", entities)
            archive.writestr("manifest.json", json.dumps({
                "format": "ato-asset-pack", "version": 2, "items": [card],
                "assets": [{"itemId": "common:card", "face": "front",
                            "sha256": hashlib.sha256(b"old card").hexdigest(),
                            "member": "assets/cards/001.jpg", "mimeType": "image/jpeg",
                            "originalName": "001.jpg"}],
                "clueFiles": [{"target": "assets/clues/c1/c1-AC0053.png",
                               "member": "assets/clues/c1/c1-AC0053.png",
                               "sha256": hashlib.sha256(PNG_FRONT).hexdigest(),
                               "bytes": len(PNG_FRONT), "mimeType": "image/png"}],
                "storyFiles": [{"kind": "entity-index", "member": "story/entity-index.json",
                                "target": "story/data/entity-index.json",
                                "sha256": hashlib.sha256(entities).hexdigest(),
                                "bytes": len(entities), "entityCount": 1}],
            }))

        overlay = SCRATCH / "overlay"
        (overlay / "assets" / "cards").mkdir(parents=True)
        (overlay / "assets" / "cards" / "001.jpg").write_bytes(b"current card")

        catalog = {"source": {"catalog_version": "test-clues"}, "items": [card]}
        destination = SCRATCH / "updated.atopack"
        with patch("tools.update_full_pack.fixed_catalog_payload", return_value=catalog):
            result = update_full_pack(base, destination, overlay)
        self.assertEqual(1, result["clue_files"])

        with zipfile.ZipFile(destination) as archive:
            manifest = json.loads(archive.read("manifest.json"))
            self.assertEqual("assets/clues/c1/c1-AC0053.png", manifest["clueFiles"][0]["target"])
            self.assertEqual(PNG_FRONT, archive.read("assets/clues/c1/c1-AC0053.png"))
            self.assertTrue(manifest["build"]["cluesIncluded"])
            self.assertEqual(b"current card", archive.read("assets/cards/001.jpg"))
            # clueFiles 是附加字段，不改变资料包版本号。
            self.assertEqual(2, manifest["version"])


if __name__ == "__main__":
    unittest.main()
