from __future__ import annotations

import os
import json
import re
import shutil
import stat
import sys
import tarfile
import urllib.request
import zipfile
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[2]
TOOLS_ROOT = PROJECT_ROOT / "tools"
CACHE_ROOT = TOOLS_ROOT / ".packaging-cache"
EXPORT_ROOT = PROJECT_ROOT / "export"

# 本地私有产物：这些文件被 .gitignore 留在工作目录里（*.atopack、/tmp/、/logs/ 等），
# 但打包走的是 os.walk()、不看 Git 清单，所以必须在这里独立排除。分成两组常量是为了
# 让 audit_export_tree() 能用同一份清单独立复核：即使排除规则被绕过，审计也要报错。
#
# 私藏资料包（使用者自备的素材包）及其写一半的 .partial 副本：按扩展名封杀，不按
# 「personal.*」这类文件名，改名后仍挡得住，也不会误伤同名的程序文件。
PRIVATE_PACK_SUFFIXES = (".atopack", ".atopack.partial")
# 顶层本地草稿 / 运行期目录：tmp/ 放一次性排查草稿（router.php 也把 tmp 当私有目录，
# 直接拒绝访问），logs/ 与 log/ 放运行日志，.claude/ 是同类的本机工具残留目录
# （与已在 BLOCKED_TOP 里的 .agents/.codex 同类）。
LOCAL_SCRATCH_TOP = {".claude", "log", "logs", "tmp", "output", "outputs"}
# 官中图片由 .atopack 导出器按需读取，不能随着便携版 / Docker / APK 的源码树发布。
PRIVATE_ASSET_TOP = {"official-assets"}
# 图标提取工作区：截图、灰度掩膜、位图变体与提取脚本都在这里，是从原 App 里提取界面
# 素材的本地草稿，整棵都不能随程序包发布（发布走的 os.walk 不看 Git，必须在这里挡）。
ICON_SOURCE_TOP = {"icon-extract"}
# 编辑器 / 操作系统 / 运行时残留：.ds_store 原已在文件名表里，这里补齐同类的 Windows
# 版文件与 Python 字节码缓存目录（.gitignore 的「Local/editor/runtime files」一节）。
LOCAL_SCRATCH_LEAVES = {"__pycache__", "desktop.ini", "thumbs.db"}

BLOCKED_TOP = {
    ".git", ".github", ".agents", ".codex", ".idea", ".vscode",
    "asset-studio", "official-assets", "dist", "export", "release", "releases", "node_modules",
    # tests/ 是仓库根目录的开发测试（agent 回归测试同样住在这里），不是运行时要用的
    # 东西：它们既没有理由进便携版 ZIP / Docker 镜像，也没有理由进 APK。
    "tests", "docs",
} | LOCAL_SCRATCH_TOP | ICON_SOURCE_TOP
BLOCKED_LEAVES = {
    ".ds_store", ".gitattributes", ".gitignore", "dockerfile",
    "docker-compose.yml", "docker-compose.yaml",
    # 本机 Docker 部署脚本都归在这里：docker-compose.yml 与曾经的 NAS 变体
    # docker-compose.nas.yml。两者都是受跟踪文件，.gitignore 不管它们，只能在
    # 这里封杀。nas.yml 已删除（与 docker-compose.yml 逐行重复，唯一差异是容器名），
    # 这条规则留着防它被误恢复后跟着整包发出去。
    "docker-compose.nas.yml",
} | LOCAL_SCRATCH_LEAVES
BLOCKED_SUFFIXES = (
    ".backup", ".bak", ".tmp", ".log", ".lock", ".atoback",
    ".atoback.partial", ".docx",
) + PRIVATE_PACK_SUFFIXES

# 主控台 BGM：程序（assets/bgm/*.js）随包发布，音频文件由使用者自备，
# 通过 asset-studio 的资料包或手动放置安装，不进便携版 / Docker / APK。
# 根目录 bgm/ 是早期版本的位置，这里一并排除，避免旧副本混进发布包。
BGM_MEDIA_DIR = "assets/bgm"
LEGACY_BGM_MEDIA_DIR = "bgm"
BGM_MEDIA_SUFFIXES = (
    ".mp3", ".ogg", ".m4a", ".aac", ".wav", ".flac", ".opus", ".wma",
)

# 主控台界面图标：字形同样由使用者自备，通过 asset-studio 的资料包（iconFiles 段）
# 或手动放置安装，不进便携版 / Docker / APK。这一目录里没有随包发布的程序代码
# （BGM 那边还有 bgm.js / manifest.js 要留着），所以连清单一起整目录排除。
ICON_MEDIA_DIR = "assets/icons"
TECH_RULE_ICON_ATLAS = "technology/images/tech-rule-icons.png"

# 密语字形（巴别语／塞壬语）：同样是使用者自备的素材，通过 asset-studio 的资料包
# （crypticFiles 段）分发，不进便携版 / Docker / APK。目录里的 glyph-catalog.js 是程序代码、
# 随源码发布，所以这里只按后缀封杀 PNG，不整目录排除（与 ICON_MEDIA_DIR 的处理不同）。
CRYPTIC_MEDIA_DIR = "story/assets/cryptic/glyphs"
CRYPTIC_MEDIA_SUFFIXES = (".png",)

# C5 补充页扫描：只作为资料包的图片素材分发（asset-studio 的固定清单已登记），
# 不进便携版 / Docker / APK；六个战斗的原页 174-185 已由裁好的版图取代并删除。
C5_SUPPLEMENT_PAGES_DIR = "story/images/c5/supplement-pages"

# 线索卡（assets/clues/c1..c5/*.png，主线剧情卡面 + 卡背）：从原书扫描件裁切出来的
# 版权素材，通过 asset-studio 的资料包（clueFiles 段）分发，不进便携版 / Docker / APK。
# 同目录的 clue-data.js / clue-groups.json / manifest.json / clue-acquisition.csv 是程序
# 数据（主控台要按它渲染线索区），必须照旧进包，所以这里只按目录 + 后缀封杀 PNG。
CLUE_MEDIA_DIR = "assets/clues"
CLUE_MEDIA_CYCLES = ("c1", "c2", "c3", "c4", "c5")
CLUE_MEDIA_SUFFIXES = (".png",)

# Optional mixed-media mapping contains private source excerpts; PNGs are local
# book crops. Ship the renderer and CSS as code, keep these materials local.
MIXED_MEDIA_DIR = "story/assets/mixed-media"


def is_mixed_media_material(relative: Path) -> bool:
    parts = [part.lower() for part in relative.parts]
    return (
        len(parts) >= 4
        and "/".join(parts[:3]) == MIXED_MEDIA_DIR
        and parts[3] in {"mapping.js", "images"}
    )

LICENSE_FILENAME = "LICENSE"
LICENSE_MARKERS = (
    "PolyForm Noncommercial License 1.0.0",
    "Required Notice: Copyright 2026 banard",
)


def is_bgm_media(relative: Path) -> bool:
    parts = [part.lower() for part in relative.parts]
    if not parts or relative.suffix.lower() not in BGM_MEDIA_SUFFIXES:
        return False
    if parts[0] == LEGACY_BGM_MEDIA_DIR:
        return True
    return len(parts) >= 3 and parts[0] == "assets" and "/".join(parts[:2]) == BGM_MEDIA_DIR


def is_icon_media(relative: Path) -> bool:
    """界面字形与科技规则图集由资料包分发。"""
    parts = [part.lower() for part in relative.parts]
    return parts[:2] == ["assets", "icons"] or "/".join(parts) == TECH_RULE_ICON_ATLAS


def is_cryptic_media(relative: Path) -> bool:
    """story/assets/cryptic/glyphs/ 下的字形 PNG：由资料包通道分发（同目录的 .js 是源码）。"""
    relative_lower = Path(*[part.lower() for part in relative.parts])
    return (
        relative_lower.suffix.lower() in CRYPTIC_MEDIA_SUFFIXES
        and relative_lower.parent.as_posix() == CRYPTIC_MEDIA_DIR
    )


def is_c5_supplement_page(relative: Path) -> bool:
    """story/images/c5/supplement-pages/ 下的整页扫描：只走资料包，不进程序包。"""
    relative_lower = Path(*[part.lower() for part in relative.parts])
    return relative_lower.parent.as_posix() == C5_SUPPLEMENT_PAGES_DIR


def is_clue_media(relative: Path) -> bool:
    """assets/clues/c[1-5]/ 下的线索卡图：由资料包通道分发（同目录的 .js/.json 是程序数据）。"""
    parts = [part.lower() for part in relative.parts]
    return (
        relative.suffix.lower() in CLUE_MEDIA_SUFFIXES
        and len(parts) == 4
        and parts[0] == "assets"
        and parts[1] == "clues"
        and parts[2] in CLUE_MEDIA_CYCLES
    )


def version_text(value: str | None) -> str:
    if value:
        return value.removeprefix("v")
    return "local"


def safe_version(value: str) -> str:
    return re.sub(r"[^0-9A-Za-z._-]", "-", value)


def excluded(relative: Path) -> bool:
    parts = [part.lower() for part in relative.parts]
    if not parts:
        return False
    if "tools" in parts or "data" in parts:
        return True
    if parts[0] in BLOCKED_TOP:
        return True
    if is_bgm_media(relative):
        return True
    if is_icon_media(relative):
        return True
    if is_cryptic_media(relative):
        return True
    if is_c5_supplement_page(relative):
        return True
    if is_clue_media(relative):
        return True
    if is_mixed_media_material(relative):
        return True
    leaf = parts[-1]
    if leaf in BLOCKED_LEAVES:
        return True
    if leaf.startswith(("start-windows", "start-macos", "php_errors", "error_log", ".ato-update-")):
        return True
    if any(leaf.endswith(suffix) for suffix in BLOCKED_SUFFIXES):
        return True
    if re.search(r"\.backup\.\d+$", leaf):
        return True
    return False


def copy_export_tree(
    destination: Path, *, create_data: bool = True,
    app_version: str | None = None,
    excluded_suffixes: tuple[str, ...] = (),
    excluded_paths: set[str] | None = None,
) -> None:
    excluded_paths = excluded_paths or set()
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(parents=True)
    for current, directories, filenames in os.walk(PROJECT_ROOT):
        current_path = Path(current)
        current_relative = current_path.relative_to(PROJECT_ROOT)
        directories[:] = [
            name for name in directories
            if not excluded(current_relative / name)
        ]
        for filename in filenames:
            source = current_path / filename
            relative = source.relative_to(PROJECT_ROOT)
            if (
                excluded(relative)
                or relative.as_posix() in excluded_paths
                or any(filename.lower().endswith(suffix) for suffix in excluded_suffixes)
            ):
                continue
            target = destination / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
    if create_data:
        (destination / "data").mkdir(exist_ok=True)
    disable_developer_links(destination)
    if app_version is not None:
        version_file = destination / "assets" / "update" / "app-version.js"
        version_file.parent.mkdir(parents=True, exist_ok=True)
        version_file.write_text(
            "window.ATO_APP_VERSION = " + json.dumps(version_text(app_version)) + ";\n",
            encoding="utf-8",
        )


def disable_developer_links(root: Path) -> None:
    pattern = re.compile(r"(?:\.\./)+tools/")
    for extension in ("*.html", "*.js"):
        for path in root.rglob(extension):
            text = path.read_text(encoding="utf-8", errors="replace")
            updated = pattern.sub("#export-tools-unavailable/", text)
            if updated != text:
                path.write_text(updated, encoding="utf-8")


def audit_export_tree(root: Path) -> None:
    license_path = root / LICENSE_FILENAME
    if not license_path.is_file():
        raise RuntimeError(f"导出内容缺少 {LICENSE_FILENAME}：无法满足 PolyForm 通知义务")
    license_text = license_path.read_text(encoding="utf-8", errors="replace")
    missing_markers = [marker for marker in LICENSE_MARKERS if marker not in license_text]
    if missing_markers:
        raise RuntimeError(
            f"导出内容的 {LICENSE_FILENAME} 不是预期的 PolyForm NC 1.0.0 文本："
            + "、".join(missing_markers)
        )
    for path in root.rglob("*"):
        relative = path.relative_to(root)
        parts = [part.lower() for part in relative.parts]
        if "tools" in parts:
            raise RuntimeError(f"导出内容包含 tools：{relative}")
        if "data" in parts and path.is_file():
            raise RuntimeError(f"导出内容的 data 不为空：{relative}")
        # 私有资料包与本地草稿的独立复核：判定用的是上面那份常量，而不是 copy 时的
        # 结果，所以即使排除规则被绕过（手工拷进 stage、以后有人放宽 BLOCKED_*），
        # 产物审计一样会失败，不必依赖 .gitignore 或人工检查。
        # 注意这里不复用 BLOCKED_LEAVES/BLOCKED_SUFFIXES：Docker 包根目录本来就带
        # Dockerfile / compose.yaml，而 Portable 包会另行加入 runtime/，跨阶段复核会误报。
        if parts[0] in LOCAL_SCRATCH_TOP:
            raise RuntimeError(f"导出内容包含本地草稿目录：{relative}")
        if parts[0] in PRIVATE_ASSET_TOP:
            raise RuntimeError(f"导出内容包含本地官中资源目录：{relative}")
        if parts[0] in ICON_SOURCE_TOP:
            raise RuntimeError(f"导出内容包含本地图标提取工作区：{relative}")
        if is_icon_media(relative):
            raise RuntimeError(f"导出内容包含本地界面图标（应由 .atopack 分发）：{relative}")
        if is_cryptic_media(relative):
            raise RuntimeError(f"导出内容包含本地密语字形（应由 .atopack 分发）：{relative}")
        if is_c5_supplement_page(relative):
            raise RuntimeError(f"导出内容包含 C5 补充页扫描（应由 .atopack 分发）：{relative}")
        if is_clue_media(relative):
            raise RuntimeError(f"导出内容包含本地线索卡图（应由 .atopack 分发）：{relative}")
        if is_mixed_media_material(relative):
            raise RuntimeError(f"导出内容包含本地故事混排素材：{relative}")
        if parts[-1] in LOCAL_SCRATCH_LEAVES:
            raise RuntimeError(f"导出内容包含本地临时文件：{relative}")
        if parts[-1].startswith('.ato-update-'):
            raise RuntimeError(f"导出内容包含更新执行副本：{relative}")
        if path.is_file() and path.suffix.lower() == ".docx":
            raise RuntimeError(f"Local reference document in export: {relative}")
        if path.is_file() and any(parts[-1].endswith(suffix) for suffix in PRIVATE_PACK_SUFFIXES):
            raise RuntimeError(f"导出内容包含私有资料包：{relative}")


def download(url: str, destination: Path) -> Path:
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() and destination.stat().st_size > 0:
        print(f"使用缓存：{destination.name}")
        return destination
    partial = destination.with_suffix(destination.suffix + ".partial")
    last_error: Exception | None = None
    for attempt in range(1, 4):
        try:
            print(f"下载：{url}（第 {attempt}/3 次）")
            request = urllib.request.Request(url, headers={"User-Agent": "ATO-Packager/1.0"})
            with urllib.request.urlopen(request) as response, partial.open("wb") as output:
                total = int(response.headers.get("Content-Length", "0"))
                copied = 0
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    output.write(chunk)
                    copied += len(chunk)
                    if total:
                        print(f"\r  {copied * 100 // total:3d}%", end="", flush=True)
            if total:
                print()
            partial.replace(destination)
            return destination
        except Exception as error:
            last_error = error
            partial.unlink(missing_ok=True)
            if attempt < 3:
                print(f"下载失败，将自动重试：{error}")
    assert last_error is not None
    raise last_error


def extract_archive(archive: Path, destination: Path) -> None:
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(parents=True)
    if zipfile.is_zipfile(archive):
        with zipfile.ZipFile(archive) as source:
            source.extractall(destination)
        return
    with tarfile.open(archive, "r:*") as source:
        if sys.version_info >= (3, 12):
            source.extractall(destination, filter="data")
        else:
            source.extractall(destination)


def find_file(root: Path, names: tuple[str, ...]) -> Path | None:
    lowered = {name.lower() for name in names}
    for path in root.rglob("*"):
        if path.is_file() and path.name.lower() in lowered:
            return path
    return None


def make_executable(path: Path) -> None:
    path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def zip_directory(source: Path, destination: Path) -> Path:
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.unlink(missing_ok=True)
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True) as archive:
        for path in sorted(source.rglob("*")):
            relative = Path(source.name) / path.relative_to(source)
            if path.is_dir():
                if not any(path.iterdir()):
                    info = zipfile.ZipInfo(relative.as_posix().rstrip("/") + "/")
                    info.external_attr = (stat.S_IFDIR | 0o755) << 16
                    archive.writestr(info, b"")
                continue
            info = zipfile.ZipInfo.from_file(path, relative.as_posix())
            info.compress_type = zipfile.ZIP_DEFLATED
            # ZIP archives created on Windows do not reliably retain POSIX
            # execute bits (``Path.chmod`` is effectively a no-op for them).
            # Portable macOS launchers and bundled CLI runtimes must remain
            # executable after extraction, otherwise Finder cannot launch the
            # .command file by double-clicking it.  Encode an explicit Unix
            # mode for known executable payloads rather than relying on the
            # host filesystem's mode metadata.
            if _is_archive_executable(path, relative):
                info.create_system = 3  # Unix
                info.external_attr = (stat.S_IFREG | 0o755) << 16
            with path.open("rb") as input_file, archive.open(info, "w", force_zip64=True) as output_file:
                shutil.copyfileobj(input_file, output_file, 1024 * 1024)
    return destination


def _is_archive_executable(path: Path, relative: Path) -> bool:
    """Return whether *path* needs executable mode preserved in a release ZIP."""
    name = path.name.lower()
    if name.endswith((".command", ".sh")):
        return True
    # Static PHP builds are shipped as runtime/php/bin/php on macOS.
    return relative.as_posix().lower().endswith("/runtime/php/bin/php")


def audit_zip_executables(archive_path: Path) -> None:
    """Fail fast if executable files lost their Unix mode in a release ZIP."""
    required = {
        name.lower()
        for name in ("start-ato-portable.command", "runtime/php/bin/php")
    }
    with zipfile.ZipFile(archive_path) as archive:
        for required_name in required:
            info = next(
                (
                    candidate
                    for candidate in archive.infolist()
                    if candidate.filename.lower().endswith(required_name)
                ),
                None,
            )
            if info is None:
                continue  # Windows packages do not contain these files.
            mode = (info.external_attr >> 16) & 0o777
            if info.create_system != 3 or mode & 0o111 == 0:
                raise RuntimeError(
                    f"发布包中的 {required_name} 没有 Unix 执行权限（mode={mode:o}）。"
                )


def host_key() -> tuple[str, str]:
    platform_name = "windows" if os.name == "nt" else "mac" if sys.platform == "darwin" else "linux"
    machine = os.uname().machine.lower() if hasattr(os, "uname") else os.environ.get("PROCESSOR_ARCHITECTURE", "amd64").lower()
    architecture = "aarch64" if machine in {"arm64", "aarch64"} else "x64"
    return platform_name, architecture
