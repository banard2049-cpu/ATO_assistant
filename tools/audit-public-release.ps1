param(
  [switch]$Staged
)

$ErrorActionPreference = 'Stop'

$mediaExtensions = @(
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.svg',
  '.pdf', '.docx', '.mp3', '.wav', '.ogg', '.m4a', '.flac', '.mp4', '.webm', '.mov',
  '.zip', '.7z', '.rar', '.ttf', '.otf', '.woff', '.woff2'
)

$blockedPaths = @(
  'data/',
  'docs/',
  'logs/',
  'log/',
  'tmp/',
  'story/data/',
  'story/data/storybook-data.js',
  'story/data/entity-index.json',
  'story/audio-packs/',
  'story/audio-packs/audio/manifest.js',
  'story/audio-packs/audio/manifest.json',
  'supplements/',
  'map/images/',
  'map/tokens/',
  'record/assets/',
  'story/images/battles/',
  'technology/images/'
)

$blockedPathPatterns = @(
  'assets/*',
  'tools/bgstorybook-*.json',
  'tools/*-storybook-diff.json',
  'tools/ocr-*.json',
  'tools/fsadf.txt',
  'tools/exploration-effect-automation-report.csv',
  'tools/exploration-effect-automation-report.md'
)

$allowedPaths = @(
  'assets/ato-terms.js',
  'assets/bgm/README.md',
  'assets/bgm/bgm.js',
  'assets/bgm/manifest.js',
  'assets/campaign-session.js',
  'assets/campaign-notes.js',
  'assets/card-art.css',
  'assets/card-art.js',
  # 线索卡程序数据（分组/阶段/逐卡效果/译文/OCR 文本）。卡图 assets/clues/c[1-5]/*.png
  # 是版权素材，仍被 *.png 规则挡在版本库外，只经资料包分发。
  'assets/clues/clue-acquisition.csv',
  'assets/clues/clue-card-effects.json',
  'assets/clues/clue-card-localization.css',
  'assets/clues/clue-card-localization.js',
  'assets/clues/clue-card-ocr.json',
  'assets/clues/clue-card-translations.json',
  'assets/clues/clue-data.js',
  'assets/clues/clue-groups.json',
  'assets/clues/clue-names.json',
  'assets/clues/clue-paragraphs.json',
  'assets/clues/manifest.json',
  'assets/fan-card-trims.js',
  'assets/fan-card-trims-data.js',
  'assets/record-attachments.js',
  'assets/cycle-symbols.js',
  'assets/english-language.js',
  'assets/english-terms.js',
  'assets/english-ui.js',
  'assets/exploration-card-rules.js',
  'assets/exploration-card-resource-rules.js',
  'assets/exploration-card-effects.js',
  'assets/exploration-card-options.js',
  'assets/exploration-trade-dialog.js',
  'assets/exploration-card-choices.js',
  'assets/exploration-card-delays.js',
  'assets/exploration-card-conditions.js',
  'assets/exploration-pursuit.js',
  'assets/exploration-card-resources.js',
  'assets/exploration-card-tags.js',
  'assets/exploration-card-translations-data.js',
  'assets/exploration-card-layouts.js',
  'assets/exploration-card-overlay.js',
  'assets/exploration-card-translations.js',
  'assets/exploration-card-translations.css',
  'assets/jsave-import.js',
  'assets/jsave-tables.js',
  'assets/page-focus-router.js',
  'assets/story-doom-card-data.js',
  'assets/survey-terrain-localization.js',
  'assets/term-language.js',
  'assets/theme.css',
  'assets/theme.js',
  'assets/mobile/layout.js',
  'assets/mobile/common.css',
  'assets/mobile/dashboard.js',
  'assets/mobile/dashboard.css',
  'assets/mobile/record-hero.js',
  'assets/mobile/record-hero.css',
  'assets/mobile/technology.js',
  'assets/mobile/technology.css',
  'assets/mobile/play.js',
  'assets/mobile/play.css',
  'assets/mobile/briefing.js',
  'assets/mobile/briefing.css',
  'assets/update/app-version.js',
  'assets/update/update-check.css',
  'assets/update/update-check.js',
  'assets/vendor/gifenc.js',
  'tools/packaging/android/app/src/main/res/drawable-nodpi/app_icon.jpg'
)

$blockedNamePatterns = @(
  'php_errors.log',
  'error_log',
  '*.backup',
  '*.backup.*',
  '*.bak',
  '*.atoback',
  '*.atoback.partial',
  '*.atopack',
  '*.atopack.partial',
  '*.tmp',
  '*.tmp.*',
  '*.log',
  '*.lock'
)

if (-not (Test-Path -LiteralPath '.git')) {
  Write-Host 'No Git repository exists yet. Run this audit again after git init and git add.' -ForegroundColor Yellow
  exit 0
}

$files = if ($Staged) {
  @((git diff --cached --name-only --diff-filter=ACMR -z) -split "`0" | Where-Object { $_ })
} else {
  @((git ls-files -z) -split "`0" | Where-Object { $_ })
}

$violations = foreach ($file in $files) {
  $normalized = $file.Replace('\', '/')
  $allowed = $false
  foreach ($allowedPath in $allowedPaths) {
    if ($normalized.Equals($allowedPath, [System.StringComparison]::OrdinalIgnoreCase)) {
      $allowed = $true
      break
    }
  }

  if ($allowed) {
    continue
  }

  $extension = [System.IO.Path]::GetExtension($normalized).ToLowerInvariant()
  $blockedByExtension = $mediaExtensions -contains $extension
  $blockedByPath = $false
  foreach ($blockedPath in $blockedPaths) {
    if ($normalized.StartsWith($blockedPath, [System.StringComparison]::OrdinalIgnoreCase)) {
      $blockedByPath = $true
      break
    }
  }

  foreach ($pattern in $blockedPathPatterns) {
    if ($normalized -like $pattern) {
      $blockedByPath = $true
      break
    }
  }

  $blockedByName = $false
  $leafName = [System.IO.Path]::GetFileName($normalized)
  foreach ($pattern in $blockedNamePatterns) {
    if ($leafName -like $pattern) {
      $blockedByName = $true
      break
    }
  }

  if ($blockedByExtension -or $blockedByPath -or $blockedByName) {
    $normalized
  }
}

if ($violations.Count -gt 0) {
  Write-Host 'Blocked copyrighted/private resources found in Git:' -ForegroundColor Red
  $violations | Sort-Object -Unique | ForEach-Object { Write-Host "  $_" }
  exit 1
}

Write-Host "Audit passed: checked $($files.Count) Git files." -ForegroundColor Green
