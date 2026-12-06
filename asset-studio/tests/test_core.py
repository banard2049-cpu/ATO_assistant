from __future__ import annotations

import hashlib
import json
import os
import shutil
import sqlite3
import tempfile
import unittest
import zipfile
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from app.catalog import (
    AIBP_TOKEN_LABELS,
    ALLY_LABELS,
    HERO_PORTRAIT_LABELS,
    MAP_TOKEN_LABELS,
    RECORD_RESOURCE_LABELS,
    SUMMON_CARD_LABELS,
    CatalogBuilder,
    CatalogItem,
    apply_catalog,
    catalog_stats,
)
from app.db import Database
from app.fixed_catalog import ai3_card_back_paths, card_back_paths, ensure_fixed_catalog, fixed_catalog_payload
from app.fixed_resources import RESOURCE_MAP, card_resource_note, card_resources
from app.installer import apply_install, install_plan
from app.mixed_media_resources import allowed_target as is_mixed_media_target
from app.packages import export_compat, export_package, import_package, inspect_package
from app.storage import ensure_preview, store_image, transform_revision
from app.story_extras import find_entity_index
from app.stories import import_story, merge_next_segment, split_segment, story_segments, storybook_payload
from app.stories import extract_text
from tools.build_full_pack import build as build_full_pack


APK = Path("/Users/wawafish/Downloads/ATO-Local-0.2.11-images-no-audio.apk")


def _mkdtemp_0777(suffix: str | None = None, prefix: str | None = None, dir: str | None = None) -> str:
    suffix = suffix or ""
    prefix = prefix or "tmp"
    directory = dir or tempfile.gettempdir()
    for _ in range(10000):
        name = os.path.join(directory, prefix + next(tempfile._get_candidate_names()) + suffix)
        try:
            os.mkdir(name, 0o777)
        except FileExistsError:
            continue
        return name
    raise FileExistsError("无法创建临时目录")


def _relax_tempdirs_when_the_sandbox_forbids_0700_dirs() -> None:
    """探测沙箱是否禁止在 0700 目录里创建条目；是则只在本进程内换成 0777 版本。

    与 test_hostile_pack_safety.py 同一套办法：受限环境里 mkdtemp 建的目录是 0700，
    连它自己的子目录都建不出来，setUp 会直接 PermissionError。
    """
    probe = tempfile.mkdtemp()
    try:
        (Path(probe) / "probe").write_text("x", encoding="utf-8")
    except OSError:
        tempfile.mkdtemp = _mkdtemp_0777
    finally:
        shutil.rmtree(probe, ignore_errors=True)


_relax_tempdirs_when_the_sandbox_forbids_0700_dirs()


class CoreTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.library = self.root / "library"
        for child in ("objects", "previews", "sources", "tmp", "exports", "backups"):
            (self.library / child).mkdir(parents=True, exist_ok=True)
        self.db = Database(self.library / "library.sqlite3")
        self.item = CatalogItem(
            id="c1:test:cards:001", cycle="c1", module="测试卡", subgroup="测试",
            name="测试卡 001", number="001", sort_order=1,
            faces={"front": "assets/test/001-front.jpg", "back": "assets/test/001-back.png"},
        )
        apply_catalog(self.db, [self.item], {"apk": "test.apk", "stories": [], "aibp_enemies": 0})

    def tearDown(self):
        self.temp.cleanup()

    def image(self, name="photo.png", color=(150, 70, 30)) -> Path:
        path = self.library / "tmp" / name
        Image.new("RGB", (320, 440), color).save(path)
        return path

    def test_store_image_progress_and_dedupe(self):
        first = store_image(self.db, self.library, self.image(), self.item.id, "front", "photo.png", "image/png")
        second = store_image(self.db, self.library, self.image("copy.png"), self.item.id, "front", "copy.png", "image/png")
        self.assertEqual(first["sha256"], second["sha256"])
        self.assertEqual(1, self.db.one("SELECT COUNT(*) n FROM asset_revisions")["n"])
        stats = catalog_stats(self.db)
        self.assertEqual(["back"], stats["items"][0]["missing"])

    def ai3_test_items(self, legacy=False):
        items = [CatalogItem(**item) for item in fixed_catalog_payload()["items"]
                 if item["number"].startswith("ALPHA_TEMENOS_AI_III_")]
        if legacy:
            for item in items:
                item.faces["back"] = item.faces["front"].replace(".jpg", "_BACK.jpg")
        return items

    def migrated_shared_back_fixture(self):
        items = [item for item in self.ai3_test_items()
                 if item.faces["back"].endswith("_AI_III_BACK.jpg")]
        apply_catalog(self.db, items, {"catalog_version": "before-artwork-correction"})
        target = items[0].faces["back"]
        ato = self.root / "ato"
        source = ato / target
        source.parent.mkdir(parents=True)
        Image.new("RGB", (320, 440), (130, 140, 150)).save(source)
        old_digest = hashlib.sha256(source.read_bytes()).hexdigest()
        ensure_fixed_catalog(self.db, ato)
        return items, target, ato, source, old_digest

    def test_ai3_catalog_uses_the_console_back_mapping(self):
        mapping = ai3_card_back_paths()
        payload = fixed_catalog_payload()
        items = [item for item in payload["items"] if item["faces"].get("front") in mapping]
        self.assertEqual(115, len(items))
        self.assertEqual(38, len(set(mapping.values())))
        self.assertEqual(
            mapping["aibp/ps/HYPERTIME_ORACLE/HYPERTIME_ORACLE_AI_III_004.jpg"],
            mapping["aibp/ps/HYPERTIME_ORACLE/HYPERTIME_ORACLE_AI_X_002.jpg"],
        )
        self.assertEqual(set(mapping.values()), {item["faces"]["back"] for item in items})
        for item in items:
            self.assertEqual(mapping[item["faces"]["front"]], item["faces"]["back"])
        ordinary = [item for item in items if item["faces"]["back"].endswith("_AI_III_BACK.jpg")]
        self.assertEqual(95, len(ordinary))
        self.assertIn("+shared-card-backs-20261019", payload["source"]["catalog_version"])

    def test_fixed_catalog_links_all_playable_gear_reverses_to_their_fronts(self):
        catalog = fixed_catalog_payload()
        directory = "technology/images/gear_cards/"
        for stem in ("dj2225", "dj2298", "dj2364", "dj2386"):
            front = f"{directory}{stem}.jpg"
            back = f"{directory}{stem}-back.jpg"
            items = [item for item in catalog["items"] if item["faces"].get("front") == front]
            self.assertEqual(1, len(items), stem)
            self.assertEqual(back, items[0]["faces"].get("back"))
            if stem == "dj2364":
                self.assertEqual("剧场", items[0]["module"])
            self.assertEqual(1, sum(back in item["faces"].values() for item in catalog["items"]))
        self.assertIn("+arsenal-gear-reverse-faces-", catalog["source"]["catalog_version"])

    def test_ai_bp_catalog_uses_one_mapping_and_preserves_dragon_effect_backs(self):
        mapping = card_back_paths()
        payload = fixed_catalog_payload()
        items = [item for item in payload["items"] if item["faces"].get("front") in mapping]
        self.assertEqual(669, len(mapping))
        self.assertEqual(145, len(set(mapping.values())))
        self.assertEqual(set(mapping), {item["faces"]["front"] for item in items})
        for item in items:
            self.assertEqual(mapping[item["faces"]["front"]], item["faces"]["back"])
        dragon = [item for item in items if item["number"].startswith("DRAGON_OF_PHOBOS_BP_")]
        self.assertEqual(18, len(dragon))
        self.assertEqual(18, len({item["faces"]["back"] for item in dragon}))
        for item in dragon:
            self.assertEqual(item["faces"]["front"].replace(".jpg", "_BACK.jpg"), item["faces"]["back"])

    def test_ai12_and_bp_migrate_then_share_uploads_without_touching_dragon_backs(self):
        payload = fixed_catalog_payload()
        groups = {
            suffix: [CatalogItem(**item) for item in payload["items"]
                     if item["number"].startswith(f"ALPHA_TEMENOS_{suffix}_")]
            for suffix in ("AI_I", "AI_II", "BP_I", "BP_II", "BP_III")
        }
        dragon = CatalogItem(**next(item for item in payload["items"]
                                   if item["number"] == "DRAGON_OF_PHOBOS_BP_I_001"))
        canonical = {suffix: items[0].faces["back"] for suffix, items in groups.items()}
        for items in groups.values():
            self.assertEqual(6, len(items))
            for item in items:
                item.faces["back"] = item.faces["front"].replace(".jpg", "_BACK.jpg")
        apply_catalog(self.db, [item for items in groups.values() for item in items] + [dragon],
                      {**payload["source"], "catalog_version": "legacy-ai12-bp"})
        dragon_revision = store_image(self.db, self.library, self.image("dragon.png", (200, 20, 20)),
                                      dragon.id, "back", "dragon.png", "image/png")
        ato = self.root / "ato"
        dragon_source = ato / dragon.faces["back"]
        dragon_source.parent.mkdir(parents=True)
        Image.new("RGB", (320, 440), (10, 10, 210)).save(dragon_source)
        expected = {}
        for index, (suffix, items) in enumerate(groups.items()):
            for peer, item in enumerate(items[:2]):
                store_image(self.db, self.library, self.image(f"legacy-{suffix}-{peer}.png", (peer * 160, 20, 30)),
                            item.id, "back", "legacy.png", "image/png")
            source = ato / canonical[suffix]
            source.parent.mkdir(parents=True, exist_ok=True)
            Image.new("RGB", (320, 440), (30 * index, 70, 140)).save(source)
            expected[suffix] = hashlib.sha256(source.read_bytes()).hexdigest()
        ensure_fixed_catalog(self.db, ato)
        for suffix, items in groups.items():
            with self.subTest(deck=suffix):
                rows = [self.db.one("SELECT * FROM asset_revisions WHERE item_id=? AND face='back' AND is_current=1",
                                    (item.id,)) for item in items]
                self.assertEqual({expected[suffix]}, {row["sha256"] for row in rows})
                self.assertEqual(1, len({row["original_path"] for row in rows}))
                upload = store_image(self.db, self.library, self.image(f"chosen-{suffix}.png", (10, 190, 110)),
                                     items[0].id, "back", "chosen.png", "image/png")
                self.assertTrue(all(self.db.one(
                    "SELECT sha256 FROM asset_revisions WHERE item_id=? AND face='back' AND is_current=1",
                    (item.id,))["sha256"] == upload["sha256"] for item in items))
        ensure_fixed_catalog(self.db, ato)
        self.assertEqual(dragon_revision["sha256"], self.db.one(
            "SELECT sha256 FROM asset_revisions WHERE item_id=? AND face='back' AND is_current=1",
            (dragon.id,))["sha256"])

    def test_ai3_migration_uses_correct_back_and_keeps_fronts_and_history(self):
        items = self.ai3_test_items(legacy=True)
        payload = fixed_catalog_payload()
        apply_catalog(self.db, items, {**payload["source"], "catalog_version": "old-ai3-backs"})
        ordinary_target = ai3_card_back_paths()[items[0].faces["front"]]
        ordinary = [item for item in items if ai3_card_back_paths()[item.faces["front"]] == ordinary_target]
        front = store_image(self.db, self.library, self.image("front.png"), ordinary[0].id,
                            "front", "front.png", "image/png")
        old = []
        for index, item in enumerate(ordinary[:2]):
            old.append(store_image(self.db, self.library, self.image(f"old-{index}.png", (10 + index * 90, 20, 30)),
                                   item.id, "back", "old.png", "image/png"))
        ato = self.root / "ato"
        source = ato / ordinary_target
        source.parent.mkdir(parents=True)
        Image.new("RGB", (320, 440), (20, 210, 40)).save(source)
        expected = hashlib.sha256(source.read_bytes()).hexdigest()
        ensure_fixed_catalog(self.db, ato)
        rows = self.db.all("SELECT * FROM asset_revisions WHERE face='back' AND is_current=1")
        self.assertEqual(5, len(rows))
        self.assertEqual({expected}, {row["sha256"] for row in rows})
        self.assertEqual(1, len({row["original_path"] for row in rows}))
        self.assertTrue(source.is_file(), "迁移不能消费工程源图")
        self.assertEqual(front["sha256"], self.db.one(
            "SELECT sha256 FROM asset_revisions WHERE item_id=? AND face='front' AND is_current=1",
            (ordinary[0].id,))["sha256"])
        for revision in old:
            self.assertEqual(0, self.db.one("SELECT is_current FROM asset_revisions WHERE id=?", (revision["id"],))["is_current"])

        # A later user replacement stays current after subsequent startup.
        replacement = store_image(self.db, self.library, self.image("new-back.png", (170, 50, 190)),
                                  ordinary[0].id, "back", "new-back.png", "image/png")
        ensure_fixed_catalog(self.db, ato)
        self.assertEqual({replacement["sha256"]}, {row["sha256"] for row in self.db.all(
            "SELECT sha256 FROM asset_revisions WHERE face='back' AND is_current=1")})

    def test_ai3_migration_conflicting_legacy_backs_stay_as_history(self):
        items = self.ai3_test_items(legacy=True)
        payload = fixed_catalog_payload()
        apply_catalog(self.db, items, {**payload["source"], "catalog_version": "old-ai3-backs"})
        mapping = ai3_card_back_paths()
        ordinary = [item for item in items if mapping[item.faces["front"]].endswith("_AI_III_BACK.jpg")]
        for index, item in enumerate(ordinary[:2]):
            store_image(self.db, self.library, self.image(f"conflict-{index}.png", (index * 180, 30, 40)),
                        item.id, "back", "old.png", "image/png")
        ensure_fixed_catalog(self.db)
        self.assertEqual(2, self.db.one("SELECT COUNT(*) n FROM asset_revisions WHERE face='back'")["n"])
        self.assertEqual(0, self.db.one("SELECT COUNT(*) n FROM asset_revisions WHERE face='back' AND is_current=1")["n"])
        self.assertIn(mapping[ordinary[0].faces["front"]], self.db.get_meta("card_shared_backs_migration")["pending"])

    def test_ai3_migration_can_reuse_identical_legacy_captures_without_project_images(self):
        items = self.ai3_test_items(legacy=True)
        payload = fixed_catalog_payload()
        apply_catalog(self.db, items, {**payload["source"], "catalog_version": "old-ai3-backs"})
        mapping = ai3_card_back_paths()
        ordinary = [item for item in items if mapping[item.faces["front"]].endswith("_AI_III_BACK.jpg")]
        for index, item in enumerate(ordinary[:2]):
            stored = store_image(self.db, self.library, self.image(f"same-{index}.png"),
                                 item.id, "back", "same.png", "image/png")
        ensure_fixed_catalog(self.db)
        rows = self.db.all("SELECT sha256,original_path FROM asset_revisions WHERE face='back' AND is_current=1")
        self.assertEqual(5, len(rows))
        self.assertEqual({stored["sha256"]}, {row["sha256"] for row in rows})
        self.assertEqual(1, len({row["original_path"] for row in rows}))

    def test_ai3_shared_back_upload_and_transform_update_all_peers(self):
        items = self.ai3_test_items()
        payload = fixed_catalog_payload()
        apply_catalog(self.db, items, payload["source"])
        ordinary = [item for item in items if item.faces["back"].endswith("_AI_III_BACK.jpg")]
        special = next(item for item in items if item not in ordinary)
        special_image = store_image(self.db, self.library, self.image("special.png", (15, 80, 160)),
                                    special.id, "back", "special.png", "image/png")
        stored = store_image(self.db, self.library, self.image("shared.png"), ordinary[0].id,
                             "back", "shared.png", "image/png")
        rows = self.db.all("SELECT * FROM asset_revisions WHERE face='back' AND is_current=1 AND item_id<>?", (special.id,))
        self.assertEqual(5, len(rows))
        self.assertEqual({stored["sha256"]}, {row["sha256"] for row in rows})
        self.assertEqual(5, len({row["preview_path"] for row in rows}))
        peer = next(row for row in rows if row["item_id"] != ordinary[0].id)
        transformed = transform_revision(self.db, self.library, peer, rotation=90)
        self.assertNotEqual(stored["sha256"], transformed["sha256"])
        rows = self.db.all("SELECT * FROM asset_revisions WHERE face='back' AND is_current=1 AND item_id<>?", (special.id,))
        self.assertEqual({transformed["sha256"]}, {row["sha256"] for row in rows})
        self.assertEqual(1, len({row["original_path"] for row in rows}))
        self.assertEqual(special_image["sha256"], self.db.one(
            "SELECT sha256 FROM asset_revisions WHERE item_id=? AND is_current=1", (special.id,))["sha256"])

    def test_ai3_migration_updates_a_new_peer_of_an_already_shared_back(self):
        payload = fixed_catalog_payload()
        pair = [CatalogItem(**item) for item in payload["items"] if item["number"] in {
            "HYPERTIME_ORACLE_AI_III_004", "HYPERTIME_ORACLE_AI_X_002",
        }]
        target = pair[0].faces["back"]
        for item in pair:
            item.faces["back"] = item.faces["front"].replace(".jpg", "_BACK.jpg")
        apply_catalog(self.db, pair, payload["source"])
        for index, item in enumerate(pair):
            store_image(self.db, self.library, self.image(f"oracle-old-{index}.png", (index * 170, 30, 60)),
                        item.id, "back", "old.png", "image/png")
        # An earlier map shared only III 004; X 002 now joins that target.
        self.db.set_meta("ai3_shared_backs_migration", {
            "version": 1, "completed": [target],
            "memberships": {target: hashlib.sha256(pair[0].id.encode("utf-8")).hexdigest()},
        })
        ato = self.root / "ato"
        source = ato / target
        source.parent.mkdir(parents=True)
        Image.new("RGB", (320, 440), (90, 30, 170)).save(source)
        expected = hashlib.sha256(source.read_bytes()).hexdigest()
        ensure_fixed_catalog(self.db, ato)
        rows = self.db.all("SELECT sha256 FROM asset_revisions WHERE face='back' AND is_current=1")
        self.assertEqual(2, len(rows))
        self.assertEqual({expected}, {row["sha256"] for row in rows})

    def test_ai3_completed_legacy_migration_keeps_later_upload_on_unified_upgrade(self):
        payload = fixed_catalog_payload()
        items = self.ai3_test_items()
        apply_catalog(self.db, items, {**payload["source"], "catalog_version": "old-ai3-map"})
        ordinary = [item for item in items if item.faces["back"].endswith("_AI_III_BACK.jpg")]
        chosen = store_image(self.db, self.library, self.image("old-chosen.png", (180, 40, 150)),
                             ordinary[0].id, "back", "chosen.png", "image/png")
        self.db.set_meta("ai3_shared_backs_migration", self.db.get_meta("card_shared_backs_migration"))
        self.db.execute("DELETE FROM meta WHERE key=?", ("card_shared_backs_migration",))
        ato = self.root / "ato"
        source = ato / ordinary[0].faces["back"]
        source.parent.mkdir(parents=True)
        Image.new("RGB", (320, 440), (20, 210, 40)).save(source)
        ensure_fixed_catalog(self.db, ato)
        self.assertEqual({chosen["sha256"]}, {row["sha256"] for row in self.db.all(
            "SELECT sha256 FROM asset_revisions WHERE face='back' AND is_current=1")})
        self.assertIn(ordinary[0].faces["back"], self.db.get_meta("card_shared_backs_migration")["completed"])

    def test_ai3_uploaded_back_resolves_pending_migration_without_future_reset(self):
        ensure_fixed_catalog(self.db)
        item = next(item for item in self.ai3_test_items()
                    if item.faces["back"].endswith("_AI_III_BACK.jpg"))
        target = item.faces["back"]
        self.assertIn(target, self.db.get_meta("card_shared_backs_migration")["pending"])
        uploaded = store_image(self.db, self.library, self.image("chosen-back.png", (190, 20, 160)),
                               item.id, "back", "chosen-back.png", "image/png")
        self.assertIn(target, self.db.get_meta("card_shared_backs_migration")["completed"])
        ato = self.root / "ato"
        source = ato / target
        source.parent.mkdir(parents=True)
        Image.new("RGB", (320, 440), (10, 160, 30)).save(source)
        ensure_fixed_catalog(self.db, ato)
        self.assertEqual({uploaded["sha256"]}, {row["sha256"] for row in self.db.all(
            "SELECT sha256 FROM asset_revisions WHERE face='back' AND is_current=1")})

    def test_shared_back_artwork_upgrade_refreshes_known_legacy_migration_and_export(self):
        items, target, ato, source, old_digest = self.migrated_shared_back_fixture()
        state = self.db.get_meta("card_shared_backs_migration")
        state.pop("canonical_sha256")
        self.db.set_meta("ai3_shared_backs_migration", state)
        self.db.execute("DELETE FROM meta WHERE key=?", ("card_shared_backs_migration",))
        self.db.execute("UPDATE asset_revisions SET source=? WHERE face='back'",
                        ("ai3-shared-back-migration",))
        front = store_image(self.db, self.library, self.image("preserved-front.png"), items[0].id,
                            "front", "front.png", "image/png")
        Image.new("RGB", (320, 440), (20, 30, 40)).save(source)
        corrected = hashlib.sha256(source.read_bytes()).hexdigest()
        with patch("app.fixed_catalog.card_back_revisions", return_value={}):
            ensure_fixed_catalog(self.db, ato)
        self.assertEqual({old_digest}, {row["sha256"] for row in self.db.all(
            "SELECT sha256 FROM asset_revisions WHERE face='back' AND is_current=1")})
        with patch("app.fixed_catalog.card_back_revisions", return_value={
            target: {"fromSha256": old_digest, "toSha256": corrected},
        }):
            ensure_fixed_catalog(self.db, ato)
        rows = self.db.all("SELECT * FROM asset_revisions WHERE face='back' AND is_current=1")
        self.assertEqual(5, len(rows))
        self.assertEqual({corrected}, {row["sha256"] for row in rows})
        self.assertEqual(5, self.db.one(
            "SELECT COUNT(*) n FROM asset_revisions WHERE face='back' AND sha256=? AND is_current=0",
            (old_digest,))["n"])
        self.assertEqual(front["sha256"], self.db.one(
            "SELECT sha256 FROM asset_revisions WHERE item_id=? AND face='front' AND is_current=1",
            (items[0].id,))["sha256"])
        filters = {key: False for key in ("include_stories", "include_bgm", "include_icons",
                                        "include_cryptic", "include_mixed_media")}
        output = self.root / "corrected.atopack"
        export_package(self.db, self.library, output, filters)
        with zipfile.ZipFile(output) as archive:
            self.assertEqual(1, archive.namelist().count(target))
            self.assertEqual(corrected, hashlib.sha256(archive.read(target)).hexdigest())
        compat = self.root / "corrected.zip"
        export_compat(self.db, self.library, compat, filters)
        with zipfile.ZipFile(compat) as archive:
            self.assertEqual(1, archive.namelist().count(target))
            with archive.open(target) as stored, Image.open(stored) as picture:
                self.assertEqual((320, 440), picture.size)
                self.assertTrue(all(abs(left - right) <= 2
                                    for left, right in zip(picture.getpixel((0, 0)), (20, 30, 40))))

    def test_shared_back_artwork_upgrade_tracks_project_hash_and_keeps_missing_file(self):
        _, target, ato, source, old_digest = self.migrated_shared_back_fixture()
        self.assertEqual(old_digest, self.db.get_meta("card_shared_backs_migration")["canonical_sha256"][target])
        Image.new("RGB", (320, 440), (20, 30, 40)).save(source)
        corrected = hashlib.sha256(source.read_bytes()).hexdigest()
        ensure_fixed_catalog(self.db, ato)
        self.assertEqual({corrected}, {row["sha256"] for row in self.db.all(
            "SELECT sha256 FROM asset_revisions WHERE face='back' AND is_current=1")})
        self.assertEqual(corrected, self.db.get_meta("card_shared_backs_migration")["canonical_sha256"][target])
        source.unlink()
        ensure_fixed_catalog(self.db, ato)
        self.assertEqual({corrected}, {row["sha256"] for row in self.db.all(
            "SELECT sha256 FROM asset_revisions WHERE face='back' AND is_current=1")})

    def test_shared_back_artwork_upgrade_protects_identical_user_upload(self):
        items, _, ato, source, old_digest = self.migrated_shared_back_fixture()
        uploaded = self.library / "tmp" / "same-as-canonical.jpg"
        shutil.copyfile(source, uploaded)
        store_image(self.db, self.library, uploaded, items[0].id, "back", uploaded.name, "image/jpeg")
        Image.new("RGB", (320, 440), (20, 30, 40)).save(source)
        ensure_fixed_catalog(self.db, ato)
        rows = self.db.all("SELECT sha256,source FROM asset_revisions WHERE face='back' AND is_current=1")
        self.assertEqual({old_digest}, {row["sha256"] for row in rows})
        self.assertEqual({"upload"}, {row["source"] for row in rows})

    def test_shared_back_artwork_upgrade_protects_transformed_then_restored_choice(self):
        items, _, ato, source, old_digest = self.migrated_shared_back_fixture()
        current = self.db.one("SELECT * FROM asset_revisions WHERE item_id=? AND face='back' AND is_current=1",
                              (items[0].id,))
        transformed = transform_revision(self.db, self.library, current, rotation=90)
        restored = transform_revision(self.db, self.library, transformed, rotation=0)
        self.assertEqual(old_digest, restored["sha256"])
        self.assertEqual("{}", restored["transform_json"])
        Image.new("RGB", (320, 440), (20, 30, 40)).save(source)
        ensure_fixed_catalog(self.db, ato)
        rows = self.db.all("SELECT sha256,source FROM asset_revisions WHERE face='back' AND is_current=1")
        self.assertEqual({old_digest}, {row["sha256"] for row in rows})
        self.assertEqual({"user-transform"}, {row["source"] for row in rows})

    def test_shared_back_artwork_upgrade_preserves_library_only_completion(self):
        mapping = ai3_card_back_paths()
        items = [item for item in self.ai3_test_items(legacy=True)
                 if mapping[item.faces["front"]].endswith("_AI_III_BACK.jpg")]
        apply_catalog(self.db, items, {"catalog_version": "legacy-without-project"})
        old = store_image(self.db, self.library, self.image("library-only.png"), items[0].id,
                          "back", "library-only.png", "image/png")
        ensure_fixed_catalog(self.db)
        target = mapping[items[0].faces["front"]]
        self.assertIsNone(self.db.get_meta("card_shared_backs_migration")["canonical_sha256"][target])
        ato = self.root / "ato"
        source = ato / target
        source.parent.mkdir(parents=True)
        Image.new("RGB", (320, 440), (20, 30, 40)).save(source)
        with patch("app.fixed_catalog.card_back_revisions", return_value={
            target: {"fromSha256": old["sha256"], "toSha256": hashlib.sha256(source.read_bytes()).hexdigest()},
        }):
            ensure_fixed_catalog(self.db, ato)
        self.assertEqual({old["sha256"]}, {row["sha256"] for row in self.db.all(
            "SELECT sha256 FROM asset_revisions WHERE face='back' AND is_current=1")})

    def test_export_skips_official_assets_unless_enabled(self):
        """official-assets/ 是本地私有的官中覆盖图，默认不进资料包。

        包里的图必须来自素材库自己拍下/导入的素材；只有显式
        ``{"official_assets": True}`` 才允许换成覆盖图。
        """
        stored = store_image(
            self.db, self.library, self.image(), self.item.id, "front", "photo.png", "image/png"
        )
        ato_root = self.root / "ato"
        overlay = ato_root / "official-assets" / "assets" / "test"
        overlay.mkdir(parents=True)
        Image.new("RGB", (320, 440), (10, 200, 10)).save(overlay / "001-front.jpg")
        overlay_digest = hashlib.sha256((overlay / "001-front.jpg").read_bytes()).hexdigest()
        self.assertNotEqual(stored["sha256"], overlay_digest)

        plain = self.root / "plain.atopack"
        export_package(self.db, self.library, plain, {}, ato_root=ato_root)
        with zipfile.ZipFile(plain) as archive:
            member = hashlib.sha256(archive.read("assets/test/001-front.jpg")).hexdigest()
        self.assertEqual(stored["sha256"], member, "默认导出不该用 official-assets 的覆盖图")

        opted_in = self.root / "with-official.atopack"
        export_package(self.db, self.library, opted_in, {"official_assets": True}, ato_root=ato_root)
        with zipfile.ZipFile(opted_in) as archive:
            member = hashlib.sha256(archive.read("assets/test/001-front.jpg")).hexdigest()
        self.assertEqual(overlay_digest, member, "显式打开后才允许用覆盖图")

    def test_c1_8201_upgrades_existing_capture_catalog(self):
        payload = fixed_catalog_payload()
        new_id = "c1:exploration:cards:8201"
        old_items = [CatalogItem(**item) for item in payload["items"] if item["id"] != new_id]
        old_source = {**payload["source"], "catalog_version": "ATO-Local-0.2.11+complete-import-assets-12-bgm"}
        apply_catalog(self.db, old_items, old_source)
        ensure_fixed_catalog(self.db)
        cards = [item for item in catalog_stats(self.db)["items"]
                 if item["cycle"] == "c1" and item["module"] == "探索卡"]
        card = next(item for item in cards if item["id"] == new_id)
        self.assertEqual(["front"], card["missing"])
        row = self.db.one("SELECT * FROM catalog_items WHERE id=?", (new_id,))
        self.assertEqual({"front": "assets/exploration-cards/c1/8201.png"}, json.loads(row["faces_json"]))
        numbers = [int(item["number"]) for item in cards]
        self.assertEqual(sorted(numbers), numbers)
        store_image(self.db, self.library, self.image(), new_id, "front", "8201.png", "image/png")
        ensure_fixed_catalog(self.db)
        self.assertEqual(1, self.db.one("SELECT COUNT(*) n FROM asset_revisions WHERE item_id=?", (new_id,))["n"])

    def test_new_items_upgrade_existing_catalog(self):
        """老素材库（上一版 catalog_version）启动后要收下后来补的条目。

        这条锁住版本号门控：逆行动量（COMMON_TR_002）与 C2 探索卡 13642 是分两批补进
        清单的，只要 catalog_version 没递增，老库就看不到它们（实测见
        tmp/library-gate-check.py 的复现）。
        """
        payload = fixed_catalog_payload()
        new_ids = {
            "common:aibp:trait:common-tr-002",
            "c2:exploration:cards:13642",
        }
        self.assertTrue(new_ids <= {item["id"] for item in payload["items"]})
        old_items = [CatalogItem(**item) for item in payload["items"] if item["id"] not in new_ids]
        old_source = {
            **payload["source"],
            "catalog_version": "ATO-Local-0.2.11+complete-import-assets-14-cycle-symbols",
        }
        apply_catalog(self.db, old_items, old_source)
        self.assertEqual(0, self.db.one(
            "SELECT COUNT(*) n FROM catalog_items WHERE id IN (?,?)", tuple(new_ids))["n"])

        ensure_fixed_catalog(self.db)
        self.assertEqual(2, self.db.one(
            "SELECT COUNT(*) n FROM catalog_items WHERE id IN (?,?)", tuple(new_ids))["n"])
        row = self.db.one("SELECT * FROM catalog_items WHERE id=?", ("c2:exploration:cards:13642",))
        self.assertEqual({"front": "assets/exploration-cards/c2/13642.png"}, json.loads(row["faces_json"]))

    def test_fixed_catalog_removes_retired_conditions_with_assets(self):
        payload = fixed_catalog_payload()
        retired = CatalogItem(
            id="retired-condition", cycle="c4+c5", module="状态卡",
            subgroup="C4/C5 状态", name="强欲", number="001", sort_order=1,
            faces={"front": "assets/retired-condition.jpg"},
        )
        apply_catalog(self.db, [CatalogItem(**item) for item in payload["items"]] + [retired], payload["source"])
        store_image(self.db, self.library, self.image(), retired.id, "front", "photo.png", "image/png")
        with self.db.connect() as conn:
            conn.execute("INSERT INTO skipped_faces(item_id, face) VALUES(?, ?)", (retired.id, "back"))

        ensure_fixed_catalog(self.db)
        ensure_fixed_catalog(self.db)
        self.assertIsNone(self.db.one("SELECT id FROM catalog_items WHERE id=?", (retired.id,)))
        self.assertEqual([], self.db.all("SELECT id FROM asset_revisions WHERE item_id=?", (retired.id,)))
        self.assertEqual([], self.db.all("SELECT face FROM skipped_faces WHERE item_id=?", (retired.id,)))
        self.assertEqual(len(payload["items"]), self.db.one("SELECT COUNT(*) n FROM catalog_items")["n"])

    def test_fixed_catalog_retires_captured_tree_backgrounds_on_cached_catalog(self):
        payload = fixed_catalog_payload()
        retired = [CatalogItem(
            id=f"old-tech-tree-{cycle}", cycle=f"c{cycle}", module="科技树总览",
            subgroup="科技树页面", name=f"循环 {cycle} 科技树总览",
            number=f"C{cycle}", sort_order=55000 + cycle,
            faces={"front": f"technology/images/tech_tree_pages/cycle{cycle}_tree_v24.png"},
        ) for cycle in range(1, 6)]
        apply_catalog(self.db, [CatalogItem(**item) for item in payload["items"]] + retired, payload["source"])
        for item in retired:
            store_image(self.db, self.library, self.image(), item.id, "front", "photo.png", "image/png")
        ensure_fixed_catalog(self.db)
        ensure_fixed_catalog(self.db)
        self.assertEqual([], self.db.all("SELECT id FROM catalog_items WHERE module='科技树总览'"))
        self.assertEqual([], self.db.all("SELECT id FROM asset_revisions WHERE item_id LIKE 'old-tech-tree-%'"))
        self.assertEqual(len(payload["items"]), self.db.one("SELECT COUNT(*) n FROM catalog_items")["n"])
        targets = {path for row in self.db.all("SELECT faces_json FROM catalog_items")
                   for path in json.loads(row["faces_json"]).values()}
        self.assertFalse(any(path.startswith("technology/images/tech_tree_pages/") for path in targets))
        self.assertTrue(any(path.startswith("technology/images/titans/") for path in targets))

    def test_retired_aibp_icons_do_not_return_from_apk_or_cached_captures(self):
        retired_paths = [
            "aibp/ps/other/resouce/core.png",
            "aibp/ps/other/token/Ambrosia .png",
            "aibp/ps/other/token/GF.jpg",
        ]
        shared = "record/assets/resource-icons/core.png"
        active = "aibp/ps/other/token/CA.jpg"
        items = CatalogBuilder("unused.apk")._simple_groups(retired_paths + [shared, active])
        self.assertEqual({shared, active}, {path for item in items for path in item.faces.values()})

        payload = fixed_catalog_payload()
        retired = [CatalogItem(
            id=f"retired-aibp-icon-{index}", cycle="common", module="资源标记", subgroup="旧图标",
            name=f"旧图标 {index}", number=str(index), sort_order=index, faces={"front": path},
        ) for index, path in enumerate(retired_paths)]
        apply_catalog(self.db, [CatalogItem(**item) for item in payload["items"]] + retired, payload["source"])
        for item in retired:
            store_image(self.db, self.library, self.image(), item.id, "front", "photo.png", "image/png")
        ensure_fixed_catalog(self.db)
        ensure_fixed_catalog(self.db)
        self.assertEqual([], self.db.all("SELECT id FROM catalog_items WHERE id LIKE 'retired-aibp-icon-%'"))
        self.assertEqual([], self.db.all("SELECT item_id FROM asset_revisions WHERE item_id LIKE 'retired-aibp-icon-%'"))
        targets = {path for row in self.db.all("SELECT faces_json FROM catalog_items")
                   for path in json.loads(row["faces_json"]).values()}
        self.assertTrue(set(retired_paths).isdisjoint(targets))
        self.assertIn(shared, targets)
        self.assertIn(active, targets)

    def test_fixed_catalog_initializes_without_apk(self):
        empty = Database(self.root / "empty.sqlite3")
        result = ensure_fixed_catalog(empty)
        payload = fixed_catalog_payload()
        self.assertEqual(len(payload["items"]), result["items"])
        reward_manifest = Path(__file__).resolve().parents[2] / "theatre" / "reward-images.json"
        reward_paths = {path for paths in json.loads(reward_manifest.read_text(encoding="utf-8")).values() for path in paths}
        reward_targets = [path for item in payload["items"] for path in item["faces"].values() if path in reward_paths]
        self.assertCountEqual(reward_paths, reward_targets)
        self.assertEqual(19, result["aibp_enemies"])
        self.assertEqual({"c1", "c1.5", "c2", "c2.5", "c3", "c4", "c5"}, {book["id"] for book in payload["source"]["stories"]})
        self.assertNotIn("apk", payload["source"])
        self.assertFalse(any("entries" in book or "text" in book for book in payload["source"]["stories"]))
        self.assertEqual([{"key": "RA", "label": "神浆原液", "count": 1}], card_resources("HEKATON_BP_I_001"))
        self.assertEqual([], card_resources("HEKATON_AI_I_001"))
        self.assertEqual(342, len(RESOURCE_MAP))
        self.assertEqual("无直接资源（特殊 BP）", card_resource_note("TITAN_X_BP_I_001", "TITAN_X / BP"))
        hero_icons = [item for item in payload["items"] if item["module"] == "英雄记录表图标"]
        self.assertEqual(14, len(hero_icons))
        self.assertEqual(
            {
                "hero/assets/ico_katharsis_bracket.png",
                "hero/assets/ico_least_likely.png",
                "hero/assets/ico_most_likely.png",
                "hero/assets/ico_tides.png",
                "hero/assets/reset_triskelion_F4F4F4.png",
                "hero/assets/skill_courage.png",
                "hero/assets/skill_cunning.png",
                "hero/assets/skill_endurance.png",
                "hero/assets/skill_fury.png",
                "hero/assets/skill_will.png",
                "hero/assets/skill_wisdom.png",
                "hero/assets/tri_danger.png",
                "hero/assets/tri_fate.png",
                "hero/assets/tri_rage.png",
            },
            {item["faces"]["front"] for item in hero_icons},
        )
        # 故事书配图：战斗版图整批退场（C1/C3/C4 的 21 张随 story/images/battles/ 删除，
        # C2 的 23 张扫描件与 C5 的 8 张版图块更早退场），只剩 c1.5/c2.5 两张章节配图。
        self.assertEqual(2, len([item for item in payload["items"] if item["module"] == "故事书配图"]))
        self.assertEqual([], [
            item for item in payload["items"]
            if item["module"] == "故事书配图" and item["subgroup"] == "战斗配图"
        ])
        # C5 补充页扫描（153-173）本轮随 story/images/c5/supplement-pages/ 一起删除，登记归零。
        self.assertEqual([], [item for item in payload["items"] if item["module"] == "故事书补充页"])
        # 故事书混排素材：mapping.js 一份 + images/c1..c5/ 下 436 张裁图（PNG/SVG 混用），
        # 全部 capture_required=False（私有素材，只随 .atopack 的 mixedMediaFiles 段分发）。
        mixed_media = [item for item in payload["items"] if item["module"] == "故事书混排素材"]
        self.assertEqual(437, len(mixed_media))
        self.assertEqual(1, sum(1 for item in mixed_media if item["subgroup"] == "映射表"))
        self.assertEqual(436, sum(1 for item in mixed_media if item["subgroup"] == "书籍裁图"))
        self.assertFalse(any(item["capture_required"] for item in mixed_media))
        self.assertEqual(
            {"common", "c1", "c2", "c3", "c4", "c5"},
            {item["cycle"] for item in mixed_media},
        )
        for item in mixed_media:
            self.assertTrue(is_mixed_media_target(item["faces"]["front"]), item["id"])
        mapping = next(item for item in mixed_media if item["subgroup"] == "映射表")
        self.assertEqual("story/assets/mixed-media/mapping.js", mapping["faces"]["front"])
        self.assertEqual("混排素材映射表", mapping["name"])
        crop = next(
            item for item in mixed_media
            if item["number"] == "c1-battle-p106-15-0-08-terrain-diagram"
        )
        self.assertEqual(
            "混排素材：c1/c1-battle-p106-15-0-08-terrain-diagram.png", crop["name"])
        self.assertEqual("c1", crop["cycle"])
        self.assertEqual({"front"}, set(crop["faces"]))
        self.assertFalse(any(item["module"] == "科技树总览" for item in payload["items"]))
        self.assertEqual(17, len([item for item in payload["items"] if item["module"] == "泰坦职业配图"]))
        self.assertEqual(2, len([item for item in payload["items"] if item["module"] == "地图模块图标"]))
        battle_board_items = [item for item in payload["items"] if item["module"] == "决战版图"]
        terrain_items = [item for item in battle_board_items if item["subgroup"] == "地形板块"]
        terrain_cards = [item for item in battle_board_items if item["subgroup"] == "地形卡"]
        self.assertEqual(124, len(battle_board_items))
        self.assertEqual(78, len(terrain_items))
        self.assertEqual(84, sum(len(item["faces"]) for item in terrain_items))
        self.assertEqual(45, len(terrain_cards))
        self.assertTrue(any(item["number"] == "CJ1475" for item in payload["items"]))
        fixed_paths = {path for item in payload["items"] for path in item["faces"].values()}
        # 3662 张固定素材（AI/BP 的 669 张牌关系映射 145 张背图；含新补录的 8 张等级面、PNG 卡底，
        #   不含旧科技树底图和 28 张停用图标；C1/C3/C4 的 21 张
        #   战斗版图、C2 的 23 张扫描件与 C5 的 8 张版图块都已随文件删除退场；
        #   另含 2026-10-22 补录的 19 张记录表 Boss 头像；再退 3 张重复 `_TR_O_001`——
        #   THE_BURDEN / THE_NIETZSCJEAN / THE_BABELIAN_LUNACY 旧 APK 已收同名 `_TR_II_001`，
        #   反面大卡重命名到等级后 O_001 退场）
        # + 84 张密语字形（随 crypticFiles 段分发）
        # + 19 首主控台 BGM（随 bgmFiles 段分发）
        # + 437 个混排素材（1 份映射表 + 436 张裁图，随 mixedMediaFiles 段分发）
        # + 76 张剧场奖励卡图，另有 23 张复用已登记的装备卡图。
        # + 28 张军械库装备卡图。
        # + 4 张可翻面的装备背图，以及 1 张科技规则图标图集。
        bgm_paths = {path for path in fixed_paths if path.startswith("assets/bgm/")}
        cryptic_paths = {path for path in fixed_paths if path.startswith("story/assets/cryptic/glyphs/")}
        mixed_media_paths = {
            path for path in fixed_paths if path.startswith("story/assets/mixed-media/")
        }
        self.assertIn("technology/images/tech-rule-icons.png", fixed_paths)
        self.assertEqual(3771, len(fixed_paths - bgm_paths - cryptic_paths - mixed_media_paths))
        self.assertEqual(19, len(bgm_paths))
        self.assertEqual(84, len(cryptic_paths))
        self.assertEqual(437, len(mixed_media_paths))
        self.assertEqual(4311, len(fixed_paths))
        self.assertFalse(any(path.startswith("aibp/ps/other/resouce/") for path in fixed_paths))
        self.assertNotIn("aibp/ps/other/token/Ambrosia .png", fixed_paths)
        self.assertNotIn("aibp/ps/other/token/GF.jpg", fixed_paths)
        self.assertIn("record/assets/resource-icons/core.png", fixed_paths)
        # 已退场的故事书图片不能残留在清单里（story/images/battles/ 整个目录已删，
        # C5 补充页扫描在上一轮删除）。
        self.assertEqual([], [
            path for path in fixed_paths
            if path.startswith(("story/images/battles/", "story/images/c5/supplement-pages/"))
        ])
        self.assertFalse(any(path.startswith("technology/images/tech_tree_pages/") for path in fixed_paths))
        self.assertIn("map/images/c5-face-a.png", fixed_paths)
        self.assertIn("map/images/c5-face-b.png", fixed_paths)
        self.assertIn("aibp/ps/other/SW.jpg", fixed_paths)
        self.assertIn("aibp/ps/other/DW.jpg", fixed_paths)
        self.assertIn("aibp/ps/other/custom-token-cm.png", fixed_paths)
        self.assertIn("aibp/ps/other/trait/custom_trait_blank.jpg", fixed_paths)
        self.assertIn("aibp/ps/other/trait/COMMON_TR_001.jpg", fixed_paths)
        self.assertIn("aibp/ps/other/trait/COMMON_TR_002.jpg", fixed_paths)
        self.assertIn("assets/exploration-cards/c2/13642.png", fixed_paths)
        self.assertIn("aibp/ps/other/trait/C4_CURSED_TR_001.jpg", fixed_paths)
        self.assertIn("aibp/ps/other/trait/C5_TR_001.jpg", fixed_paths)
        self.assertIn("aibp/ps/other/trait/C45_COMMON_TR_001.jpg", fixed_paths)
        self.assertIn("map/tokens/sandstorm.jpg", fixed_paths)
        self.assertIn("ss/battle-board/battle-board.jpg", fixed_paths)
        self.assertIn("ss/terrain/anchor-blue.jpg", fixed_paths)
        self.assertIn("ss/terrain/anchor-green.jpg", fixed_paths)
        self.assertIn("ss/terrain/anchor-red.jpg", fixed_paths)
        self.assertIn("ss/terrain/anchor-yellow.png", fixed_paths)
        self.assertIn("ss/terrain/arcology-back.jpg", fixed_paths)
        self.assertIn("ss/terrain-cards/arcology.jpg", fixed_paths)
        oracle_ai_iii = [
            item for item in payload["items"]
            if item["number"].startswith("HYPERTIME_ORACLE_AI_III_")
        ]
        self.assertEqual(
            [f"HYPERTIME_ORACLE_AI_III_{number:03d}" for number in range(1, 7)],
            [item["number"] for item in oracle_ai_iii],
        )
        self.assertTrue(all(set(item["faces"]) == {"front", "back"} for item in oracle_ai_iii))
        oracle_ai_x = next(item for item in payload["items"] if item["number"] == "HYPERTIME_ORACLE_AI_X_002")
        self.assertEqual("aibp/ps/HYPERTIME_ORACLE/HYPERTIME_ORACLE_AI_III_SPECIAL_BACK.jpg", oracle_ai_x["faces"]["back"])
        aibp_tokens = [item for item in payload["items"] if item["subgroup"] == "AIBP 标记"]
        self.assertEqual(16, len(aibp_tokens))
        active_token_labels = {label for key, label in AIBP_TOKEN_LABELS.items() if key not in {"Ambrosia", "GF"}}
        self.assertEqual(active_token_labels | {"自定义 Token 底图"}, {item["name"] for item in aibp_tokens})
        self.assertEqual(16, len({item["id"] for item in aibp_tokens}))
        self.assertTrue(any(item["number"] == "AT+" for item in aibp_tokens))
        self.assertTrue(any(item["number"] == "AT-" for item in aibp_tokens))
        map_tokens = [item for item in payload["items"] if item["subgroup"] == "地图标记"]
        self.assertEqual(set(MAP_TOKEN_LABELS.values()), {item["name"] for item in map_tokens})
        record_resources = [item for item in payload["items"] if item["subgroup"] == "记录表资源"]
        self.assertEqual(66, len(record_resources))
        self.assertEqual(
            {f"{label}资源图标（{key}）" for key, label in RECORD_RESOURCE_LABELS.items()},
            {item["name"] for item in record_resources},
        )
        status_cards = [item for item in payload["items"] if item["module"] == "状态卡"]
        self.assertEqual([], status_cards)
        detailed_components = [
            item for item in payload["items"]
            if item["module"] in {"通用标记", "资源标记"}
        ]
        self.assertFalse(any(item["name"].strip() == item["number"].strip() for item in detailed_components))
        self.assertEqual(
            set(HERO_PORTRAIT_LABELS.values()),
            {item["name"] for item in payload["items"] if item["subgroup"] == "英雄"},
        )
        self.assertEqual(
            set(ALLY_LABELS.values()),
            {item["name"] for item in payload["items"] if item["subgroup"] == "盟友"},
        )
        self.assertEqual(
            set(SUMMON_CARD_LABELS.values()),
            {item["name"] for item in payload["items"] if item["subgroup"] == "神形/宁芙"},
        )
        summon_cards = [item for item in payload["items"] if item["subgroup"] == "神形/宁芙"]
        self.assertTrue(any(item["number"] == "246_Godform_Dionysus" for item in summon_cards))
        self.assertTrue(any(item["number"] == "259_Nymph_Aether_Nymph" for item in summon_cards))
        # 秘密卡 305 是剧透素材，已从记录表与打包清单整体删除，不能再回到目录里。
        self.assertFalse(any(item["number"] == "305_Godform_Hermes_Exalted" for item in summon_cards))

    def test_boss_level_backs_upgrade_existing_catalog_and_keep_oracle_v(self):
        from app.fixed_catalog import BOSS_LEVEL_BACK_CARDS
        payload = fixed_catalog_payload()
        new_paths = {f"aibp/ps/{enemy}/{stem}.jpg" for enemy, stem in BOSS_LEVEL_BACK_CARDS}
        new_paths.add("aibp/ps/other/trait/custom_trait_blank.png")
        additions = [item for item in payload["items"] if new_paths & set(item["faces"].values())]
        self.assertEqual(len(BOSS_LEVEL_BACK_CARDS) + 1, len(additions))
        self.assertEqual(new_paths, {path for item in additions for path in item["faces"].values()})
        old_items = [CatalogItem(**item) for item in payload["items"] if not new_paths & set(item["faces"].values())]
        apply_catalog(self.db, old_items, {**payload["source"], "catalog_version": "before-boss-level-backs"})
        oracle_v = next(item for item in old_items if item.number == "HYPERTIME_ORACLE_TR_V_001")
        revision = store_image(self.db, self.library, self.image(), oracle_v.id, "front", "photo.png", "image/png")
        ensure_fixed_catalog(self.db)
        ensure_fixed_catalog(self.db)
        for item in additions:
            row = self.db.one("SELECT faces_json FROM catalog_items WHERE id=?", (item["id"],))
            self.assertEqual(item["faces"], json.loads(row["faces_json"]))
        saved = self.db.one("SELECT id FROM asset_revisions WHERE item_id=? AND is_current=1", (oracle_v.id,))
        self.assertEqual(revision["id"], saved["id"])
        self.assertFalse(any(item["module"] == "状态卡" for item in payload["items"]))

    def test_oracle_ai_x_back_upgrades_existing_catalog_without_losing_front(self):
        payload = fixed_catalog_payload()
        old_item = CatalogItem(**next(item for item in payload["items"]
                                     if item["number"] == "HYPERTIME_ORACLE_AI_X_002"))
        old_item.faces.pop("back")
        old_source = {**payload["source"], "catalog_version": payload["source"]["catalog_version"].replace(
            "+oracle-ai-x-002-back-20261019", "")}
        apply_catalog(self.db, [old_item], old_source)
        revision = store_image(self.db, self.library, self.image(), old_item.id, "front", "photo.png", "image/png")
        ensure_fixed_catalog(self.db)
        saved_item = self.db.one("SELECT faces_json FROM catalog_items WHERE id=?", (old_item.id,))
        self.assertEqual("aibp/ps/HYPERTIME_ORACLE/HYPERTIME_ORACLE_AI_III_SPECIAL_BACK.jpg",
                         json.loads(saved_item["faces_json"])["back"])
        saved_image = self.db.one("SELECT id FROM asset_revisions WHERE item_id=? AND face='front' AND is_current=1", (old_item.id,))
        self.assertEqual(revision["id"], saved_image["id"])

    def test_fixed_catalog_registers_declared_binary_assets_without_private_files(self):
        checkout = self.root / "checkout"
        manifest = checkout / "aibp/ps/other/3b6e9d20/catalog.json"
        manifest.parent.mkdir(parents=True)
        manifest.write_text(json.dumps({"targets": ["3b6e9d20/07ca479b.bin"]}), encoding="utf-8")
        ensure_fixed_catalog(self.db, checkout)
        first_version = self.db.get_meta("catalog_source")["catalog_version"]
        row = self.db.one("SELECT * FROM catalog_items WHERE number='07ca479b.bin'")
        self.assertEqual({"front": "aibp/ps/other/3b6e9d20/07ca479b.bin"}, json.loads(row["faces_json"]))
        self.assertFalse(row["capture_required"])
        manifest.write_text(json.dumps({"targets": ["3b6e9d20/07ca479b.bin", "3b6e9d20/0a025c59.bin"]}), encoding="utf-8")
        ensure_fixed_catalog(self.db, checkout)
        self.assertNotEqual(first_version, self.db.get_meta("catalog_source")["catalog_version"])
        self.assertEqual(2, self.db.one("SELECT COUNT(*) n FROM catalog_items WHERE number LIKE '%.bin'")["n"])

    def test_package_binary_resource_import_and_install_preserves_bytes(self):
        target = "aibp/ps/other/3b6e9d20/07ca479b.bin"
        raw = b"opaque packaged resource\x00\xff"
        digest = hashlib.sha256(raw).hexdigest()
        manifest = {"format": "ato-asset-pack", "version": 3,
                    "items": [{"id": "binary", "cycle": "common", "module": "补充素材",
                               "name": "binary", "number": "binary", "sort_order": 0,
                               "capture_required": False, "faces": {"front": target}}],
                    "assets": [{"itemId": "binary", "face": "front", "member": target,
                                "originalName": "07ca479b.bin", "mimeType": "application/octet-stream",
                                "sha256": digest}]}
        pack = self.root / "binary.atopack"
        with zipfile.ZipFile(pack, "w") as archive:
            archive.writestr("manifest.json", json.dumps(manifest))
            archive.writestr(target, raw)
        result = import_package(self.db, self.library, pack)
        self.assertEqual(1, result["imported"])
        destination = self.root / "site"
        destination.mkdir()
        (destination / "index.html").write_text("ATO", encoding="utf-8")
        for child in ("aibp", "map", "story"):
            (destination / child).mkdir()
        apply_install(self.db, self.library, destination, [])
        self.assertEqual(raw, (destination / target).read_bytes())
        row = self.db.one("SELECT * FROM asset_revisions WHERE item_id='binary'")
        self.assertIsNone(ensure_preview(self.db, self.library, row["preview_path"]))
        self.assertEqual(0, import_package(self.db, self.library, pack)["imported"])
        with zipfile.ZipFile(pack, "w") as archive:
            archive.writestr("manifest.json", json.dumps(manifest))
            archive.writestr(target, b"corrupted")
        with self.assertRaisesRegex(ValueError, "校验失败"):
            import_package(self.db, self.library, pack)
        self.assertEqual(raw, (destination / target).read_bytes())

    def test_installer_generates_board_preview_and_keeps_unapproved_original(self):
        from app.card_previews import BOARD_SOURCE, preview_for
        item = CatalogItem(id="board-preview", cycle="common", module="决战版图", subgroup="",
                           name="board", number="board", sort_order=0, faces={"front": BOARD_SOURCE})
        apply_catalog(self.db, [item], {})
        image = self.image("board.png")
        raw = image.read_bytes()
        store_image(self.db, self.library, image, item.id, "front", "board.png", "image/png", "package", defer_preview=True)
        site = self.root / "site"
        site.mkdir()
        (site / "index.html").write_text("ATO", encoding="utf-8")
        for child in ("aibp", "map", "story"):
            (site / child).mkdir()
        apply_install(self.db, self.library, site, [])
        self.assertEqual(raw, (site / BOARD_SOURCE).read_bytes())
        preview = site / (BOARD_SOURCE + ".preview.jpg")
        self.assertEqual(preview_for(BOARD_SOURCE, raw), preview.read_bytes())
        preview.write_bytes(b"user preview")
        (site / BOARD_SOURCE).write_bytes(b"user original")
        apply_install(self.db, self.library, site, [])
        self.assertEqual(b"user original", (site / BOARD_SOURCE).read_bytes())
        self.assertEqual(b"user preview", preview.read_bytes())
        apply_install(self.db, self.library, site, [BOARD_SOURCE])
        self.assertEqual(raw, (site / BOARD_SOURCE).read_bytes())
        self.assertEqual(preview_for(BOARD_SOURCE, raw), preview.read_bytes())

    def test_install_official_text_without_requiring_unbundled_scans(self):
        from app.official_resources import DATA, LIBRARY, collect
        resources = self.library / LIBRARY
        data = resources / DATA
        data.parent.mkdir(parents=True)
        payload = {"books": [{"entries": [{"officialScan": {"src": "./data/ato-storybook-key-scans/c1-missing.jpg"}},
                                           {"officialScan": {"src": "./data/ato-storybook-key-scans/c1-present.jpg"}}]}]}
        data.write_text("window.STORYBOOK_OFFICIAL_DATA = " + json.dumps(payload) + ";", encoding="utf-8")
        scan = resources / "story/data/ato-storybook-key-scans/c1-present.jpg"
        scan.parent.mkdir()
        scan.write_bytes(self.image().read_bytes())
        with self.assertRaisesRegex(ValueError, "截图缺失"):
            collect(resources)
        site = self.root / "site"
        site.mkdir()
        (site / "index.html").write_text("ATO", encoding="utf-8")
        for child in ("aibp", "map", "story"):
            (site / child).mkdir()
        apply_install(self.db, self.library, site, [])
        self.assertEqual(data.read_bytes(), (site / DATA).read_bytes())
        self.assertEqual(scan.read_bytes(), (site / scan.relative_to(resources)).read_bytes())
        self.assertFalse((site / "story/data/ato-storybook-key-scans/c1-missing.jpg").exists())

    def test_custom_trait_template_upgrades_existing_catalog_without_losing_images(self):
        payload = fixed_catalog_payload()
        template = next(item for item in payload["items"] if item["number"] == "CUSTOM_TRAIT_BLANK")
        old_items = [CatalogItem(**item) for item in payload["items"] if item["id"] != template["id"]]
        old_source = {**payload["source"], "catalog_version": payload["source"]["catalog_version"].split("+custom-trait-blank")[0]}
        apply_catalog(self.db, old_items, old_source)
        existing = next(item for item in old_items if item.number == "COMMON_TR_001")
        revision = store_image(self.db, self.library, self.image(), existing.id, "front", "photo.png", "image/png")

        ensure_fixed_catalog(self.db)
        added = self.db.one("SELECT * FROM catalog_items WHERE id=?", (template["id"],))
        self.assertEqual(template["faces"], json.loads(added["faces_json"]))
        self.assertEqual(0, added["capture_required"])
        self.assertEqual(revision["id"], self.db.one(
            "SELECT id FROM asset_revisions WHERE item_id=? AND is_current=1", (existing.id,))["id"])
        ensure_fixed_catalog(self.db)
        self.assertEqual(1, self.db.one("SELECT COUNT(*) n FROM catalog_items WHERE id=?", (template["id"],))["n"])

    def test_custom_trait_template_exports_and_restores_at_its_runtime_path(self):
        from tools.build_fan_pack import Reporter, build as build_fan_pack

        payload = fixed_catalog_payload()
        template = next(item for item in payload["items"] if item["number"] == "CUSTOM_TRAIT_BLANK")
        item = CatalogItem(**template)
        apply_catalog(self.db, [item], payload["source"])
        source = self.image("custom_trait_blank.jpg")
        expected_bytes = source.read_bytes()
        target = item.faces["front"]
        project = self.root / "project"
        for child in ("map", "story", "technology"):
            (project / child).mkdir(parents=True)
        (project / target).parent.mkdir(parents=True)
        shutil.copyfile(source, project / target)
        store_image(self.db, self.library, source, item.id, "front", source.name, "image/jpeg")
        (project / "index.html").write_text("ATO", encoding="utf-8")
        library_pack = self.root / "library.atopack"
        export_package(self.db, self.library, library_pack, {"include_stories": False})
        project_pack = self.root / "project.atopack"
        with patch("tools.build_fan_pack.fixed_catalog_payload", return_value={"source": payload["source"], "items": [template]}):
            build_fan_pack(
                ato_root=project, output=project_pack, library_path=None, cycles=[], modules=[],
                complete_only=True, include_story_data=False, include_bgm=False, include_icons=False,
                include_story_files=False,
                official_story=False, official_scans=False, official_assets=False, skip_missing=False,
                force=False, dry_run=False, compression_name="store", verify_mode="full", verify_sample=32,
                reporter=Reporter(quiet=True),
            )
        for pack in (library_pack, project_pack):
            with self.subTest(export=pack.name), zipfile.ZipFile(pack) as archive:
                manifest = json.loads(archive.read("manifest.json"))
                self.assertEqual([item.id], [asset["itemId"] for asset in manifest["assets"]])
                self.assertEqual(target, manifest["assets"][0]["member"])
                self.assertEqual(item.faces, manifest["items"][0]["faces"])
                self.assertEqual(expected_bytes, archive.read(target))

        friend_library = self.root / "friend"
        for child in ("objects", "previews", "sources", "tmp", "exports", "backups"):
            (friend_library / child).mkdir(parents=True, exist_ok=True)
        friend = Database(friend_library / "library.sqlite3")
        self.assertEqual(1, import_package(friend, friend_library, project_pack)["imported"])
        (project / target).unlink()
        self.assertEqual(1, apply_install(friend, friend_library, project, [])["installed"])
        self.assertEqual(expected_bytes, (project / target).read_bytes())

    def test_full_pack_uses_current_format_and_project_overlay(self):
        apk = self.root / "source.apk"
        overlay = self.root / "overlay"
        destination = self.root / "current.atopack"
        board = overlay / "ss" / "battle-board" / "battle-board.jpg"
        board.parent.mkdir(parents=True)
        board.write_bytes(b"current battle board")
        stories = {"books": [{"id": "c1", "entries": [{"id": "1", "chapterKey": "main"}]}]}
        entities = {"entities": [{"id": "apostle-1", "name": "Test Apostle"}]}
        with zipfile.ZipFile(apk, "w") as archive:
            archive.writestr(
                "assets/web/story/data/storybook-data.js",
                f"window.STORYBOOK_DATA = {json.dumps(stories)};",
            )
            archive.writestr(
                "assets/web/story/data/entity-index.json",
                json.dumps(entities),
            )
        catalog = {
            "source": {"catalog_version": "test-current"},
            "items": [{
                "id": "common:battle-board",
                "cycle": "common",
                "module": "决战版图",
                "subgroup": "战斗版图",
                "name": "决战版图",
                "number": "battle-board",
                "sort_order": 1,
                "faces": {"front": "ss/battle-board/battle-board.jpg"},
                "capture_required": True,
            }],
        }
        with patch("tools.build_full_pack.fixed_catalog_payload", return_value=catalog):
            result = build_full_pack(apk, destination, overlay)
        self.assertEqual(1, result["assets"])
        self.assertEqual(1, result["entities"])
        with zipfile.ZipFile(destination) as archive:
            manifest = json.loads(archive.read("manifest.json"))
            self.assertEqual(2, manifest["version"])
            self.assertEqual("story/entity-index.json", manifest["storyFiles"][0]["member"])
            self.assertEqual(b"current battle board", archive.read(manifest["assets"][0]["member"]))

        # An old APK must also export into the new directory, without requiring
        # users to rebuild the APK just to migrate their existing artwork.
        board.unlink()
        with zipfile.ZipFile(apk, "a") as archive:
            archive.writestr("assets/web/ss/battle-board.jpg", b"legacy APK board")
        with patch("tools.build_full_pack.fixed_catalog_payload", return_value=catalog):
            build_full_pack(apk, destination, overlay)
        with zipfile.ZipFile(destination) as archive:
            self.assertEqual(b"legacy APK board", archive.read("ss/battle-board/battle-board.jpg"))

    def test_story_import_split_merge(self):
        source = self.root / "story.txt"
        source.write_text("001：开始\n第一段正文。\n\n002：继续\n第二段正文。", encoding="utf-8")
        result = import_story(self.db, self.library, source, "c1", "测试故事", "main", "正文")
        self.assertEqual(2, result["segments"])
        rows = story_segments(self.db, "c1")
        new_id = split_segment(self.db, rows[0]["id"], 3)
        self.assertTrue(new_id)
        self.assertEqual(3, len(story_segments(self.db, "c1")))
        merge_next_segment(self.db, rows[0]["id"])
        self.assertEqual(2, len(story_segments(self.db, "c1")))
        rows = story_segments(self.db, "c1")
        self.db.execute("UPDATE story_segments SET reviewed=1 WHERE id=?", (rows[0]["id"],))
        shared = storybook_payload(self.db, reviewed_only=True, omit_empty=True)
        self.assertEqual(1, len(shared["books"][0]["entries"]))

    def test_database_migrates_legacy_story_metadata_column(self):
        legacy_path = self.root / "legacy.sqlite3"
        with closing(sqlite3.connect(legacy_path)) as conn:
            conn.execute("""CREATE TABLE story_segments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                book_id TEXT NOT NULL,
                chapter_key TEXT NOT NULL DEFAULT 'main',
                chapter_title TEXT NOT NULL DEFAULT '正文',
                entry_number TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                body TEXT NOT NULL,
                sort_order INTEGER NOT NULL,
                reviewed INTEGER NOT NULL DEFAULT 0
            )""")
        migrated = Database(legacy_path)
        columns = migrated.all("PRAGMA table_info(story_segments)")
        self.assertIn("metadata_json", {column["name"] for column in columns})

    def test_database_migrates_legacy_pending_import_seq(self):
        """老素材库缺 pending_files.import_seq 时也要能打开。

        SCHEMA 里的 pending_status_idx 引用这个列，而 executescript(SCHEMA) 跑在加列迁移
        之前——索引留在 SCHEMA 里会让 Database() 直接抛 no such column: import_seq，
        老库连启动都启动不了（实测：D:\\delete 那份库就是这种老库）。
        """
        legacy_path = self.root / "legacy-pending.sqlite3"
        with closing(sqlite3.connect(legacy_path)) as conn:
            conn.execute("""CREATE TABLE pending_files (
                id TEXT PRIMARY KEY,
                stored_path TEXT NOT NULL,
                original_name TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                size INTEGER NOT NULL,
                suggested_item_id TEXT,
                suggested_face TEXT,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )""")
            conn.execute(
                "INSERT INTO pending_files (id, stored_path, original_name, mime_type, size)"
                " VALUES ('p1', 'objects/aa/x.jpg', 'x.jpg', 'image/jpeg', 10)"
            )
            # DDL 在 sqlite3 里是自动提交的，DML 不是：不显式 commit，关连接就回滚了。
            conn.commit()
        migrated = Database(legacy_path)
        columns = {column["name"] for column in migrated.all("PRAGMA table_info(pending_files)")}
        self.assertIn("import_seq", columns)
        row = migrated.one("SELECT import_seq FROM pending_files WHERE id='p1'")
        self.assertGreater(row["import_seq"], 0)
        indexes = {index["name"] for index in migrated.all("PRAGMA index_list(pending_files)")}
        self.assertIn("pending_status_idx", indexes)

    def test_scanned_pdf_is_rejected(self):
        from pypdf import PdfWriter
        source = self.root / "scan.pdf"
        writer = PdfWriter()
        writer.add_blank_page(width=600, height=800)
        with source.open("wb") as output:
            writer.write(output)
        with self.assertRaisesRegex(ValueError, "不支持扫描图片 OCR"):
            extract_text(source)

    def test_package_roundtrip_and_compat(self):
        store_image(self.db, self.library, self.image(), self.item.id, "front", "photo.png", "image/png")
        self.db.execute("INSERT INTO skipped_faces(item_id,face) VALUES(?,?)", (self.item.id, "back"))
        pack = self.library / "exports" / "test.atopack"
        result = export_package(self.db, self.library, pack)
        self.assertEqual(1, result["assets"])
        with zipfile.ZipFile(pack) as archive:
            # .atopack keeps the original project tree and filename rather
            # than replacing them with an opaque hash-based member name.
            self.assertIn("assets/test/001-front.jpg", archive.namelist())
        inspection = inspect_package(self.db, pack)
        self.assertEqual(1, inspection["summary"]["same"])
        self.assertEqual({"add": 0, "replace": 0}, inspection["stories"])
        target_library = self.root / "friend"
        for child in ("objects", "previews", "sources", "tmp", "exports", "backups"):
            (target_library / child).mkdir(parents=True, exist_ok=True)
        friend = Database(target_library / "library.sqlite3")
        imported = import_package(friend, target_library, pack)
        self.assertEqual(1, imported["imported"])
        self.assertEqual(1, friend.one("SELECT COUNT(*) n FROM skipped_faces")["n"])
        restored = friend.one("SELECT * FROM asset_revisions WHERE is_current=1")
        deferred_preview = target_library / restored["preview_path"]
        self.assertFalse(deferred_preview.exists())
        self.assertIsNone(restored["width"])
        self.assertEqual(deferred_preview, ensure_preview(friend, target_library, restored["preview_path"]))
        self.assertTrue(deferred_preview.is_file())
        plan_root = self.root / "friend-ato"
        for child in ("aibp", "map", "story", "technology"):
            (plan_root / child).mkdir(parents=True)
        (plan_root / "index.html").write_text("ATO", encoding="utf-8")
        restored_plan = install_plan(friend, target_library, plan_root)
        self.assertTrue(restored_plan["files"][0]["source"].startswith("objects/"))
        self.assertTrue(restored_plan["files"][0]["direct_copy"])
        restored_apply = apply_install(friend, target_library, plan_root, [])
        self.assertEqual(1, restored_apply["installed"])
        self.assertEqual(1, install_plan(friend, target_library, plan_root)["summary"]["same"])
        compat = self.library / "exports" / "compat.zip"
        export_compat(self.db, self.library, compat)
        with zipfile.ZipFile(compat) as archive:
            self.assertIn("assets/test/001-front.jpg", archive.namelist())
            self.assertEqual(b"\xff\xd8", archive.read("assets/test/001-front.jpg")[:2])

    def test_package_roundtrip_includes_entity_biographies(self):
        self.db.execute(
            "INSERT INTO story_books(id,title,source_name,source_path,status) VALUES(?,?,?,?,?)",
            ("c1", "Test Story", "test", "", "review"),
        )
        self.db.execute(
            """INSERT INTO story_segments(
            book_id,chapter_key,chapter_title,entry_number,title,body,sort_order,reviewed
            ) VALUES(?,?,?,?,?,?,?,?)""",
            ("c1", "main", "Story", "0001", "Start", "Hero enters.", 0, 1),
        )
        ato_source = self.root / "source-ato"
        (ato_source / "story/data").mkdir(parents=True)
        entity_payload = {
            "generatedAt": "test",
            "entityCount": 1,
            "entities": [{
                "id": "hero",
                "name": "Hero",
                "matchAliases": ["Hero"],
                "intro": "The test hero.",
            }],
        }
        (ato_source / "story/data/entity-index.json").write_text(
            json.dumps(entity_payload, ensure_ascii=False),
            encoding="utf-8",
        )

        pack = self.library / "exports" / "entities.atopack"
        exported = export_package(self.db, self.library, pack, ato_root=ato_source)
        self.assertTrue(exported["entity_index"])
        inspected = inspect_package(self.db, pack, verify_hashes=True)
        self.assertEqual({"included": True, "entity_count": 1}, inspected["entity_index"])
        with zipfile.ZipFile(pack) as archive:
            self.assertIn("story/entity-index.json", archive.namelist())
            manifest = json.loads(archive.read("manifest.json"))
            self.assertEqual(2, manifest["version"])

        friend_library = self.root / "entity-friend"
        for child in ("objects", "previews", "sources", "tmp", "exports", "backups"):
            (friend_library / child).mkdir(parents=True, exist_ok=True)
        friend = Database(friend_library / "library.sqlite3")
        imported = import_package(friend, friend_library, pack)
        self.assertTrue(imported["entity_index_imported"])
        self.assertTrue((friend_library / "sources/story/entity-index.json").is_file())

        install_root = self.root / "entity-ato"
        for child in ("aibp", "map", "story", "technology"):
            (install_root / child).mkdir(parents=True)
        (install_root / "index.html").write_text("ATO", encoding="utf-8")
        plan = install_plan(friend, friend_library, install_root)
        targets = {entry["target"] for entry in plan["files"]}
        self.assertIn("story/data/entity-index.json", targets)
        self.assertIn("story/data/entity-index.js", targets)
        apply_install(friend, friend_library, install_root, [])
        installed_js = (install_root / "story/data/entity-index.js").read_text(encoding="utf-8")
        self.assertIn("window.STORY_ENTITY_INDEX", installed_js)
        self.assertIn('"id": "hero"', installed_js)

        compat = friend_library / "exports" / "entities-compat.zip"
        compat_result = export_compat(friend, friend_library, compat)
        self.assertTrue(compat_result["entity_index"])
        with zipfile.ZipFile(compat) as archive:
            self.assertIn("story/data/storybook-data.js", archive.namelist())
            self.assertIn("story/data/entity-index.json", archive.namelist())
            self.assertIn("story/data/entity-index.js", archive.namelist())

    def test_v2_story_package_requires_entity_biographies(self):
        pack = self.library / "tmp" / "missing-entities.atopack"
        with zipfile.ZipFile(pack, "w", allowZip64=True) as archive:
            archive.writestr("manifest.json", json.dumps({
                "format": "ato-asset-pack",
                "version": 2,
                "items": [],
                "assets": [],
                "stories": {"books": [{"id": "c1", "title": "Story", "entries": []}]},
                "storyFiles": [],
            }))
        with self.assertRaisesRegex(ValueError, "没有人物小传索引"):
            inspect_package(self.db, pack)

    def test_entity_index_can_be_loaded_from_runtime_javascript(self):
        ato = self.root / "js-only-ato"
        target = ato / "story/data/entity-index.js"
        target.parent.mkdir(parents=True)
        target.write_text(
            '(function () {\n  window.STORY_ENTITY_INDEX = {"entities":[{"id":"hero","name":"Hero"}]};\n})();\n',
            encoding="utf-8",
        )
        entity_index = find_entity_index(self.library, ato)
        self.assertIsNotNone(entity_index)
        self.assertEqual(1, entity_index.entity_count)

    def test_package_story_roundtrip_preserves_subchapter_metadata(self):
        pack = self.library / "tmp" / "stories.atopack"
        story_entry = {
            "key": "c4-mnemos-M001",
            "id": "M001",
            "title": "M001",
            "entryType": "number",
            "chapterKey": "mnemos-breakthroughs",
            "chapter": "回忆突破",
            "encounterKey": "第三个愿望-the-third-wish",
            "encounter": "第三个愿望 (The Third Wish)",
            "section": "第三个愿望 (The Third Wish)",
            "order": 123,
            "line": 42,
            "links": ["0123"],
            "text": "测试正文",
        }
        with zipfile.ZipFile(pack, "w", allowZip64=True) as archive:
            archive.writestr("manifest.json", json.dumps({
                "format": "ato-asset-pack", "version": 1, "items": [], "assets": [],
                "stories": {
                    "generatedAt": "fixture",
                    "books": [{
                        "id": "c4", "title": "测试 C4", "entryCount": 1,
                        "chapters": [{"key": "mnemos-breakthroughs", "title": "回忆突破"}],
                        "entries": [story_entry],
                    }],
                },
            }, ensure_ascii=False))

        imported = import_package(self.db, self.library, pack)
        self.assertEqual(1, imported["stories_imported"])
        restored = storybook_payload(self.db, reviewed_only=True)["books"][0]["entries"][0]
        self.assertEqual(story_entry, restored)

        ato = self.root / "story-ato"
        for child in ("aibp", "map", "story", "technology"):
            (ato / child).mkdir(parents=True)
        (ato / "index.html").write_text("ATO", encoding="utf-8")
        apply_install(self.db, self.library, ato, [])
        installed = (ato / "story/data/storybook-data.js").read_text(encoding="utf-8")
        self.assertIn('"encounterKey":"第三个愿望-the-third-wish"', installed)
        self.assertIn('"links":["0123"]', installed)

        entity_index = self.library / "sources/story/entity-index.json"
        entity_index.parent.mkdir(parents=True, exist_ok=True)
        entity_index.write_text(
            json.dumps({
                "entityCount": 1,
                "entities": [{"id": "test", "name": "Test", "intro": "Test biography"}],
            }),
            encoding="utf-8",
        )
        exported = self.library / "exports" / "stories-roundtrip.atopack"
        export_package(self.db, self.library, exported)
        with zipfile.ZipFile(exported) as archive:
            manifest = json.loads(archive.read("manifest.json"))
        exported_entry = manifest["stories"]["books"][0]["entries"][0]
        self.assertEqual(story_entry, exported_entry)

    def test_package_backfills_story_metadata_without_replacing_body(self):
        self.db.execute(
            "INSERT INTO story_books(id,title,source_name,source_path,status) VALUES(?,?,?,?,?)",
            ("c4", "本地 C4", "旧资料包", "", "review"),
        )
        self.db.execute(
            """INSERT INTO story_segments(
            book_id,chapter_key,chapter_title,entry_number,title,body,sort_order,reviewed
            ) VALUES(?,?,?,?,?,?,?,?)""",
            ("c4", "mnemos-breakthroughs", "回忆突破", "M001", "M001", "本地校对正文", 0, 1),
        )
        pack = self.library / "tmp" / "backfill.atopack"
        with zipfile.ZipFile(pack, "w", allowZip64=True) as archive:
            archive.writestr("manifest.json", json.dumps({
                "format": "ato-asset-pack", "version": 1, "items": [], "assets": [],
                "stories": {"books": [{
                    "id": "c4", "title": "包内 C4", "entries": [{
                        "key": "c4-mnemos-M001", "id": "M001", "title": "M001",
                        "chapterKey": "mnemos-breakthroughs", "chapter": "回忆突破",
                        "encounterKey": "第三个愿望-the-third-wish",
                        "encounter": "第三个愿望 (The Third Wish)",
                        "links": ["0123"], "text": "包内正文",
                    }],
                }]},
            }, ensure_ascii=False))

        imported = import_package(self.db, self.library, pack, replace=False)
        self.assertEqual(1, imported["stories_imported"])
        restored = storybook_payload(self.db, reviewed_only=True)["books"][0]["entries"][0]
        self.assertEqual("本地校对正文", restored["text"])
        self.assertEqual("第三个愿望-the-third-wish", restored["encounterKey"])
        self.assertEqual(["0123"], restored["links"])

    def test_import_package_retires_obsolete_scan_item_without_deleting_assets(self):
        obsolete = CatalogItem(
            id="c3:aibp:hypertime-oracle-ai:hypertime-oracle-ai-iii-007",
            cycle="c3", module="AIBP", subgroup="HYPERTIME_ORACLE / AI",
            name="旧 AI III 007", number="HYPERTIME_ORACLE_AI_III_007", sort_order=7,
            faces={"front": "aibp/ps/HYPERTIME_ORACLE/HYPERTIME_ORACLE_AI_III_007.jpg"},
        )
        apply_catalog(self.db, [self.item, obsolete], {"apk": "test.apk", "stories": [], "aibp_enemies": 1})
        store_image(self.db, self.library, self.image(), obsolete.id, "front", "old.png", "image/png")
        pack = self.library / "tmp" / "retire.atopack"
        with zipfile.ZipFile(pack, "w", allowZip64=True) as archive:
            archive.writestr("manifest.json", json.dumps({
                "format": "ato-asset-pack", "version": 1, "items": [], "assets": [],
                "stories": {"books": []}, "retiredItems": [obsolete.id],
            }))
        import_package(self.db, self.library, pack)
        self.assertEqual(0, self.db.one("SELECT capture_required FROM catalog_items WHERE id=?", (obsolete.id,))["capture_required"])
        self.assertEqual(1, self.db.one("SELECT COUNT(*) n FROM asset_revisions WHERE item_id=?", (obsolete.id,))["n"])

    def test_install_preview_apply_and_backup(self):
        store_image(self.db, self.library, self.image(), self.item.id, "front", "photo.png", "image/png")
        ato = self.root / "ato"
        for child in ("aibp", "map", "story", "technology"):
            (ato / child).mkdir(parents=True)
        (ato / "index.html").write_text("ATO", encoding="utf-8")
        plan = install_plan(self.db, self.library, ato)
        self.assertEqual(1, plan["summary"]["add"])
        result = apply_install(self.db, self.library, ato, [])
        self.assertEqual(1, result["installed"])
        target = ato / "assets/test/001-front.jpg"
        target.write_bytes(b"old")
        replace_plan = install_plan(self.db, self.library, ato)
        self.assertEqual(1, replace_plan["summary"]["replace"])
        result = apply_install(self.db, self.library, ato, ["assets/test/001-front.jpg"])
        self.assertTrue(result["backup"])
        self.assertTrue(any((self.library / "backups").rglob("001-front.jpg")))

    def test_web_ui_has_safe_one_click_install_actions(self):
        static = Path(__file__).resolve().parents[1] / "static"
        html = (static / "index.html").read_text(encoding="utf-8")
        script = (static / "app.js").read_text(encoding="utf-8")
        styles = (static / "styles.css").read_text(encoding="utf-8")
        self.assertIn('id="captureInstall"', html)
        self.assertIn('id="previewInstall" class="button install-cta', html)
        self.assertIn("一键导入并添加到原项目", script)
        self.assertIn("一键添加到原项目", script)
        self.assertIn("replacements:[]", script)
        self.assertIn(".install-cta", styles)


@unittest.skipUnless(APK.is_file(), "APK fixture not available")
class ApkCatalogTests(unittest.TestCase):
    def test_apk_catalog_shape_and_privacy(self):
        items, source = CatalogBuilder(str(APK)).build()
        self.assertEqual(4645, source["source_images"])
        self.assertEqual(19, source["aibp_enemies"])
        self.assertEqual({"c1", "c1.5", "c2", "c2.5", "c3", "c4", "c5"}, {book["id"] for book in source["stories"]})
        self.assertGreater(len(items), 2000)
        self.assertFalse(any("duplicate" in path.lower() or "partial" in path.lower() for item in items for path in item.faces.values()))
        serialized = json.dumps(source, ensure_ascii=False)
        self.assertNotIn("entries", serialized)
        self.assertNotIn("text", serialized)


if __name__ == "__main__":
    unittest.main()
