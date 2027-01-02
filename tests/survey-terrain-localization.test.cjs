/*
 * 遭遇步骤「下次战斗特殊板块」三语映射回归（assets/survey-terrain-localization.js）。
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');

function extractLiteral(name) {
  const start = html.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `index.html 缺少常量 ${name}`);
  const open = html.slice(start).search(/[[{]/);
  const from = start + open;
  let depth = 0;
  for (let i = from; i < html.length; i += 1) {
    const ch = html[i];
    if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (!depth) return vm.runInNewContext(`(${html.slice(from, i + 1)})`, {});
    }
  }
  throw new Error(`常量 ${name} 没有闭合`);
}

function loadWindow(file, key) {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sandbox, { filename: file });
  return sandbox.window[key];
}

const loc = loadWindow('assets/survey-terrain-localization.js', 'ATO_SURVEY_TERRAIN_LOCALIZATION');
const survey = extractLiteral('surveyConstantData');
const terms = loadWindow('assets/ato-terms.js', 'ATO_TERMS');
const surveyScope = '[data-term-scope~="survey-record"]';
const officialSurveyTerms = new Map(terms.filter((pair) => pair.scope === surveyScope).map((pair) => [pair.from, pair.to]));

const terrainDataSource = fs.readFileSync(path.join(root, 'ss/terrain-data.js'), 'utf8');
const terrainNamesMatch = terrainDataSource.match(/const terrainCardNames = (\{[\s\S]*?\n  \});/);
assert.ok(terrainNamesMatch, 'ss/terrain-data.js 缺少 terrainCardNames');
const terrainCardNames = vm.runInNewContext(`(${terrainNamesMatch[1]})`, {});

test('Giant Shell / Plight of the People / α · The Catch 在民间、官中与英文下映射准确', () => {
  const result = loc.formatNextBattleTerrainReminder({
    terrain: 'Giant Shell (Inner 3)',
    hubId: 'plight-of-the-people',
    boxId: 'alpha',
    hub: 'Plight of the People',
    source: 'α · The Catch',
  });
  assert.equal(result.fan, '塞壬居壳（内圈3），来源：人民的困境 · α · 捕获。');
  assert.equal(result.official, '巨型贝壳（内圈3），来源：人民的困境 · α · 网中物。');
  assert.equal(result.en, 'Giant Shell (Inner 3), Source: Plight of the People · α · The Catch.');
});

test('旧存档（无 hubId/boxId）与同名跨循环箱名（Changing of the Guard）均能准确区分', () => {
  const c1 = loc.formatNextBattleTerrainReminder({
    terrain: 'Maze Outcrop (Inner 3)',
    hub: 'Dreams Laid Bare',
    source: '1-2 · Changing of the Guard',
  });
  assert.equal(c1.fan, '迷宫露头（内圈3），来源：暴露的梦境 · 1-2 · 卫队交接。');
  assert.equal(c1.official, '迷阵露头层（内圈3），来源：赤裸的梦想 · 1-2 · 新的守卫。');

  const c5 = loc.formatNextBattleTerrainReminder({
    terrain: 'Trireme Graveyard (Inner 3)',
    hub: 'Death Before Dishonor',
    source: '7-8 · Changing of the Guard',
  });
  assert.equal(c5.fan, '沉船墓地（内圈3），来源：宁为玉碎，不为瓦全 · 7-8 · 卫队换防。');
  assert.equal(c5.official, '沉船墓地（内圈3），来源：宁为玉碎，不为瓦全 · 7-8 · 卫队换防。');
});

test('C1-C5 全部特殊板块、中枢名与冒险箱名在民间中文与官中下均无英文残留', () => {
  const hasLatin = (value) => /[A-Za-z]/.test(value);
  const leftovers = [];
  for (const cycle of ['c1', 'c2', 'c3', 'c4', 'c5']) {
    const table = survey[cycle];
    const summaryByHub = new Map(table.summary.map((row) => [row.hubId, row]));
    for (const hub of table.hubs) {
      const row = summaryByHub.get(hub.id);
      assert.ok(row, `${cycle} 缺少中枢总表项 ${hub.id}`);
      for (const [boxId, roll, title] of hub.boxes) {
        const res = loc.formatNextBattleTerrainReminder({
          terrain: row.terrain,
          hubId: hub.id,
          boxId,
          hub: hub.title,
          source: `${roll} · ${title}`,
        });
        if (hasLatin(res.fan)) leftovers.push(`${cycle}/${hub.id}/${boxId} fan: ${res.fan}`);
        if (hasLatin(res.official)) leftovers.push(`${cycle}/${hub.id}/${boxId} official: ${res.official}`);
      }
    }
  }
  assert.deepEqual(leftovers, []);
});

test('C1-C3 官中译名与 assets/ato-terms.js（survey-record）及 ss/terrain-data.js 完全一致', () => {
  const toSlug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  for (const cycle of ['c1', 'c2', 'c3']) {
    const table = survey[cycle];
    for (const row of table.summary) {
      const base = row.terrain.replace(/\s*\([^)]*\)\s*$/, '').trim();
      const cardPair = terrainCardNames[toSlug(base)];
      assert.ok(cardPair, `ss/terrain-data.js 缺少地形 ${base}`);
      assert.equal(loc.localizeTerrain(base, 'fan'), cardPair[0]);
      assert.equal(loc.localizeTerrain(base, 'official'), cardPair[1] || cardPair[0]);
      assert.equal(loc.localizeTerrain(base, 'official'), officialSurveyTerms.get(base));
    }
    for (const hub of table.hubs) {
      assert.equal(loc.localizeHub(hub.title, hub.id, 'official'), officialSurveyTerms.get(hub.title));
      for (const [, , title] of hub.boxes) {
        assert.equal(loc.localizeBoxTitle(title, hub.title, 'official'), officialSurveyTerms.get(title));
      }
    }
  }
});

test('C5 海沟 (IX4) 区域后缀转为中文（1×4），自定义文本原样透传', () => {
  const trench = loc.formatNextBattleTerrainReminder({
    terrain: 'Trench (IX4)',
    hubId: 'the-greater-good',
    hub: 'The Greater Good',
    source: '7-8 · Wreck',
  });
  assert.equal(trench.fan, '海沟（1×4），来源：大义 · 7-8 · 残骸。');
  assert.equal(trench.official, '海沟（1×4），来源：大义 · 7-8 · 残骸。');
  assert.equal(trench.en, 'Trench (IX4), Source: The Greater Good · 7-8 · Wreck.');

  const custom = loc.formatNextBattleTerrainReminder({ terrain: '特殊地形' });
  assert.equal(custom.fan, '特殊地形。');
  assert.equal(custom.official, '特殊地形。');
});
