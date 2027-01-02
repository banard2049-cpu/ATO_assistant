const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const effects = require('../assets/exploration-card-effects.js');
const conditions = require('../assets/exploration-card-conditions.js');
const resources = require('../assets/exploration-card-resource-rules.js');
const delays = require('../assets/exploration-card-delays.js');
const dataContext = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/exploration-card-resources.js'), 'utf8'), dataContext);
const cards = dataContext.window.ATO_EXPLORATION_CARD_RESOURCES.cards;

test('exploration card text uses the shared assets without duplicating icon labels', () => {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/exploration-card-translations.js'), 'utf8'), dataContext);
  const { iconParts } = dataContext.window.ATO_EXPLORATION_TRANSLATION_PREVIEW;
  for (const [sentence, prefix, label, asset] of [
    ['每名阿尔戈英雄 +2 英雄命运（Ψ）。', '每名阿尔戈英雄 +2 ', '英雄命运', '/tri_fate.png'],
    ['每名阿尔戈英雄获得+2 危险（Λ）。', '每名阿尔戈英雄获得+2 ', '危险', '/tri_danger.png'],
    ['获得1枚灾祸指示物。', '获得1枚', '灾祸指示物', '/doom.png'],
    ['获得1点阿尔戈号命运。', '获得1点', '阿尔戈号命运', '/argo-fate.svg'],
    ['获得1名船员。', '获得1名', '船员', '/crew.svg'],
    ['获得1个山铜块资源。', '获得1个', '山铜块', '/resource-icons/'],
  ]) {
    const [before, icon, after] = iconParts(sentence, 'c5');
    assert.equal(before, prefix);
    assert.equal(icon.name, label);
    assert.ok(icon.src.includes(asset), icon.src);
    assert.equal(after, '。');
  }
  const [, faction, after] = iconParts('若位于云贼地图板块则触发。', 'c4');
  assert.match(faction.src, /CLOUDTHIEVES/);
  assert.equal(after, '地图板块则触发。');
});

test('Armory rules use the printed helmet and Dog Days keeps its printed condition and reward', () => {
  const context = { window: {} };
  for (const script of ['translations-data', 'layouts', 'translations']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, `../assets/exploration-card-${script}.js`), 'utf8'), context);
  }
  const { ATO_EXPLORATION_TRANSLATION_PREVIEW: preview, ATO_EXPLORATION_CARD_LAYOUTS: layouts,
    ATO_EXPLORATION_CARD_TRANSLATIONS: translations } = context.window;
  for (const [key, row, expected] of [['c2:13633', 0, 1], ['c4:9326', 1, 1], ['c5:10307', 0, 0]]) {
    const part = layouts[key].parts.find(p => p.rows.includes(row));
    const parts = preview.iconParts(part.text ?? translations[key].rules[row][1], key.split(':')[0]);
    assert.equal(parts.filter(p => p.src?.endsWith('/icon-gear.svg')).length, expected, key);
  }
  const gain = layouts['c1:6400'].parts.find(p => p.rows.includes(2));
  assert.equal(gain.text, '获得');
  assert.ok(gain.masks.every(([left, , right]) => left > 134 && right < 214));
  assert.match(translations['c1:6400'].rules[2][1], /2 名陌生人/);
});

test('card-face audit uses the verified counters instead of the reused OCR glyph names', () => {
  // Ground truth checked on the original card faces, including both Hull and
  // Titan variants of Ancient Repository and the mixed Vanguard glyph rows.
  for (const [key, index, type, amount] of [
    ['c1:6401', 1, 'hull', 1], ['c1:6401', 5, 'hull', -1],
    ['c1:6402', 1, 'progress', 1], ['c1:6402', 4, 'fate', 1],
    ['c1:6421', 0, 'strangers', 1], ['c1:6425', 0, 'strangers', 1],
    ['c1:6429', 0, 'hull', -1], ['c1:6431', 0, 'progress', 1],
    ['c2:13623', 0, 'progress', 1],
    ['c3:13514', 0, 'hull', -1], ['c3:13520', 0, 'progress', 1], ['c3:13530', 6, 'hull', -1],
    ['c4:9310', 0, 'doom', 1], ['c4:9312', 0, 'fate', 1],
    ['c4:9335', 0, 'progress', 1], ['c4:9338', 0, 'progress', 1],
    ['c4:9343', 1, 'hull', 1], ['c4:9343', 5, 'hull', -1],
    ['c5:10301', 1, 'progress', 1], ['c5:10302', 2, 'hull', 1], ['c5:10302', 6, 'hull', -1],
    ['c5:10308', 1, 'fate', -1], ['c5:10312', 0, 'doom', 1], ['c5:10317', 0, 'progress', 1],
  ]) {
    const card = cards[key], row = card.manual[index];
    assert.deepEqual(effects.parse(row.text, card.cycleId, card.cardId, row.badge).effects, [{ type, amount }], `${key} row ${index}`);
  }
  assert.deepEqual(effects.parse(cards['c3:13513'].manual[0].text, 'c3', '13513').effects, [{ type: 'titan', amount: -1 }]);
  assert.deepEqual(effects.parse(cards['c5:10302'].manual[5].text, 'c5', '10302', 'Denounced').effects, [{ type: 'paranoia', amount: 1 }]);
  assert.match(effects.displayIcons(cards['c5:10315'].manual[0].text, 'c5', '10315'), /Hull/);
  for (const key of ['c4:9323', 'c5:10342', 'c5:10345']) assert.match(cards[key].manual[0].text, /\+3 Λ as a group/);
  assert.match(cards['c1:6434'].manual[0].text, /p\. 112/);
});

test('Hornsworn Allied progress differs from Unfriendly Fate and exposes a prior wrong Fate receipt', () => {
  const card = cards['c1:6402'];
  const parsed = effects.parse('Gain +1 ICON(cup/urn glyph).', 'c1', '6402', 'Allied');
  assert.deepEqual(parsed.effects, [{ type: 'progress', amount: 1 }]);
  assert.deepEqual(effects.parse('Gain +1 ICON(cup/urn glyph).', 'c1', '6402', 'Unfriendly').effects,
    [{ type: 'fate', amount: 1 }]);
  const context = { cycleId: 'c1', conditionRules: conditions,
    diplomacy: [{ id: 'hornsworn', bonus: 2 }],
    appliedEffects: { 'manual:1': { ruleVersion: 2, changes: [{ type: 'fate', amount: 1 }] } } };
  const row = effects.describe(card, context, resources).find(row => row.id === 'manual:1');
  assert.equal(row.conditionState, true);
  assert.equal(row.receiptMismatch, true, 'old settlements must remain available to undo before recalculating');
  const applied = effects.apply({ cycle: 'c1', cycleStats: { c1: { progress: '0', fate: '3' } } }, 'c1', row.effects);
  assert.equal(applied.record.cycleStats.c1.progress, '1');
  assert.equal(applied.record.cycleStats.c1.fate, '3');
});

test('Curselenders distinguishes the Cloud Thieves map symbol from its Babelian Debt gains', () => {
  const text = cards['c4:9334'].manual[0].text;
  assert.match(text, /on a ICON\(Cloud Thieves faction symbol\) Map Tile/);
  assert.equal(effects.iconIdentity('Cloud Thieves faction symbol', 'c4', '9334').kind, 'faction');
  const displayed = effects.displayIcons(text, 'c4', '9334');
  assert.match(displayed, /云贼派系标记.*Map Tile/);
  assert.match(displayed, /巴比伦债务/);
});

test('card-face audit conditions use Cyclopes status and Babelian Escalate starts at Fate eight', () => {
  for (const key of ['c2:13615', 'c2:13623']) {
    const card = cards[key];
    assert.equal(card.diplomacyFaction, 'cyclopes');
    for (const [local, cyclopes, expected] of [[2, 0, false], [0, 2, true]]) {
      const context = { cycleId: 'c2', conditionRules: conditions,
        diplomacy: [{ id: 'silenoi', bonus: local }, { id: 'cyclopes', bonus: cyclopes }] };
      assert.equal(effects.describe(card, context, resources)[0].conditionState, expected, 'a different Allied faction cannot activate the Cyclopean temple');
    }
  }
  for (const fate of [3, 7, 8]) {
    const row = delays.delayed(cards['c4:9327'], { cycleId: 'c4', conditionRules: conditions, stats: { fate } })
      .find(item => item.modifier === 'escalate');
    assert.equal(row.conditionState, fate >= 8);
  }
});

test('card-face audit manual Curse replacement and Abyss sequence produce one complete reminder', () => {
  const card = cards['c4:9332'];
  for (const bonus of [0, -3]) {
    const context = { cycleId: 'c4', conditionRules: conditions, stats: { fate: 0, babelianDebt: 0 },
      diplomacy: [{ id: 'test', bonus }] };
    const result = effects.combineManualReminders(card, effects.describe(card, context, resources), context);
    const curse = result.filter(row => row.id === 'manual-group:1-3');
    assert.equal(curse.length, 1);
    assert.match(curse[0].text, bonus === -3 ? /^Every Argonaut/ : /a random Argonaut/);
    assert.ok(!result.some(row => ['manual:1', 'manual:3'].includes(row.id)));
  }
  const abyss = cards['c3:13506'];
  const context = { cycleId: 'c3', diplomacy: [{ id: 'test', bonus: -2 }] };
  const sequence = effects.combineManualReminders(abyss, effects.describe(abyss, context, resources), context);
  assert.equal(sequence.length, 1);
  assert.match(sequence[0].text, /Gain \+1 Ω.*Gain as many Λ/);
});

test('drawn exploration card effects narrow to resolved branches and hide merchant trade tables', () => {
  const context = { window: {} };
  for (const script of ['resources', 'translations-data', 'translations']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, `../assets/exploration-card-${script}.js`), 'utf8'), context);
  }
  const preview = context.window.ATO_EXPLORATION_TRANSLATION_PREVIEW;
  const dataset = context.window.ATO_EXPLORATION_CARD_RESOURCES;
  const translations = context.window.ATO_EXPLORATION_CARD_TRANSLATIONS;
  const makeCtx = (cycleId, overrides = {}) => ({
    cycleId,
    conditionRules: conditions,
    resourceRules: resources,
    dataset,
    stats: {},
    diplomacy: [],
    record: { cycle: cycleId, resources: {} },
    ...overrides,
  });

  const plain = rows => Array.from(rows, row => [row[0], row[1]]);

  // 1) Replacement card: Trade Post (c1:6404)
  const tpFriendly = preview.resolveActiveRules('c1', '6404', makeCtx('c1', { diplomacy: [{ id: 'minoians', bonus: 1 }] }));
  assert.deepEqual(plain(tpFriendly.rows), [['友善或更佳', '获得 2 个船材资源。']]);
  assert.equal(tpFriendly.isMet(tpFriendly.rows[0]), true);
  const tpNeutral = preview.resolveActiveRules('c1', '6404', makeCtx('c1', { diplomacy: [{ id: 'minoians', bonus: 0 }] }));
  assert.deepEqual(plain(tpNeutral.rows), [['', '获得 1 个船材资源。']]);
  const tpUnknown = preview.resolveActiveRules('c1', '6404', makeCtx('c1'));
  assert.equal(tpUnknown.rows.length, 2, 'unknown diplomacy keeps both base and replacement');

  // 2) Base + extra card: Fishing Pier (c1:6406)
  const fpNeutral = preview.resolveActiveRules('c1', '6406', makeCtx('c1', { diplomacy: [{ id: 'minoians', bonus: 0 }] }));
  assert.deepEqual(plain(fpNeutral.rows), [['', '获得 2 个船材资源。']]);
  const fpDenounced = preview.resolveActiveRules('c1', '6406', makeCtx('c1', { diplomacy: [{ id: 'minoians', bonus: -2 }] }));
  assert.equal(fpDenounced.rows.length, 2);

  // 3) Diplomacy menu: Minoan Fleet (c1:6401) & Arete's Followers (c5:10300)
  const mfFriendly = preview.resolveActiveRules('c1', '6401', makeCtx('c1', {
    diplomacy: [{ id: 'minoians', bonus: 1 }], diplomacyFaction: 'minoians', stats: { fate: 3 },
  }));
  assert.deepEqual(plain(mfFriendly.rows), [['友善', '获得 4 个船材资源。']]);
  const mfUnknown = preview.resolveActiveRules('c1', '6401', makeCtx('c1', {
    diplomacyFaction: 'minoians', stats: { fate: 3 },
  }));
  assert.equal(mfUnknown.rows.length, 7, 'unknown diplomacy keeps lead + 6 branches while still hiding Fate 7+');
  const areteNeutral = preview.resolveActiveRules('c5', '10300', makeCtx('c5', {
    diplomacy: [{ id: 'arete', bonus: 0 }], diplomacyFaction: 'arete', stats: { fate: 2 },
  }));
  assert.deepEqual(plain(areteNeutral.rows), []);
  assert.equal(areteNeutral.merchant, false);

  // 4) All 5 merchants replace exchange tables with one short line; conditional bonus shows only when met or unknown
  for (const [cycle, id, bonus, expectedCount] of [
    ['c1', '13400', 0, 1],
    ['c1', '13400', 1, 2],
    ['c2', '13640', 0, 1],
    ['c3', '13537', 0, 1],
    ['c4', '9328', 0, 1],
    ['c4', '9328', -2, 2],
    ['c5', '10309', 0, 1],
    ['c5', '10309', 1, 2],
  ]) {
    const res = preview.resolveActiveRules(cycle, id, makeCtx(cycle, { diplomacy: [{ id: 'local', bonus }] }));
    assert.equal(res.merchant, true, `${cycle}:${id} must be recognized as merchant`);
    assert.equal(res.rows.length, expectedCount, `${cycle}:${id} bonus=${bonus}`);
    assert.equal(res.rows[0][1], '可与商人兑换资源（最多 5 类）。');
    assert.ok(!res.rows.some(([, text]) => text.includes('→') || /^贸易/.test(text)));
  }

  // 5) Narrative & multi-step cards: Dog Days, Propylon, Ambrosia Spill, Fast-Forwarded (including post-settlement), String Wish, Cackle
  const dogLow = preview.resolveActiveRules('c1', '6400', makeCtx('c1', { stats: { strangers: 1, crew: 5, fate: 2 } }));
  assert.deepEqual(plain(dogLow.rows), [['', '获得 1 名陌生人。']]);
  const dogHigh = preview.resolveActiveRules('c1', '6400', makeCtx('c1', { stats: { strangers: 3, crew: 5, fate: 7 } }));
  assert.equal(dogHigh.rows.length, 2);
  assert.match(dogHigh.rows[0][1], /每有 3 名陌生人/);
  assert.equal(dogHigh.rows[1][0], '阿尔戈号命运 7+');

  const propZero = preview.resolveActiveRules('c2', '13631', makeCtx('c2', { stats: { refugees: 0 } }));
  assert.deepEqual(plain(propZero.rows), [['', '获得 1 名难民。']]);
  const propOne = preview.resolveActiveRules('c2', '13631', makeCtx('c2', { stats: { refugees: 1 } }));
  assert.equal(propOne.rows.length, 4);
  assert.ok(!propOne.rows.some(([, text]) => text.includes('如果没有触发') || text.includes('如果此技能没有触发')));

  const spillLow = preview.resolveActiveRules('c2', '13635', makeCtx('c2', {
    record: { cycle: 'c2', resources: { 'c2-violentAmbrosia': 10 } }, stats: { fate: 2, refugees: 1 },
  }));
  assert.deepEqual(plain(spillLow.rows), [['', '0–15：神浆团只是微微晃荡。']]);

  const ffSettled = preview.resolveActiveRules('c3', '13536', makeCtx('c3', {
    stats: { paradox: 1 },
    appliedEffects: { 'conditional:fast-forwarded': { changes: [{ type: 'paradox', amount: -2 }] } },
  }));
  assert.equal(ffSettled.rows.length, 1);
  assert.equal(ffSettled.rows[0][0], '悖论 3+', 'pre-settlement paradox=3 keeps the resolved branch visible after settling');

  const wishInitial = preview.resolveActiveRules('c4', '9333', makeCtx('c4', {
    record: { cycle: 'c4', resources: {} }, stats: { fate: 0, babelianDebt: 0 },
  }));
  assert.equal(wishInitial.rows.length, 2);
  assert.match(wishInitial.rows[0][1], /获得 10 个诅咒船骇/);
  const wishRepay = preview.resolveActiveRules('c4', '9333', makeCtx('c4', {
    record: { cycle: 'c4', resources: { 'c4-cursedDerelict': 10 }, explorationPersistentEffects: { c4: { stringWish: { resource: 'cursedDerelict', remaining: 3 } } } },
    stats: { fate: 0, babelianDebt: 0 },
  }));
  assert.deepEqual(plain(wishRepay.rows), [['', '失去 3 个诅咒船骇，并擦除 1 个许愿线标记。']]);

  const cackleLow = preview.resolveActiveRules('c1', '6436', makeCtx('c1', { stats: { fate: 4 } }));
  assert.deepEqual(plain(cackleLow.rows), []);

  // 6) Smoke test every single one of the 223 cards with both empty and populated context
  for (const key of Object.keys(translations)) {
    const [cycle, id] = key.split(':');
    assert.ok(preview.resolveActiveRules(cycle, id, null), key);
    assert.ok(preview.resolveActiveRules(cycle, id, makeCtx(cycle, {
      diplomacy: [{ id: 'test', bonus: 0 }],
      mapKnown: true,
      mapFactions: [],
      stats: { fate: 0, crew: 5, hull: 5, strangers: 0, refugees: 0, paradox: 0, babelianDebt: 0, paranoia: 0 },
    })), key);
  }

  // 7) DOM renderEffects: merchants omit body when no bonus applies; non-merchants with no active rules show compact note
  function makeNode(tag) {
    const classes = new Set();
    return {
      tagName: tag.toUpperCase(),
      get className() { return [...classes].join(' '); },
      set className(value) { classes.clear(); String(value || '').split(/\s+/).filter(Boolean).forEach(c => classes.add(c)); },
      classList: {
        add: (...c) => c.forEach(x => classes.add(x)),
        toggle: (c, force) => (force === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (force ? classes.add(c) : classes.delete(c))),
        contains: (c) => classes.has(c),
      },
      children: [],
      textContent: '',
      attributes: {},
      setAttribute(k, v) { this.attributes[k] = String(v); },
      addEventListener() {},
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = [...nodes]; },
    };
  }
  const textOf = node => typeof node === 'string' ? node : (node.textContent || '') + (node.children || []).map(textOf).join('');
  const domCtx = { window: { document: { createElement: makeNode, documentElement: { dataset: {} } } } };
  for (const script of ['resources', 'translations-data', 'translations']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, `../assets/exploration-card-${script}.js`), 'utf8'), domCtx);
  }
  const domPreview = domCtx.window.ATO_EXPLORATION_TRANSLATION_PREVIEW;

  const smugglerTarget = makeNode('div');
  domPreview.renderEffects(smugglerTarget, 'c2', '13640', () => makeCtx('c2', { diplomacy: [{ id: 'silenoi', bonus: 0 }] }));
  assert.equal(smugglerTarget.children.length, 2, 'merchant shows concise one-line summary instead of empty body');
  assert.equal(smugglerTarget.children[0].className, 'exploration-rule-header');
  assert.match(textOf(smugglerTarget.children[1]), /可与商人兑换资源/);
  assert.ok(!textOf(smugglerTarget.children[1]).includes('→'));

  const cackleTarget = makeNode('div');
  domPreview.renderEffects(cackleTarget, 'c1', '6436', () => makeCtx('c1', { stats: { fate: 3 } }));
  assert.equal(cackleTarget.children.length, 2);
  assert.match(textOf(cackleTarget.children[1]), /当前无生效效果/);

  const fleetTarget = makeNode('div');
  domPreview.renderEffects(fleetTarget, 'c1', '6401', () => makeCtx('c1', {
    diplomacy: [{ id: 'minoians', bonus: 1 }], diplomacyFaction: 'minoians', stats: { fate: 3 },
  }));
  const fleetText = textOf(fleetTarget.children[1]);
  assert.match(fleetText, /友善.*获得.*4.*船材/);
  assert.ok(!fleetText.includes('根据你们与米诺斯人'));
  assert.ok(!fleetText.includes('移出卡组'));

  // Header-only mode omits body to avoid duplicating settlement text; renderRichText formats icons and ×N values.
  const headerOnly = makeNode('div');
  domPreview.renderEffects(headerOnly, 'c1', '6414', () => makeCtx('c1', { diplomacy: [{ id: 'minoians', bonus: -2 }] }), { body: false });
  assert.equal(headerOnly.children.length, 1);
  assert.equal(headerOnly.children[0].className, 'exploration-rule-header');

  const richNode = makeNode('span');
  domPreview.renderRichText(richNode, '石筑 ×2', 'c1');
  assert.equal(textOf(richNode), '石筑 ×2');
  assert.ok(richNode.children.some(child => child.className === 'exploration-translation-icon-label'));
  assert.ok(richNode.children.some(child => child.className === 'exploration-rule-value' && child.textContent === '×2'));

  // Original-style hexagonal badges: Friendly+ -> 友善+ (green), Neutral -> 中立 (yellow), Denounced- -> 恶劣− (red), track thresholds -> [icon]/N+ (red or green when positive).
  const friendlyPill = makeNode('span');
  domPreview.renderConditionBadge(friendlyPill, '友善或更佳', 'c1', true);
  assert.equal(textOf(friendlyPill), '友善+');
  assert.ok(friendlyPill.children[0].className.includes('is-positive'));
  assert.ok(friendlyPill.children[0].className.includes('is-met'));

  const neutralPill = makeNode('span');
  domPreview.renderConditionBadge(neutralPill, '中立', 'c1', true);
  assert.equal(textOf(neutralPill), '中立');
  assert.ok(neutralPill.children[0].className.includes('is-neutral'));

  const denouncedPill = makeNode('span');
  domPreview.renderConditionBadge(denouncedPill, '恶劣或更差', 'c1', true);
  assert.equal(textOf(denouncedPill), '恶劣−');
  assert.ok(denouncedPill.children[0].className.includes('is-negative'));

  const positiveRefugeePill = makeNode('span');
  domPreview.renderConditionBadge(positiveRefugeePill, '难民 ≥ 5', 'c2', true, '迷宫碎片 ×2');
  assert.ok(positiveRefugeePill.children[0].className.includes('is-positive'));

  const orPill = makeNode('span');
  domPreview.renderConditionBadge(orPill, '阿尔戈号命运 ≥ 8 或 巴比伦债务 ≥ 4', 'c4', true, '失去 1 个泰坦。');
  assert.ok(orPill.children[0].className.includes('is-negative'));
  const hexes = orPill.children[0].children.filter(node => node.className.includes('exploration-condition-hex'));
  assert.equal(hexes.length, 2);
  assert.equal(textOf(hexes[0]), '/8+');
  assert.equal(hexes[0].children[0].tagName, 'IMG');
  assert.equal(textOf(hexes[1]), '/4+');
  assert.equal(hexes[1].children[0].tagName, 'IMG');
});
