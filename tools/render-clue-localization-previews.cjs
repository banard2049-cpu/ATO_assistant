#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(
  'C:/Users/banard/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);

const root = path.resolve(__dirname, '..');
const translations = JSON.parse(
  fs.readFileSync(path.join(root, 'assets/clues/clue-card-translations.json'), 'utf8'),
);
const names = JSON.parse(
  fs.readFileSync(path.join(root, 'assets/clues/clue-names.json'), 'utf8'),
);
const outputDir = path.join(root, 'dist/clue-card-localization-preview');
const plateDir = path.join(root, 'dist/clue-card-localization-plates');
const harnessUrl = process.env.CLUE_PREVIEW_URL ||
  'http://127.0.0.1:8765/tools/clue-card-preview-harness.html';
const assetBase = new URL('../assets/clues/', harnessUrl);
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

fs.mkdirSync(outputDir, { recursive: true });
fs.mkdirSync(plateDir, { recursive: true });

function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

async function main() {
  const browser = await chromium.launch({
    executablePath: edge,
    headless: true,
    args: ['--disable-gpu', '--font-render-hinting=none'],
  });
  const context = await browser.newContext({
    viewport: { width: 1200, height: 980 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(harnessUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForFunction(
    () => Boolean(window.ATOClueCardLocalization),
    null,
    { timeout: 15000 },
  );
  await page.evaluate(() => document.fonts.ready);

  const results = [];
  const requestedCodes = new Set(
    String(process.env.CLUE_PREVIEW_CODES || '').split(',').map(code => code.trim()).filter(Boolean),
  );
  const codes = Object.keys(translations.cards)
    .filter(code => !requestedCodes.size || requestedCodes.has(code))
    .sort();
  const externalCodes = new Set(translations.externalTranslationCodes || []);
  for (const code of codes) {
    const entry = translations.cards[code];
    const external = externalCodes.has(code);
    const source = new URL(entry.sourceImage, assetBase).href;
    await page.evaluate(sourceUrl => {
      const image = document.querySelector('#cluePreviewImage');
      image.removeAttribute('src');
      image.src = sourceUrl;
    }, source);
    try {
      await page.waitForFunction(({ external: useExternal }) => {
        const image = document.querySelector('#cluePreviewImage');
        const panel = document.querySelector('#cluePreviewTranslationPanel');
        const button = document.querySelector('#cluePreviewTranslation');
        if (!image?.complete || image.naturalWidth <= 0) return false;
        if (useExternal) {
          return panel?.hidden === false &&
            panel.querySelector('.clue-preview-translation-title');
        }
        return image.src.startsWith('data:image/png') &&
          button?.getAttribute('aria-pressed') === 'true';
      }, { external }, { timeout: 30000 });
    } catch (error) {
      const state = await page.evaluate(() => {
        const image = document.querySelector('#cluePreviewImage');
        const panel = document.querySelector('#cluePreviewTranslationPanel');
        const button = document.querySelector('#cluePreviewTranslation');
        return {
          image: image?.getAttribute('src'),
          panelHidden: panel?.hidden,
          panelText: panel?.textContent,
          buttonHidden: button?.hidden,
          buttonPressed: button?.getAttribute('aria-pressed'),
          dialogData: document.querySelector('#cluePreviewDialog')?.dataset.hasTranslation,
        };
      });
      throw new Error(`${code} did not reach ${external ? 'external' : 'overlay'} mode: ${JSON.stringify(state)}`);
    }
    const renderedPlate = await page.evaluate(async ({ sourceUrl, card, titleOnly }) => {
      const rendered = await window.ATOClueCardLocalization.renderFace(
        sourceUrl,
        card,
        { titleOnly },
      );
      return {
        source: rendered,
        width: card ? 646 : 0,
        height: card ? 992 : 0,
      };
    }, { sourceUrl: source, card: entry, titleOnly: external });
    if (!renderedPlate.source?.startsWith('data:image/png') ||
        renderedPlate.width !== 646 || renderedPlate.height !== 992) {
      throw new Error(`${code} plate is ${renderedPlate.width}x${renderedPlate.height}`);
    }
    fs.writeFileSync(
      path.join(plateDir, `${code}.png`),
      Buffer.from(renderedPlate.source.split(',')[1], 'base64'),
    );
    await page.evaluate(({ code, name, useExternal }) => {
      const dialog = document.querySelector('#cluePreviewDialog');
      const title = document.querySelector('#cluePreviewTitle');
      const meta = document.querySelector('#cluePreviewMeta');
      if (dialog?.showModal && !dialog.open) dialog.showModal();
      if (title) title.textContent = `${code} · ${name || '线索卡'}`;
      if (meta) {
        meta.textContent = `${code} · ${name || '线索卡'} · ${
          useExternal ? '原卡面与旁栏译文' : '卡面覆盖译文 · 标题保留原文'
        }`;
      }
    }, { code, name: names[code]?.cn || '', useExternal: external });
    const file = path.join(outputDir, `${code}.png`);
    const dialog = page.locator('#cluePreviewDialog');
    const rendered = await dialog.screenshot();
    const box = await dialog.boundingBox();
    fs.writeFileSync(file, rendered);
    results.push({
      code,
      name: names[code]?.cn || '',
      source: entry.sourceImage,
      mode: external ? 'external' : 'overlay',
      file: path.basename(file),
      width: Math.round(box.width),
      height: Math.round(box.height),
      bytes: fs.statSync(file).size,
      blocks: entry.blocks.length,
    });
    process.stdout.write(`${code}\n`);
  }

  if (process.env.CLUE_GRID_PREVIEW === '1') {
    const gridCodes = ['DC2575', 'DC2576', 'DC2577', 'DC2578', 'DC2579', 'DC2106'];
    const gridCards = gridCodes.map(code => ({
      code,
      source: new URL(translations.cards[code].sourceImage, assetBase).href,
    }));
    await page.evaluate(cards => {
      const body = document.querySelector('#cardTrackBody');
      const dialog = document.querySelector('#cardTrackDialog');
      const title = document.querySelector('#cardTrackTitle');
      if (title) title.textContent = '线索缩略图预览';
      if (body) {
        body.innerHTML = `<div class="clue-grid">${cards.map(card => `
          <figure class="clue-card">
            <button type="button" class="clue-card-open" aria-label="查看 ${card.code}">
              <img src="${card.source}" alt="${card.code}">
            </button>
          </figure>`).join('')}</div>`;
      }
      if (dialog?.showModal && !dialog.open) dialog.showModal();
    }, gridCards);
    await page.waitForFunction(codesToCheck => codesToCheck.every(code => {
      const image = [...document.querySelectorAll('.clue-card-open img')]
        .find(item => item.dataset.atoClueOriginalSource?.includes(code));
      return image?.dataset.atoClueThumbnail;
    }), gridCodes, { timeout: 30000 });
    const gridFile = path.join(outputDir, 'grid-preview.png');
    fs.writeFileSync(gridFile, await page.locator('#cardTrackBody').screenshot());
    process.stdout.write(`grid preview: ${gridFile}\n`);
  }

  if (results.length) {
    const cards = results.sort((a, b) => a.code.localeCompare(b.code)).map(card => `
      <a class="card" href="./${card.file}" target="_blank" rel="noopener">
        <img src="./${card.file}" loading="lazy" width="1120" height="920" alt="${escapeHtml(card.name || card.code)}">
        <span><b>${card.code}</b> · ${escapeHtml(card.name || card.source)}</span>
      </a>`).join('');
    const gallery = `<!doctype html>
<html lang="zh-Hans">
<meta charset="utf-8">
<title>线索卡译文展示预览</title>
<style>
  body { margin: 0; padding: 24px; background: #e9edea; color: #26302b; font: 14px "Microsoft YaHei", sans-serif; }
  h1 { margin: 0 0 8px; font-size: 22px; }
  p { margin: 0 0 20px; color: #5f6a64; }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 18px; }
  .card { display: grid; gap: 7px; color: inherit; text-decoration: none; }
  img { display: block; width: 100%; height: auto; border-radius: 6px; box-shadow: 0 8px 22px #18251f2e; }
  span { line-height: 1.4; }
</style>
<h1>线索卡译文展示预览 · ${results.length} 张</h1>
<p>花纹牌采用原图与旁栏译文；其他卡牌恢复卡面覆盖译文。</p>
<main>${cards}</main>
</html>
`;
    fs.writeFileSync(path.join(outputDir, 'gallery.html'), gallery, 'utf8');
    fs.writeFileSync(
      path.join(outputDir, 'results.json'),
      JSON.stringify({ schema: 1, generatedAt: new Date().toISOString(), cards: results }, null, 1) + '\n',
      'utf8',
    );
  }
  await browser.close();
  process.stdout.write(`Wrote ${results.length} previews to ${outputDir}\n`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
