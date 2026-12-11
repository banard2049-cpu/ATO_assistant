"""线索卡（``assets/clues/c[1-5]/*.png``）：随 .atopack 分发的剧情线索卡图。

程序包（便携版 / Docker / APK）都不带这些卡图：它们是从原书扫描件裁切出来的游戏素材，
按仓库的版权约定只留在本地，不进版本库（``.gitignore`` 的 ``*.png`` 与 ``/assets/*``）。
这里让素材库把 ``assets/clues/{c1..c5}/`` 下的 PNG 原样写进 .atopack 的 ``clueFiles``
段，导入后再由「分享与安装」落回同目录；Android 端 AtopackStore 按同一段解包到 web 根
目录的 ``assets/clues/c[1-5]/``，因此主控台按 ``./assets/clues/c1/c1-AC0053.png``
（数据里的 ``front`` / ``back`` 字段）取图时不用额外配置。

``clueFiles`` 与 ``bgmFiles`` / ``iconFiles`` / ``crypticFiles`` 一样是附加字段（不改变
资料包版本号），老版本读取方会直接忽略它。同目录的 ``clue-data.js`` / ``clue-groups.json``
/ ``manifest.json`` / ``clue-acquisition.csv`` 是程序数据（随源码与程序包发布），
收集器只认 ``c[1-5]/`` 目录里的 ``.png``，这些文件一个都不收。
"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path

from .official_assets import directory as official_directory

CLUE_DIR = "assets/clues"
LIBRARY = Path("sources/clues")
CLUE_SUFFIXES = (".png",)
# 单张卡图实测 0.7–1.2MB（646×992）：留足余量，8MB 足够拦住误放的整页扫描件。
MAX_FILE_BYTES = 8 * 1024 * 1024
# 目前 5 个循环共 230 张（正面 + 卡背）；上限留一倍以上，够后面几个循环扩。
MAX_FILES = 512

# 目录名与文件名前缀必须是同一个循环：``c1/c2-xxxx.png`` 这种错位一律不收（页面按
# ``assets/clues/<循环>/<循环>-<编号>.png`` 取图，错位的那张永远取不到）。
_TARGET = re.compile(
    r"assets/clues/(?P<cycle>c[1-5])/(?P=cycle)-[A-Za-z0-9][A-Za-z0-9._-]*\.png"
)
_MIME = {".png": "image/png"}
# 只扫这五个循环目录：assets/clues/ 下别处（将来可能有的子目录）都不算线索卡。
CYCLES = ("c1", "c2", "c3", "c4", "c5")


def allowed_target(target: str) -> bool:
    return bool(_TARGET.fullmatch(str(target or "")))


def mime_for(target: str) -> str:
    return _MIME.get(Path(str(target)).suffix.lower(), "application/octet-stream")


def _collect(folder: Path) -> list[tuple[str, Path]]:
    """挑出 ``c[1-5]/`` 下符合命名规范的 PNG；其它文件一律忽略。"""
    files: list[tuple[str, Path]] = []
    for cycle in CYCLES:
        directory = folder / cycle
        if not directory.is_dir():
            continue
        for path in sorted(directory.iterdir(), key=lambda item: item.name.lower()):
            if path.is_dir() or path.suffix.lower() not in CLUE_SUFFIXES:
                continue
            target = f"{CLUE_DIR}/{cycle}/{path.name}"
            if not allowed_target(target):
                continue
            if path.stat().st_size > MAX_FILE_BYTES:
                raise ValueError(f"线索卡过大（上限 {MAX_FILE_BYTES // (1024 * 1024)}MB）：{target}")
            files.append((target, path))
            if len(files) > MAX_FILES:
                raise ValueError(f"线索卡数量超过 {MAX_FILES} 张上限")
    return files


def collect(
    root: Path | None, *, official_assets: bool = False, fallback_library: Path | None = None,
) -> list[tuple[str, Path]]:
    """收集工程线索卡，按目标路径叠加启用的官中卡图。"""
    files = _collect(Path(root) / CLUE_DIR) if root is not None else []
    if not files and fallback_library is not None:
        files = collect_library(fallback_library)
    overlay = official_directory(root) if official_assets else None
    if overlay is None:
        return files
    by_target = dict(files)
    by_target.update(_collect(overlay / CLUE_DIR))
    if len(by_target) > MAX_FILES:
        raise ValueError(f"线索卡数量超过 {MAX_FILES} 张上限")
    return sorted(by_target.items(), key=lambda item: item[0].lower())


def collect_library(library: Path) -> list[tuple[str, Path]]:
    """素材库中已导入的线索卡，安装时从素材库复制回工程目录。"""
    return _collect(Path(library) / LIBRARY / CLUE_DIR)


def add_to_archive(
    archive, manifest: dict, root: Path | None, fallback_library: Path | None = None,
    fallback_archive=None, fallback_prefix: str = "", *, official_assets: bool = False,
) -> int:
    """把线索卡写进资料包；没有本地副本时可从素材库或底包里已有的副本读取。

    ``fallback_archive`` 给「增量刷新底包」的路径用（``update_full_pack``）：工程目录与
    素材库都没有这批图时，底包里已经有的那一份就是当前的权威内容，不能被这次更新丢掉。
    """
    files = collect(root, official_assets=official_assets, fallback_library=fallback_library)
    archive_targets: list[str] = []
    if not files and fallback_archive is not None:
        archive_targets = sorted({
            name[len(fallback_prefix):] for name in fallback_archive.namelist()
            if name.startswith(fallback_prefix) and allowed_target(name[len(fallback_prefix):])
        })
        if len(archive_targets) > MAX_FILES:
            raise ValueError(f"线索卡数量超过 {MAX_FILES} 张上限")
    if not files and not archive_targets:
        manifest.pop("clueFiles", None)
        return 0
    entries = []
    for target, path in files + [(target, None) for target in archive_targets]:
        if path is None:
            member = fallback_prefix + target
            try:
                info = fallback_archive.getinfo(member)
            except KeyError as exc:
                raise ValueError(f"底包中缺少线索卡：{target}") from exc
            if info.file_size > MAX_FILE_BYTES:
                raise ValueError(f"线索卡过大：{target}")
            raw = fallback_archive.read(member)
        else:
            raw = path.read_bytes()
        archive.writestr(target, raw)
        entries.append({
            "target": target,
            "member": target,
            "sha256": hashlib.sha256(raw).hexdigest(),
            "bytes": len(raw),
            "mimeType": mime_for(target),
        })
    manifest["clueFiles"] = entries
    return len(entries)


def checked_bytes(archive, item: dict) -> bytes:
    target = str(item.get("target") or "")
    if not allowed_target(target) or item.get("member") != target:
        raise ValueError(f"不支持的线索卡路径：{target}")
    try:
        info = archive.getinfo(target)
    except KeyError as exc:
        raise ValueError(f"资料包中缺少线索卡：{target}") from exc
    if info.file_size > MAX_FILE_BYTES:
        raise ValueError(f"线索卡过大：{target}")
    raw = archive.read(target)
    if "bytes" in item and (not isinstance(item["bytes"], int) or isinstance(item["bytes"], bool)
                            or item["bytes"] != len(raw)):
        raise ValueError(f"线索卡大小不符：{target}")
    if hashlib.sha256(raw).hexdigest() != item.get("sha256"):
        raise ValueError(f"线索卡校验失败：{target}")
    return raw


def import_resources(archive, manifest: dict, library: Path, replace: bool) -> int:
    """把资料包里的线索卡存进素材库（等待「分享与安装」落回工程目录）。"""
    imported = 0
    for item in manifest.get("clueFiles", []) or []:
        raw = checked_bytes(archive, item)
        target = Path(library) / LIBRARY / str(item["target"])
        if target.exists() and not replace:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        imported += 1
    return imported
