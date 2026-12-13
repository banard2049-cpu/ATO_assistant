const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const clues = path.join(root, 'assets', 'clues');
const manifest = JSON.parse(fs.readFileSync(path.join(clues, 'manifest.json'), 'utf8'));
const translations = JSON.parse(fs.readFileSync(path.join(clues, 'clue-card-translations.json'), 'utf8'));
const names = JSON.parse(fs.readFileSync(path.join(clues, 'clue-names.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const translatedManifest = manifest.filter(card =>
  ['c4', 'c5'].includes(card.cycle) && names[card.code]?.en !== 'MAP TILE');
const expectedCodes = translatedManifest.map(card => card.code).sort();
const translatedCodes = Object.keys(translations.cards).sort();
const patternedC4Codes = ['DC2103', 'DC2104', 'DC2105', 'DC2106', 'DC2107', 'DC2108'];

test('every English-only manual clue card has a translated face', () => {
  assert.deepEqual(translatedCodes, expectedCodes);
  assert.equal(translatedCodes.length, 43);
});

test('translation blocks stay inside the 646x992 card and keep the original text', () => {
  assert.deepEqual(translations.canvas, [646, 992]);
  for (const [code, card] of Object.entries(translations.cards)) {
    const source = translatedManifest.find(item => item.code === code);
    assert.equal(card.sourceImage.replaceAll('\\', '/'), source.front, code);
    assert.ok(Array.isArray(card.blocks) && card.blocks.length, code);
    for (const block of card.blocks) {
      assert.ok(['header', 'title', 'body', 'flavor'].includes(block.kind), `${code} block kind`);
      assert.equal(block.box.length, 4, `${code} box`);
      assert.ok(block.box[0] >= 0 && block.box[1] >= 0, `${code} top-left`);
      assert.ok(block.box[2] <= 646 && block.box[3] <= 992, `${code} bottom-right`);
      assert.ok(block.box[0] < block.box[2] && block.box[1] < block.box[3], `${code} box order`);
      if (block.textBox) {
        assert.equal(block.textBox.length, 4, `${code} textBox`);
        assert.ok(block.textBox[0] >= block.box[0] && block.textBox[1] >= block.box[1], `${code} textBox top-left`);
        assert.ok(block.textBox[2] <= block.box[2] && block.textBox[3] <= block.box[3], `${code} textBox bottom-right`);
        assert.ok(block.textBox[0] < block.textBox[2] && block.textBox[1] < block.textBox[3], `${code} textBox order`);
      }
      assert.ok(String(block.source || '').trim(), `${code} source`);
      assert.ok(String(block.text || '').trim(), `${code} Chinese text`);
      if (block.subtitleSource || block.subtitle) {
        assert.ok(String(block.subtitleSource || '').trim(), `${code} subtitle source`);
        assert.ok(String(block.subtitle || '').trim(), `${code} subtitle`);
      }
    }
    assert.doesNotMatch(JSON.stringify(card), /"cn"\s*:\s*""/);
  }
});

test('Chinese card names are built into the clue console data', () => {
  const sandbox = { window: {} };
  vm.runInContext(
    fs.readFileSync(path.join(clues, 'clue-data.js'), 'utf8'),
    vm.createContext(sandbox),
  );
  const cards = new Map(sandbox.window.ATO_CLUE_DATA.cards.map(card => [card.code, card]));
  for (const code of translatedCodes) {
    assert.ok(cards.get(code)?.name?.cn, `${code} Chinese name`);
  }
});

test('AI-translated cards use the supplied glossary terms', () => {
  for (const [code, value] of Object.entries(names)) {
    assert.ok(String(value.cn || '').trim(), `${code} must have a Chinese name`);
  }

  const cloudBodies = Object.entries(translations.cards)
    .filter(([code]) => code >= 'DC2092' && code <= 'DC2101')
    .map(([, card]) => card.blocks.find(block => block.kind === 'body')?.text || '');
  assert.equal(cloudBodies.length, 10);
  for (const body of cloudBodies) {
    assert.match(body, /继续|效果/);
    assert.doesNotMatch(body, /重复本卡/);
    assert.doesNotMatch(body, /\+1 点/);
  }

  assert.match(translations.cards.DC2090.blocks[0].text, /亚里士多德远征军/);
  assert.equal(translations.cards.DC2093.blocks[1].sourceOnlyTail?.text, 'Gain +1 Progress.');
  assert.match(translations.cards.DC2096.blocks[0].text, /浪费者/);
  assert.match(translations.cards.DC2102.blocks[0].text, /谢赫拉莎德/);
  assert.match(translations.cards.DC2102.blocks[1].text, /遣散谢赫拉莎德/);
  assert.match(translations.cards.DC2106.blocks[0].text, /悬空花园/);
  assert.equal(translations.cards.DC2107.blocks[0].text, '潘多拉之瓶');
  assert.match(translations.cards.DC2103.blocks[1].text, /提丰泰坦/);
  for (const code of ['DC2575', 'DC2576', 'DC2577']) {
    assert.match(translations.cards[code].blocks[1].text, /迈达斯指示物/);
    assert.doesNotMatch(translations.cards[code].blocks[1].text, /Midas|迈达斯标记/);
  }
  assert.match(translations.cards.DC2579.blocks[1].text, /握力/);
  assert.doesNotMatch(translations.cards.DC2579.blocks[1].text, /Grip/);

  const cloudTextBoxTops = {
    DC2092: 525,
    DC2093: 526,
    DC2094: 525,
    DC2095: 515,
    DC2096: 513,
    DC2097: 489,
    DC2098: 509,
    DC2099: 483,
    DC2100: 486,
    DC2101: 456,
  };
  const cloudSourceOnlyTails = {
    DC2092: 'Gain +1 Doom.', // 正三角内的骷髅，与探索卡 DB2155 的灾祸图标相同。
    DC2093: 'Gain +1 Progress.',
    DC2094: 'Lose -1 Hull.',
    DC2095: 'Lose -1 Crew.',
    DC2096: 'Gain +1 Crew.',
    DC2097: 'Gain +1 Hull.',
    DC2098: 'Subtract -1 Babelian Debt.',
    DC2099: 'Gain +1 Titan.',
    DC2100: 'Gain +1 Babelian Debt.',
    DC2101: 'Gain +1 Argo Knowledge.',
  };
  for (const [code, top] of Object.entries(cloudTextBoxTops)) {
    const body = translations.cards[code].blocks.find(block => block.kind === 'body');
    assert.equal(body.textBox?.[1], top, `${code} text starts below cloud artwork`);
    assert.equal(body.sourceOnlyTail?.text, cloudSourceOnlyTails[code], `${code} source-only tail`);
    assert.equal(body.sourceOnlyTail?.box?.length, 4, `${code} source-only tail box`);
    assert.ok(body.sourceOnlyTail.box[1] > body.textBox[1], `${code} tail remains in body`);
    assert.ok(body.sourceOnlyTail.box[3] <= translations.canvas[1], `${code} tail inside canvas`);
    assert.doesNotMatch(
      body.text,
      new RegExp(`^${cloudSourceOnlyTails[code].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'),
      `${code} Chinese translation omits source-only tail`,
    );
    assert.ok(body.boldLines?.includes(0), `${code} condition line is bold`);
  }
  for (const code of ['DC2098', 'DC2099', 'DC2100', 'DC2101']) {
    const body = translations.cards[code].blocks.find(block => block.kind === 'body');
    assert.ok(body.boldLines?.includes(1), `${code} second condition line is bold`);
  }
  assert.deepEqual(
    translations.cards.DC2097.blocks.find(block => block.kind === 'body').clearBox,
    [34, 415, 612, 920],
  );
  assert.deepEqual(
    translations.cards.DC2579.blocks.find(block => block.kind === 'body').boldLines,
    [2],
  );

  const liaison = translations.cards.EC3197.blocks;
  assert.equal(liaison[0].text, '联络员');
  assert.match(liaison[1].text, /恩惠、苦痛与备注/);
  assert.doesNotMatch(liaison[1].text, /增益、苦难|联络官|随时/);

  for (const code of ['EC3198', 'EC3199', 'EC3200', 'EC3201', 'EC3202', 'EC3203']) {
    const [header, body] = translations.cards[code].blocks;
    assert.match(header.text, /亚特兰提斯首都/);
    assert.equal(header.subtitle, '光图');
    assert.match(body.text, /进展标记/);
  }
});

test('C5 coordinates and Phos maps reuse the printed symbol at each matching phrase', () => {
  for (const code of translatedCodes) {
    const city = code >= 'EC2667' && code <= 'EC2673';
    if (!city && !(code >= 'EC3198' && code <= 'EC3203')) continue;
    const body = translations.cards[code].blocks.find(block => block.kind === 'body');
    const { phrase, box: [x, y, right, bottom] } = body.inlineIcon;
    assert.equal(phrase, city ? '城市' : '进展标记', code);
    assert.equal(body.text.split(phrase).length - 1, city ? 1 : 2, code);
    assert.ok(x >= body.box[0] && y >= body.box[1] && right <= body.box[2] && bottom <= body.box[3], code);
    assert.ok(right > x && bottom > y, code);
  }
});

test('titles keep the English source and decorated C4 bodies use bilingual notes', () => {
  for (const card of Object.values(translations.cards)) {
    const titles = card.blocks.filter(block => ['header', 'title'].includes(block.kind));
    assert.ok(titles.length, card.sourceImage);
    assert.ok(titles.some(block => /[A-Z]/.test(block.source)), card.sourceImage);
  }
  for (const code of ['DC2103', 'DC2104', 'DC2105', 'DC2106', 'DC2107']) {
    assert.ok(
      translations.cards[code].blocks.some(block => block.bilingual && block.source && block.text),
      code,
    );
  }
  for (const code of ['EC3198', 'EC3199', 'EC3200', 'EC3201', 'EC3202', 'EC3203']) {
    const body = translations.cards[code].blocks.find(block => block.kind === 'body');
    assert.ok(body?.preserve?.length, `${code} coordinate preserve region`);
    assert.equal(body?.textBox?.[1], body.preserve[0][3], `${code} marker tip covered`);
  }
});

test('only the patterned C4 clue cards use the external translation panel', () => {
  assert.deepEqual(translations.externalTranslationCodes, patternedC4Codes);
  for (const code of patternedC4Codes) {
    assert.equal(translations.cards[code].cycle, 'c4', code);
  }
});

test('the dashboard supports external and overlay clue translations', () => {
  assert.match(html, /clue-card-localization\.css\?v=20261208-clue-mixed1/);
  assert.match(html, /class="clue-preview-content"/);
  assert.match(html, /id="cluePreviewTranslationPanel"/);
  assert.match(html, /id="cluePreviewTranslationBody"/);
  assert.match(html, /id="cluePreviewTranslation"/);
  assert.match(html, /clue-card-localization\.js\?v=20261212-source-tail7/);
  assert.match(html, /clue-data\.js\?v=[^"]+/);
});

test('the clue localization script keeps both display modes and the sticker builder mixes them', () => {
  const localization = fs.readFileSync(
    path.join(clues, 'clue-card-localization.js'),
    'utf8',
  );
  assert.match(localization, /externalTranslationCodes/);
  assert.match(localization, /clue-card-translations\.json\?v=20261212-source-tail7/);
  assert.match(localization, /sourceOnlyTail/);
  assert.match(localization, /blockDrawBox/);
  assert.match(localization, /blockClearBox/);
  assert.match(localization, /noLineStartPunctuation/);
  assert.match(localization, /clearPrintedText/);
  assert.match(localization, /drawTitleTranslationAboveOriginal/);
  assert.match(localization, /printedTitleTop/);
  assert.match(localization, /let size = 32/);
  assert.match(localization, /!block\.bilingual && !isTitleBlock\(block\)/);
  assert.match(localization, /boldLines/);
  assert.match(localization, /blockTextBox\(block\)/);
  assert.match(localization, /clearPrintedText\(context, original, blockClearBox\(block\)\)/);
  assert.match(localization, /block\.kind === "flavor" \? 30 : 34/);
  assert.match(localization, /toDataURL/);
  assert.match(localization, /cluePreviewTranslationPanel/);
  assert.match(localization, /dataset\.hasTranslation/);
  assert.match(localization, /clue-card-open img/);
  assert.match(localization, /atoClueThumbnail/);
  assert.match(localization, /renderFace\(source, entry, options\)/);
  const stickerBuilder = fs.readFileSync(
    path.join(root, 'tools', 'build-clue-card-stickers.py'),
    'utf8',
  );
  assert.match(stickerBuilder, /clue-card-localization-plates/);
  assert.match(stickerBuilder, /browser-rendered plates/);
  assert.match(stickerBuilder, /ImageReader/);
  assert.doesNotMatch(stickerBuilder, /name_only|Paragraph\(/);
});
