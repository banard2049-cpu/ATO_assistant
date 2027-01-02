const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');

function dashboardFunction(name) {
  const match = html.match(new RegExp('^( *)(?:async )?function ' + name + '\\([^]*?^\\1}', 'm'));
  assert.ok(match, `index.html 缺少函数 ${name}`);
  return match[0];
}

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function harness() {
  const sandbox = {
    window: {},
    escapeHtml,
    currentCycleConfig: () => ({ id: 'c1' }),
    cachedArgoRecord: { cycle: 'c1', fate: '2' },
    state: {
      day: 7,
      mapCurrentTileIsLatestRevealed: true,
      nextBattleTerrain: { terrain: 'Giant Shell (Inner 3)', hub: 'Plight of the People', source: 'α · The Catch' },
    },
    currentMapTileLabel: () => '046',
    currentMapTagSet: () => new Set(['progress', 'calamity']),
    getMapProgressTechReminders: () => [],
    getMnemosPendingReminders: () => [{
      title: '忒勒巴科斯「破碎的承诺」→ M026',
      tag: { label: '回忆突破', className: 'battle-tech milestone' },
      desc: '忒勒巴科斯的回忆卡「破碎的承诺」进度已达 10，节点 M026 待结算。',
      html: '<a class="mnemos-node-link" href="./story/index.html?book=c1&amp;chapter=mnemos-breakthroughs&amp;entry=M026">跳转故事书 M026</a>',
      className: 'milestone',
    }],
    getStructureTechContext: () => ({ location: 'city' }),
    structureSaveReminders: () => [],
    doomSaveFateSources: () => [],
    normalizeNextBattleTerrain: value => value,
    renderCardTokenPlacementTools: () => '<div class="card-token-placement-tools"></div>',
    todayTrackIcons: () => [
      { label: '战斗', className: 'battle' },
      { label: '结构科技', className: 'structure-tech' },
    ],
    getMoveMapReminders: () => [],
    getSurveyMapReminders: () => [],
    getExplorationStepTokenReminders: () => [],
  };
  sandbox.window.ATO_STRUCTURE_TECH_RULES = { canNegotiate: () => true };
  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'assets/survey-terrain-localization.js'), 'utf8'), context, {
    filename: 'assets/survey-terrain-localization.js',
  });
  for (const name of [
    'currentArgoFateValue', 'argoFateChipHtml', 'getNegotiationReminders',
    'getStoryMapReminders', 'getDoomMapReminders', 'getNextBattleTerrainReminder',
    'getStepTrackReminders', 'renderStepTrackReminders',
  ]) {
    vm.runInContext(dashboardFunction(name), context);
  }
  return context;
}

test('进展、回忆突破、无豁免灾祸和今日战斗不直接展示正文，改为悬停/长按提示', () => {
  const c = harness();

  const storyMarkup = c.renderStepTrackReminders(c.getStepTrackReminders('story'), 'story');
  assert.doesNotMatch(storyMarkup, /class="step-track-desc"/);
  assert.match(storyMarkup, /data-dashboard-help><span class="step-track-tag structure-tech advance">进展<\/span><span class="step-track-title-text" tabindex="0" aria-describedby="stepReminderHelp-story-0">新探索板块放置进展<\/span><\/span>/);
  assert.match(storyMarkup, /<p id="stepReminderHelp-story-0" class="dashboard-help" role="tooltip" hidden>046 是最新揭示的板块，且带有进展指示物标记。请在故事步骤放置 1 个进展。<\/p>/);
  assert.match(storyMarkup, /data-dashboard-help><span class="step-track-tag battle-tech milestone">回忆突破<\/span><span class="step-track-title-text" tabindex="0" aria-describedby="stepReminderHelp-story-1">忒勒巴科斯「破碎的承诺」→ M026<\/span><\/span>/);
  assert.match(storyMarkup, /<p id="stepReminderHelp-story-1" class="dashboard-help" role="tooltip" hidden>忒勒巴科斯的回忆卡「破碎的承诺」进度已达 10，节点 M026 待结算。<\/p>/);
  assert.match(storyMarkup, /<span class="step-track-action"><a class="mnemos-node-link"/);

  const doomMarkup = c.renderStepTrackReminders(c.getStepTrackReminders('doom'), 'doom');
  assert.doesNotMatch(doomMarkup, /class="step-track-desc"/);
  assert.match(doomMarkup, /<p id="stepReminderHelp-doom-0" class="dashboard-help" role="tooltip" hidden>046 带有灾祸标记。请在灾祸步骤放置 1 个灾祸指示物。<\/p>/);
});

test('下次战斗特殊板块仍直接展示正文且不套用隐藏说明浮层', () => {
  const c = harness();
  const encounterMarkup = c.renderStepTrackReminders(c.getStepTrackReminders('encounter'), 'encounter');
  assert.match(encounterMarkup, /aria-describedby="stepReminderHelp-encounter-0">今日战斗<\/span>/);
  assert.match(encounterMarkup, /<p id="stepReminderHelp-encounter-0" class="dashboard-help" role="tooltip" hidden>时间表标记了今日战斗，请进入故事书战斗模块处理。<\/p>/);
  assert.match(encounterMarkup, /<span class="step-track-tag battle-tech tile">板块<\/span><span>下次战斗特殊板块<\/span>/);
  assert.match(
    encounterMarkup,
    /<p class="step-track-desc" data-term-scope="survey-record"><span data-term-variant="fan" data-language-ignore>塞壬居壳（内圈3），来源：人民的困境 · α · 捕获。<\/span><span data-term-variant="official" data-language-ignore hidden>巨型贝壳（内圈3），来源：人民的困境 · α · 网中物。<\/span><span data-term-variant="en" data-language-ignore hidden>Giant Shell \(Inner 3\), Source: Plight of the People · α · The Catch\.<\/span><\/p>/,
  );
  assert.doesNotMatch(encounterMarkup, /stepReminderHelp-encounter-1/);
});

test('可折叠的「当前地点可谈判」将提示浮层放在 details 外，折叠时也能悬停/长按显示', () => {
  const c = harness();
  const devMarkup = c.renderStepTrackReminders(c.getStepTrackReminders('development'), 'development');
  assert.doesNotMatch(devMarkup, /class="step-track-desc"/);
  assert.match(devMarkup, /<summary class="step-track-title" data-dashboard-help aria-describedby="stepReminderHelp-development-0">/);
  const detailsClose = devMarkup.indexOf('</details>');
  const tipStart = devMarkup.indexOf('<p id="stepReminderHelp-development-0" class="dashboard-help" role="tooltip" hidden>');
  assert.ok(detailsClose > 0 && tipStart > detailsClose, 'tooltip must be outside </details> so collapsed details does not hide it');
});

test('探索卡的 hint 说明也走统一的悬停/长按 dashboard-help 浮层', () => {
  const c = harness();
  const markup = c.renderStepTrackReminders([{
    title: '探索卡 · 测试卡 · 进展 +1',
    hint: '通常 · 放置 1 进展',
    tag: { label: '进展', className: 'structure-tech advance' },
    desc: '',
    className: 'tech story-progress advance exploration-card',
  }], 'story');
  assert.doesNotMatch(markup, /class="step-track-desc"/);
  assert.match(markup, /aria-describedby="stepReminderHelp-story-0">探索卡 · 测试卡 · 进展 \+1<\/span>/);
  assert.match(markup, /<p id="stepReminderHelp-story-0" class="dashboard-help" role="tooltip" hidden>通常 · 放置 1 进展<\/p>/);
});

test('bindDashboardHelp 兼容锚点自身带 aria-describedby（如 summary）与子元素带 aria-describedby', () => {
  const listeners = { shell: {}, document: {}, window: {} };
  const tip = { id: 'tip-1', hidden: true, style: {}, offsetWidth: 160, offsetHeight: 40, contains: () => false };
  const summaryAnchor = {
    getClientRects: () => [{ left: 20, top: 80, bottom: 104 }],
    getBoundingClientRect: () => ({ left: 20, top: 80, bottom: 104 }),
    matches: sel => sel === '[aria-describedby]',
    querySelector: () => null,
    getAttribute: name => (name === 'aria-describedby' ? 'tip-1' : null),
    closest: sel => (sel === '[data-dashboard-help]' ? summaryAnchor : null),
    contains: node => node === summaryAnchor,
  };
  let scheduled = null;
  const sandbox = {
    elements: { appShell: { addEventListener: (type, fn) => { listeners.shell[type] = fn; } } },
    document: {
      documentElement: { clientWidth: 1000 },
      getElementById: id => (id === 'tip-1' ? tip : null),
      addEventListener: (type, fn) => { listeners.document[type] = fn; },
    },
    window: { addEventListener: (type, fn) => { listeners.window[type] = fn; } },
    innerHeight: 800,
    setTimeout: fn => { scheduled = fn; return 1; },
    clearTimeout: () => { scheduled = null; },
    requestAnimationFrame: fn => fn(),
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(dashboardFunction('bindDashboardHelp'), context);
  context.bindDashboardHelp();

  listeners.shell.pointerover({ pointerType: 'mouse', buttons: 0, target: summaryAnchor, relatedTarget: null });
  assert.ok(scheduled, 'mouse hover schedules tooltip');
  scheduled();
  assert.equal(tip.hidden, false);
  listeners.shell.pointerout({ pointerType: 'mouse', target: summaryAnchor, relatedTarget: null });
  assert.equal(tip.hidden, true);
});

test('探索卡灾祸提醒保留灾祸红底色，豁免控件高度与左侧放置块保持一致', () => {
  const css = fs.readFileSync(path.join(root, 'api/dashboard.css'), 'utf8');
  const explorationIdx = css.indexOf('.app .step-track-reminder.exploration-card {');
  const calamityIdx = css.indexOf('.app .step-track-reminder.calamity {');
  assert.ok(explorationIdx > 0 && calamityIdx > explorationIdx,
    '.calamity 必须排在 .exploration-card 之后，避免探索卡灾祸被黑灰底覆盖');
  assert.match(css, /\.app \.step-track-reminder\.calamity \{[^}]*background:\s*#f8ded8;[^}]*\}/);
  assert.match(css, /\.app \.step-track-reminder\.calamity \{[^}]*border-left:\s*4px solid #a52206;/);
  assert.match(css, /\.app \.exploration-token-placement-tools > \.structure-save-reminder \{[^}]*margin:\s*0;[^}]*padding:\s*2px 6px;/);
  assert.match(css, /\.app \.exploration-token-placement-tools > \.structure-save-reminder > \.exploration-settle-actions button \{[^}]*min-height:\s*24px;[^}]*padding:\s*2px 7px;/);
  assert.match(css, /\.step-title \{[^}]*margin-bottom:\s*0;/);
});
