# Local export packaging

The scripts in this directory are development-only inputs. They are never copied
into an APK, Portable ZIP, or Docker ZIP.

## Outputs

- `../export_android.py`: installable Android APK with a WebView shell and native
  local campaign storage. Missing JDK, Gradle, and Android SDK components are
  downloaded automatically; running the tool indicates acceptance of their
  respective licenses.
- `../export_portable.py`: Windows x64, macOS arm64, macOS x64, and Docker ZIPs.
  Desktop ZIPs include the matching self-contained PHP runtime.

Both builders use `package_common.py` to exclude Git metadata, CI files,
`asset-studio`, every directory named `tools`, prior release output, logs,
backups, and every existing `data` directory. Portable launchers create `data` on first run; Docker
creates it through its volume/container startup; Android uses app-private storage.

Finished files are written to the repository's untracked `export` directory.
The directory is created on demand and ignored in its entirety by Git.

The shared portrait layout controller lives in `assets/mobile/`. In the APK,
`mobileLayoutEnvironment()` measures the content area excluding the keyboard.
In browsers, the dashboard and all main modules switch to their compact layouts
when the viewport is taller than it is wide. Square and landscape windows, embedded
frames, second screens and print views keep their original composition.
Layout changes move the existing controls and restore them on rotation or
resize without replacing business clients or storage. `tools/mobile-preview/` remains
a development-only, memory-backed preview and is excluded from packaged output.

Run `python tools/test_android_campaign_import.py` from the repository root to
compile and test the local campaign API's full and partial imports, conflicts,
backups and profile buckets without an Android SDK. It uses the cached JDK
(downloads one if needed) and a pinned JSON test dependency.

`../release_android.ps1 -Version 1.2.0` audits and builds a local APK. Add
`-Publish` to create or update `v1.2.0` with GitHub CLI. The APK is the only
asset attached to a release; no checksum sidecar is published. A
published build requires the four `ATO_ANDROID_*` signing environment variables.

`.github/workflows/android-release.yml` runs the same release script for `v*`
tags and manual dispatches. **Signing secrets are required**: if any of the four
secrets below is missing, the Android job fails before building or publishing.
There is no option to publish an APK with a temporary Debug signing key:

- `ANDROID_RELEASE_KEYSTORE_BASE64`
- `ANDROID_RELEASE_STORE_PASSWORD`
- `ANDROID_RELEASE_KEY_ALIAS`
- `ANDROID_RELEASE_KEY_PASSWORD`

The signing key must remain stable across releases or Android will reject APK
updates, so keep the keystore and its passwords backed up somewhere permanent.
The signing check uses the mapped `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`,
`KEY_ALIAS`, and `KEY_PASSWORD` environment variables. Manual dispatch with
`verify_only` enabled builds and uploads a signed workflow artifact without
modifying a GitHub Release.
`release_android.ps1 -Publish` (the local publish path) still refuses to run
without them, because it would otherwise publish a Debug-signed APK that no
later properly signed build can replace.

From a clean worktree, `../push_android_release.ps1 -Version 1.2.0` creates and
pushes the release tag (this needs no signing key at all). Add `-CommitAll` to
explicitly stage and commit all current changes before pushing. See the root
`README.md` for target names and runtime instructions.

`../release_portable.ps1 -Version 1.2.0` audits and builds the Windows x64,
macOS arm64, and macOS x64 Portable ZIPs. Add `-Publish` to
attach them to the matching GitHub Release. `.github/workflows/portable-release.yml`
runs this for `v*` tags and manual dispatches; it shares the release safely with
the Android workflow.
