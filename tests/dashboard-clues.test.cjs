const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const datasetSource = fs.readFileSync(path.join(root, 'assets/story-doom-card-data.js'), 'utf8');
const clueSource = fs.readFileSync(path.join(root, 'assets/clues/clue-data.js'), 'utf8');
const cloudChaseSource = fs.readFileSync(path.join(root, 'map/c4-cloud-chase.js'), 'utf8');

function dashboardFunction(name) {
  const match = html.match(new RegExp('^( *)(?:async )?function ' + name + '\\([^]*?^\\1}', 'm'));
  assert.ok(match, `index.html must define ${name}`);
  return match[0];
}

function dashboard({ cycle = 'c1', story = 0, progress = 0, doom = 0 } = {}) {
  const calls = { commit: 0 };
  const sandbox = {
    window: {},
    console,
    state: {
      day: 12,
      cardTracks: {
        story: { position: story, progress },
        inwardOdyssey: { position: 0, progress: 0 },
        doom: { position: doom, progress: 0, doom: 0 },
      },
      clues: { acquired: [], decks: {}, randoms: {} },
    },
    currentCycleConfig: () => ({ id: cycle }),
    getMapHref: () => `./map/index.html?cycle=${cycle}`,
    saveState: () => {},
    renderFlow: () => {},
    ownsDashboardWriteLease: () => true,
    isPlainObject: value => Boolean(value) && typeof value === 'object' && !Array.isArray(value),
    escapeHtml: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    cluePanelNotice: { tone: '', text: '' },
    clueFlipSides: new Set(),
    cluePreviewState: { code: '', side: 'front' },
    elements: {
      cardTrackDialog: { dataset: { group: 'story' } },
      cardTrackBody: { innerHTML: '' },
      cardTrackTitle: { textContent: '' },
      cluePreviewMeta: { innerHTML: '' },
    },
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(datasetSource, context);
  vm.runInContext(clueSource, context);
  vm.runInContext(cloudChaseSource, context);
  context.storyDoomData = context.window.ATO_STORY_DOOM_DATA;
  context.cardTrackGroups = {
    story: {
      title: '故事',
      tracks: [
        { key: 'story', label: '故事卡', source: 'storySteps', fixed: false },
        { key: 'inwardOdyssey', label: '内蕴奥德赛', source: 'inwardOdyssey', fixed: true },
      ],
    },
    doom: { title: '灾祸', tracks: [{ key: 'doom', label: '灾祸卡', source: 'doomSteps', fixed: false }] },
  };
  context.clueCommit = () => {
    calls.commit += 1;
    context.renderCardTrackDialog();
  };
  context.ensureCardTracks = () => context.state.cardTracks;
  for (const name of [
    'normalizeCounterValue', 'activeStoryDoomData', 'cardTrackCard', 'cardTrackPreviewCard',
    'cardTrackStatus', 'cardTrackMeta', 'cardTrackTokenState', 'cardTokenLimitText',
    'cardTrackTokenCardKey', 'rememberCardTrackTokenPlacement', 'restoreCardTrackTokenPlacement',
    'normalizeClues', 'clueData', 'clueCards', 'clueGroups', 'clueCardByCode', 'clueGroupById',
    'clueCycleCards', 'clueCycleGroups', 'ensureClues', 'clueOwnedCodes', 'clueTrackSteps',
    'clueCurrentStep', 'clueGateState', 'clueStageState', 'clueGroupActionComplete',
    'clueCardEffect', 'clueEffectTriggerLabel',
    'clueCardEffectText', 'clueGroupSortKey', 'setClueNotice',
    'clueNorm', 'clueSubsequence', 'clueParagraphKey', 'clueMatchScore', 'clueSearch',
    'clueHitCaption', 'renderClueSuggestHtml', 'updateClueSuggestions', 'focusClueGroup',
    'acquireClueCard', 'submitClueCode', 'removeClueCard', 'drawRandomClue', 'shuffleClueCodes',
    'clueDeckRule', 'clueDeckStageAvailability', 'clueDeckAvailability', 'clueProgressActionKey', 'clueProgressActionState',
    'markClueProgressAction', 'markClueTileUsed', 'clueDeckDrawMode', 'clueOnDrawMode', 'clueOnDrawLabel', 'clueOnDrawHint',
    'clueCloudChaseMeta', 'clueCloudChaseBadge', 'isMapControlledClueGroup', 'clueMapControlHtml',
    'buildClueDeck', 'drawClueDeckCard', 'pickClueDeckCard', 'discardClueDeckCard',
    'resolveClueProgressAction', 'applyClueOnGainDeckEffect', 'returnClueDeckRevealed', 'shuffleClueDeck', 'dissolveClueDeck',
    'clueActionButtonsHtml', 'clueActionRowHtml', 'clueCardFigureHtml', 'clueViaLabel',
    'clueProgressActionKey', 'clueProgressActionState', 'markClueProgressAction', 'markClueTileUsed',
    'setClueHidden', 'renderCluePreviewMeta', 'renderClueOwnedHtml', 'renderCluePanelHtml',
    'clueCurrentTileId', 'clueTilePick', 'cluePickTiles', 'cluePickTileLabel', 'takeClueByTile',
    'drawClueTileProgressRandom',
    'cardTrackSpecialTokenDefinitions', 'cardTrackSpecialTokens', 'cardSpecialTokenArtHtml',
    'renderCardSpecialTokenOverlay', 'renderCardSpecialTokenTools', 'refreshCardSpecialTokenViews',
    'addCardTrackSpecialToken', 'setCardTrackSpecialTokenPosition',
    'renderCardTrackDialog',
  ]) vm.runInContext(dashboardFunction(name), context);
  context.calls = calls;
  return context;
}

function panel(context) {
  context.renderCardTrackDialog('story');
  return context.elements.cardTrackBody.innerHTML;
}

test('normalizeClues 只保留当前循环真实存在的编号，并在读档时剔重', () => {
  const app = dashboard();
  const result = app.normalizeClues({
    acquired: [
      { code: 'ac0053', via: 'random' },
      { code: 'AC0053', via: 'direct' },
      { code: 'BC1172', via: 'direct' },
      { code: 'NOPE99', via: 'direct' },
    ],
    decks: {
      // c1 的 2B 牌堆里混进一张已获得的卡和一张不存在的卡
      'c1-1': { codes: ['AC0057', 'AC0053', 'XX0000'], drawn: ['AC0058'] },
      'c2-7': { codes: ['BC1172'] },
    },
    randoms: { 'c1-0': { code: 'AC0054' }, 'c1-1': { code: 'AC0057' } },
  }, 'c1');
  assert.equal(result.acquired.map(entry => entry.code).join(','), 'AC0053');
  assert.equal(result.acquired[0].groupId, 'c1-0');
  assert.equal(result.decks['c1-1'].codes.join(','), 'AC0057');
  assert.equal(result.decks['c1-1'].drawn.join(','), 'AC0058');
  assert.ok(!result.decks['c2-7'], '跨循环的牌堆必须丢弃');
  assert.equal(Object.keys(result.randoms).join(','), '', '未获得的随机结果不应保留');
});

test('旧存档里误弃的 AC0068／AC0069 读档时迁回神庙牌堆', () => {
  const app = dashboard({ story: 5 });
  const result = app.normalizeClues({
    decks: {
      'c1-2': {
        codes: ['AC0067', 'AC0071'],
        discarded: ['AC0068', 'AC0069', 'AC0070'],
      },
    },
  }, 'c1');
  const deck = result.decks['c1-2'];
  assert.equal(deck.discarded.join(','), 'AC0070');
  assert.equal([...deck.codes].sort().join(','), 'AC0067,AC0068,AC0069,AC0071');
});

test('随机按钮要等故事推进到对应卡面且满足进展门槛', () => {
  const before = dashboard({ story: 4, progress: 1 }); // 2B，2A 已过
  assert.equal(before.clueGateState(before.clueGroupById('c1-0')).ready, true);

  const onCard = dashboard({ story: 4, progress: 1 });
  // c1 storySteps: 1A,1B,2A…；position 3 = 2A
  onCard.state.cardTracks.story = { position: 3, progress: 1 };
  assert.equal(onCard.clueGateState(onCard.clueGroupById('c1-0')).ready, false);
  onCard.state.cardTracks.story = { position: 3, progress: 2 };
  assert.equal(onCard.clueGateState(onCard.clueGroupById('c1-0')).ready, true);

  const notStarted = dashboard({ story: 0 });
  assert.equal(notStarted.clueGateState(notStarted.clueGroupById('c1-0')).ready, false);
  assert.match(panel(notStarted), /故事卡尚未开始/);
});

test('直接获得：编号输入命中卡面，重复获得与错循环都会被拒绝', () => {
  const app = dashboard({ story: 2 });
  app.submitClueCode('ac0074');
  assert.equal(app.state.clues.acquired.map(entry => entry.code).join(','), 'AC0074');
  assert.equal(app.state.clues.acquired[0].via, 'direct');
  assert.equal(app.state.clues.acquired[0].at, '1B');

  app.submitClueCode('0074');
  assert.equal(app.state.clues.acquired.length, 1, '重复编号不应再记一次');
  assert.match(app.cluePanelNotice.text, /已获得/);

  app.submitClueCode('BC1172');
  assert.equal(app.state.clues.acquired.length, 1);
  assert.match(app.cluePanelNotice.text, /Cycle 2/);
});

test('随机获得只抽一次（c1 2A 为一次性 4 选 1），抽到的卡进入已获得', () => {
  const app = dashboard({ story: 3, progress: 2 });
  const group = app.clueGroupById('c1-0');
  app.drawRandomClue('c1-0');
  assert.equal(app.state.clues.acquired.length, 1);
  const picked = app.state.clues.acquired[0].code;
  assert.ok(group.codes.includes(picked), '抽到的卡必须来自该组');
  assert.equal(app.state.clues.acquired[0].via, 'random');
  assert.equal(app.state.clues.randoms['c1-0'].code, picked);

  app.drawRandomClue('c1-0');
  assert.equal(app.state.clues.acquired.length, 1, '一次性随机组不可重复抽');
  assert.match(app.cluePanelNotice.text, /已抽取过/);
  assert.doesNotMatch(panel(app), /data-clue-random="c1-0"/, '已完成的随机动作不再占面板');
  assert.doesNotMatch(panel(app), /data-clue-group="c1-0"/);
});

test('C1 2B 按规则组牌堆：旗舰先放一边，按 2A 的 ➤ 数量移除后再洗回', () => {
  const app = dashboard({ story: 4 });
  app.buildClueDeck('c1-1', { story2AProgress: 3, params: { story2AProgress: 3 } });
  const deck = app.state.clues.decks['c1-1'];
  assert.equal(deck.aside.join(','), 'AC0066', '旗舰要先放一边');
  assert.equal(deck.removed.length, 3, '2A 上 3 个 ➤ 就随机移除 3 张');
  assert.equal(deck.codes.length, 7, '10 张 - 移除 3 张 = 7 张追击牌堆');
  assert.ok(deck.codes.includes('AC0066'), '旗舰要洗回追击牌堆');
  assert.equal(app.state.clues.acquired.length, 0, '被移除的卡不能算已获得');
  assert.match(panel(app), /牌堆 <strong>7<\/strong> 张/);
  assert.match(panel(app), /已移除 3 张/);

  app.state.mapSnapshot = { cycleId: 'c1', currentTileId: '031', currentTileTags: ['river'] };
  const first = deck.codes[0];
  app.drawClueDeckCard('c1-1');
  assert.equal(app.state.clues.decks['c1-1'].codes.length, 6);
  // 追击牌堆：抽到 → 结算 → 移出游戏，卡不进「已获得」，落在归档里。
  assert.equal(app.state.clues.acquired.length, 0, '追击牌堆抽到后归档，不算已获得');
  assert.equal(app.state.clues.decks['c1-1'].archived.join(','), first);
  assert.match(app.cluePanelNotice.text, new RegExp(first), '通知只报抽到了哪张');
  assert.doesNotMatch(app.cluePanelNotice.text, /移出游戏|放一边/, '不再显示去向说明');
  assert.match(panel(app), /已归档 1/);
});

test('C1 神庙牌堆按板块只搜索一次，换板块后才允许再次抽', () => {
  const app = dashboard({ story: 5 });
  app.buildClueDeck('c1-2');
  const deck = app.state.clues.decks['c1-2'];
  app.state.mapSnapshot = { cycleId: 'c1', currentTileId: '031', currentTileTags: [] };
  app.drawClueDeckCard('c1-2');
  assert.equal(app.state.clues.acquired.length, 1);
  assert.equal(deck.usedTiles.join(','), '031');

  const before = deck.codes.length;
  app.drawClueDeckCard('c1-2');
  assert.equal(deck.codes.length, before, '同一神庙不能重复搜索');
  assert.match(app.cluePanelNotice.text, /已经结算过这张牌堆/);

  app.state.mapSnapshot = { cycleId: 'c1', currentTileId: '032', currentTileTags: [] };
  app.drawClueDeckCard('c1-2');
  assert.equal(deck.usedTiles.sort().join(','), '031,032');
});

test('C1 神庙 2/5/9 ➤ 按进展逐个结算，不能提前或重复点', () => {
  const app = dashboard({ story: 5, progress: 0 });
  app.buildClueDeck('c1-2');
  const deck = app.state.clues.decks['c1-2'];
  deck.codes = ['AC0067', 'AC0070', 'AC0071'];

  assert.match(app.clueProgressActionState(app.clueGroupById('c1-2'), deck).reason, /第 2 枚进展/);
  app.resolveClueProgressAction('c1-2', 'discard');
  assert.equal(deck.discarded.length, 0, '未到 2 ➤ 时不得弃牌');

  app.state.cardTracks.story.progress = 2;
  app.resolveClueProgressAction('c1-2', 'discard');
  assert.equal(deck.progressUsed.join(','), '2:discard');
  assert.equal(deck.discarded.join(','), 'AC0067');

  app.state.cardTracks.story.progress = 5;
  app.resolveClueProgressAction('c1-2', 'discard');
  assert.equal(deck.progressUsed.join(','), '2:discard,5:discard');
  assert.equal(deck.discarded.join(','), 'AC0067,AC0070');

  app.state.cardTracks.story.progress = 9;
  app.resolveClueProgressAction('c1-2', 'draw');
  assert.equal(deck.progressUsed.join(','), '2:discard,5:discard,9:draw');
  assert.equal(app.state.clues.acquired.map(entry => entry.code).join(','), 'AC0071');
});

test('C3 事件牌堆只允许 1/3/5 ➤ 额外抽，不显示无门槛的抽牌按钮', () => {
  const app = dashboard({ cycle: 'c3', story: 3, progress: 0 });
  const group = app.clueGroups().find(item => item.cycle === 'c3' && item.label === 'STORY 2A');
  app.buildClueDeck(group.id);
  const deck = app.state.clues.decks[group.id];
  assert.doesNotMatch(panel(app), new RegExp(`data-clue-deck-draw="${group.id}"`));
  assert.match(app.clueProgressActionState(group, deck).reason, /第 1 枚进展/);

  app.state.cardTracks.story.progress = 1;
  app.resolveClueProgressAction(group.id, 'draw');
  assert.equal(deck.progressUsed.join(','), '1:draw');
  assert.equal(deck.codes.length, 2);
  assert.equal(app.state.cardTracks.story.progress, 1, '结算进展触发不自动扣除故事进展');
});

test('C2 1B 是 4 选 1 抽完回盒，不是牌堆', () => {
  const app = dashboard({ cycle: 'c2', story: 2 });
  const group = app.clueGroups().find(item => item.cycle === 'c2' && item.label === 'STORY 1B');
  assert.equal(group.action, 'random');
  assert.equal(group.codes.length, 4);
  assert.equal(app.clueGateState(group).ready, true);
  assert.doesNotMatch(panel(app), new RegExp(`data-clue-deck-build="${group.id}"`));
});

test('C2 3B 红色线索放一边备用，不洗进身份卡组', () => {
  const app = dashboard({ cycle: 'c2', story: 6 });
  const red = app.clueGroups().find(item => item.cycle === 'c2' && item.label === 'RED CLUE 3B');
  const blue = app.clueGroups().find(item => item.cycle === 'c2' && item.label === 'BLUE CLUE 3B');
  assert.equal(red.action, 'aside');
  assert.equal(blue.action, 'deck');
  // 备用组不再铺说明文字，只显示「还剩 / 已加入牌堆」两个数。
  const html = panel(app);
  assert.doesNotMatch(html, /放在一边备用（不参与身份卡组洗牌）/);
  assert.doesNotMatch(html, /到 0143 再按段落指示使用/);
  assert.match(html, /还剩 6 张 · 已加入牌堆 0 张/);
});

test('C2 身份牌获得时触发卡面效果，把对应红牌洗入身份牌堆', () => {
  const app = dashboard({ cycle: 'c2', story: 6 });
  const blue = app.clueGroups().find(item => item.cycle === 'c2' && item.label === 'BLUE CLUE 3B');
  app.buildClueDeck(blue.id);
  const deck = app.state.clues.decks[blue.id];
  deck.codes = ['BC1192'];

  app.drawClueDeckCard(blue.id);
  assert.equal(app.state.clues.acquired[0].code, 'BC1192');
  assert.equal(deck.codes.join(','), 'BC1193', '公民大会代表应把格鲁西亚代表加入同一身份牌堆');
  assert.equal(deck.triggered.join(','), 'BC1192');
  assert.match(app.cluePanelNotice.text, /把 BC1193 洗入本牌堆/);
  assert.doesNotMatch(panel(app), /获得时 · 获得本卡时，把格鲁西亚代表 BC1193 加入身份卡组/, '不再显示卡面长效果文本');

  for (const code of blue.codes) {
    if (!app.state.clues.acquired.some(entry => entry.code === code)) {
      app.state.clues.acquired.push({ code, groupId: blue.id, via: 'deck', at: '3B', day: 12, hidden: '' });
    }
  }
  deck.codes = ['BC1193'];
  assert.match(panel(app), new RegExp(`data-clue-group="${blue.id}"`), '蓝牌拿完后红牌仍留在牌堆时必须继续显示');
});

test('C3 3A 先按段落 0086 随机抽 1 张，剩下 3 张才是天车地图牌堆', () => {
  const app = dashboard({ cycle: 'c3', story: 5 });
  const group = app.clueGroups().find(item => item.cycle === 'c3' && item.label === 'STORY 3A');
  app.buildClueDeck(group.id);
  const deck = app.state.clues.decks[group.id];
  assert.equal(app.state.clues.acquired.length, 1, '先随机抽走 1 张地图');
  assert.equal(app.state.clues.acquired[0].via, 'random');
  assert.equal(deck.codes.length, 3, '剩下的 3 张组成牌堆');
  assert.ok(!deck.codes.includes(app.state.clues.acquired[0].code));
});

test('C4 2A 六张不看移除 1 张，剩 5 张组成辉煌之城牌堆', () => {
  const app = dashboard({ cycle: 'c4', story: 3 });
  const group = app.clueGroups().find(item => item.cycle === 'c4' && item.label === 'STORY 2A' && item.action === 'deck');
  assert.equal(group.codes.length, 6);
  assert.ok(group.codes.includes('DC2091'), 'DC2091 的卡背是 STORY 2A，属于六张搜索牌');
  assert.ok(!group.codes.includes('DC2105'), 'DC2105 是密文，不属于搜索牌堆');
  app.buildClueDeck(group.id);
  const deck = app.state.clues.decks[group.id];
  assert.equal(deck.removed.length, 1);
  assert.equal(deck.codes.length, 5);
  assert.equal(app.state.clues.acquired.length, 0);
});

test('C4 辉煌之城只在 2/4/7 ➤ 弃牌，不提供可反复点击的弃牌按钮', () => {
  const app = dashboard({ cycle: 'c4', story: 3, progress: 2 });
  const group = app.clueGroups().find(item => item.cycle === 'c4' && item.label === 'STORY 2A' && item.action === 'deck');
  app.buildClueDeck(group.id);
  const deck = app.state.clues.decks[group.id];
  assert.doesNotMatch(panel(app), new RegExp(`data-clue-deck-discard="${group.id}"`));
  assert.equal(app.clueProgressActionState(group, deck).next.at, 2);

  app.resolveClueProgressAction(group.id, 'discard');
  assert.equal(deck.progressUsed.join(','), '2:discard');
  assert.equal(deck.discarded.length, 1);
  assert.equal(deck.codes.length, 4);
});

test('C3 2A 组好牌堆立刻抽 3 张事件', () => {
  const app = dashboard({ cycle: 'c3', story: 3 });
  const group = app.clueGroups().find(item => item.cycle === 'c3' && item.label === 'STORY 2A');
  app.buildClueDeck(group.id);
  const deck = app.state.clues.decks[group.id];
  assert.equal(app.state.clues.acquired.length, 3, '揭示时立刻抽 3 张');
  assert.equal(deck.codes.length, 3);
});

test('C4 2B 云端追逐：展示 2 张选 1 张，另一张洗回', () => {
  const app = dashboard({ cycle: 'c4', story: 4 });
  const group = app.clueGroups().find(item => item.cycle === 'c4' && item.action === 'deck' && item.label === 'STORY 2B');
  assert.equal(group.codes.length, 10, '云端追逐只收十张 CLOUD CHASE 牌');
  assert.ok(!group.codes.includes('DC2091'), 'DC2091 不能混入云端追逐');
  app.buildClueDeck(group.id);
  const deck = app.state.clues.decks[group.id];
  assert.ok(deck.mapDeckId, '云船同步需要稳定的牌堆 ID');
  app.drawClueDeckCard(group.id);
  assert.equal(deck.pending.length, 2, '每回合展示 2 张');
  assert.equal(deck.codes.length, 8);
  // 主控台只读：展示中的牌在这里列出，但要到地图页选牌、移动云船。
  assert.match(panel(app), /本轮展示：/);
  assert.match(panel(app), /到地图页操作云端追逐/);

  const [pick, other] = deck.pending;
  app.pickClueDeckCard(group.id, pick);
  // 云端追逐：选中的卡留在地图板块上（板块揭开时才结算），不算已获得。
  assert.equal(app.state.clues.acquired.length, 0);
  assert.equal(deck.archived.join(','), pick);
  assert.match(app.cluePanelNotice.text, new RegExp(`选中 ${pick}`), '通知只报选中的卡');
  assert.match(app.cluePanelNotice.text, /地图页将按.+移动云船并留下此牌/, '通知说明地图自动落位');
  assert.equal(deck.pending.length, 0);
  assert.equal(deck.codes.length, 9, '另一张洗回卡组');
  assert.ok(deck.codes.includes(other));
});

test('C4 DC2105 是 2A 密文，不混入辉煌之城或云端追逐牌堆', () => {
  const app = dashboard({ cycle: 'c4', story: 3 });
  const cipher = app.clueGroups().find(group => group.codes.includes('DC2105'));
  assert.equal(cipher.action, 'direct');
  assert.equal(cipher.kind, 'cipher');
  assert.equal(cipher.label, 'STORY 2A');
  assert.doesNotMatch(cipher.rule?.settle || '', /放在.*地图/);

  const hangingGardens = app.clueGroups().find(group => group.codes.includes('DC2106'));
  assert.equal(hangingGardens.action, 'direct');
  assert.equal(hangingGardens.kind, 'cipher');
  assert.match(hangingGardens.trigger, /0094/);
  assert.doesNotMatch(hangingGardens.usage, /每回合展示/);
});

test('C4 旧存档中的 DC2091 会从云端追逐牌堆迁移掉', () => {
  const app = dashboard({ cycle: 'c4', story: 4 });
  const cleaned = app.normalizeClues({
    decks: {
      'c4-20': {
        codes: ['DC2091', 'DC2092', 'DC2093'],
        pending: ['DC2091', 'DC2094'],
        archived: ['DC2091'],
        mapDeckId: 'legacy-cloud',
      },
    },
  }, 'c4');
  const deck = cleaned.decks['c4-20'];
  assert.deepEqual(Array.from(deck.codes), ['DC2092', 'DC2093']);
  assert.deepEqual(Array.from(deck.pending), ['DC2094']);
  assert.deepEqual(Array.from(deck.archived), []);
  assert.equal(deck.mapDeckId, 'legacy-cloud');
});

test('C2 2A 输掉战斗时把已揭示的卡洗回牌堆', () => {
  const app = dashboard({ cycle: 'c2', story: 3 });
  const group = app.clueGroups().find(item => item.cycle === 'c2' && item.label === 'STORY 2A');
  app.buildClueDeck(group.id);
  app.drawClueDeckCard(group.id);
  assert.equal(app.state.clues.acquired.length, 1);
  assert.match(panel(app), /已揭示洗回/);

  app.returnClueDeckRevealed(group.id);
  assert.equal(app.state.clues.acquired.length, 0, '洗回后不再算已获得');
  assert.equal(app.state.clues.decks[group.id].codes.length, 6);
  assert.equal(app.state.clues.decks[group.id].drawn.length, 0);
});

test('C2 3A 卡组用尽时把所有卡洗回', () => {
  const app = dashboard({ cycle: 'c2', story: 5 });
  const group = app.clueGroups().find(item => item.cycle === 'c2' && item.label === 'STORY 3A');
  app.buildClueDeck(group.id);
  for (let i = 0; i < 7; i += 1) app.drawClueDeckCard(group.id);
  assert.equal(app.state.clues.decks[group.id].codes.length, 0);
  app.drawClueDeckCard(group.id);
  assert.match(app.cluePanelNotice.text, /洗回/);
  assert.equal(app.state.clues.decks[group.id].codes.length, 7);
  assert.equal(app.state.clues.decks[group.id].drawn.length, 0);
});

test('面板把线索卡排在故事卡与内蕴奥德赛之后，并渲染编号输入框', () => {
  const markup = panel(dashboard({ story: 3, progress: 2 }));
  const storyIndex = markup.indexOf('data-track-key="story"');
  const odysseyIndex = markup.indexOf('data-track-key="inwardOdyssey"');
  const clueIndex = markup.indexOf('data-clue-panel');
  assert.ok(storyIndex >= 0 && odysseyIndex > storyIndex);
  assert.ok(clueIndex > odysseyIndex, '线索面板必须在内蕴奥德赛之后');
  assert.match(markup, /data-clue-code/);
  assert.match(markup, /data-clue-submit/);
  assert.match(markup, /随机获得 1 张/);
  assert.doesNotMatch(markup, /已获得 \d+ \/ \d+/, '已获得计数不再显示');
});

test('面板常驻只有编号输入与已获得，未到的阶段折进 details', () => {
  // 故事还没开始：多数组都没门到，整段收成一个折叠标题；没有提示时不占那一行。
  const markup = panel(dashboard({ story: 0 }));
  assert.match(markup, /data-clue-code/);
  assert.doesNotMatch(markup, /已获得 \d+ \/ \d+/, '已获得计数不再显示');
  assert.doesNotMatch(markup, /clue-notice/, '没有提示时不占那一行');
  assert.match(markup, /<details class="clue-fold"><summary>后续阶段 · \d+<\/summary>/);
});

test('C3 1B 的触发补上故事书段落 0016（过去的地图）', () => {
  const app = dashboard({ cycle: 'c3', story: 2 });
  const group = app.clueGroups().find(item => item.cycle === 'c3' && item.label === 'STORY 1B');
  assert.ok(group, 'c3 应有 STORY 1B 组');
  assert.equal(group.action, 'direct');
  assert.match(group.trigger, /段落 0016/);

  // 「直接获得」的组不再占面板，段落 0016 改由搜索反查到那张卡。
  const card = app.clueCardByCode('CC1557');
  assert.equal((card.paragraphs || []).join(','), '0016');
  const hits = app.clueSearch('0016').filter(hit => hit.type === 'card');
  assert.equal(hits.map(hit => hit.card.code).join(','), 'CC1557');
  assert.doesNotMatch(panel(app), /data-clue-take="CC1557"/);
});

test('本阶段可执行只看当前故事卡，翻过去的组收进「已过阶段」', () => {
  // c1 的步骤表：0=1A 1=1B 2=2A 3=2B 4=3A，所以 position 3 才是 2A。
  const at2A = panel(dashboard({ cycle: 'c1', story: 3, progress: 2 }));
  assert.match(at2A, /data-clue-group="c1-0"/, '2A 随机抽应在可执行里');
  assert.doesNotMatch(at2A, /data-clue-group="c1-1"/, '2B 牌堆还没到');
  assert.doesNotMatch(at2A, /data-clue-group="c1-2"/, '3A 牌堆还没到');
  assert.match(at2A, /后续阶段 · \d+/);

  // 推进到 3A：2A / 2B 已经翻过去，收进「已过阶段」；可执行区里只剩 3A。
  const at3A = panel(dashboard({ cycle: 'c1', story: 5 }));
  const readyBlock = at3A.match(/本阶段可执行[\s\S]*?<\/section>/)?.[0] || '';
  assert.match(readyBlock, /data-clue-group="c1-2"/);
  assert.doesNotMatch(readyBlock, /data-clue-group="c1-0"/);
  assert.doesNotMatch(readyBlock, /data-clue-group="c1-1"/);
  assert.match(at3A, /已过阶段 · \d+/);
  const passedBlock = at3A.match(/已过阶段[\s\S]*?<\/details>/)?.[0] || '';
  assert.doesNotMatch(passedBlock, /data-clue-random="c1-0"/, '过了 2A 后不能补点随机抽');
  assert.doesNotMatch(passedBlock, /data-clue-deck-build="c1-1"/, '过了 2B 后不能补建追击牌堆');
});

test('逐卡效果表覆盖所有卡片的结算文本，并为特殊触发提供结构化规则', () => {
  const app = dashboard();
  const cards = app.clueCards();
  assert.equal(cards.length, 115);
  assert.ok(cards.every(card => card.resolution && card.resolution.trim()), '每张卡都应有可显示的结算文本');
  assert.equal(app.clueCardByCode('AC0068').effect.returnToDeck, true);
  assert.equal(app.clueCardByCode('AC0069').effect.discardAnother, 1);
  assert.equal(app.clueCardByCode('BC1192').effect.addToDeck, 'BC1193');
  assert.match(app.clueCardByCode('DC2095').effect.text, /执行本卡效果/);
  assert.match(app.clueCardByCode('EC3203').effect.text, /0606/);
});

test('线索卡资源图标写成具体资源名，并覆盖最初误识别的船员符号', () => {
  const app = dashboard();
  const expected = {
    AC0060: '船体',
    AC0063: '阿尔戈号知识',
    AC0064: '阿尔戈号命运',
    AC0065: '阿尔戈号知识',
    AC0070: '阿尔戈号知识',
    AC0071: '阿尔戈号知识',
    BC1173: '爪形图标板块',
    BC1175: '锁链图标板块',
    BC1185: '船体',
    BC1186: '船员',
    BC1187: '阿尔戈号命运',
    BC1189: '船体，或失去 1 名船员',
    BC1193: '船员损失',
    BC1202: '船体损失',
    BC1203: '阿尔戈号命运',
    BC1204: '船员或船体损失',
    CC1558: '船体',
    CC1559: '阿尔戈号知识',
    CC1560: '船员',
    CC1561: '阿尔戈号命运',
    DC2092: '阿尔戈号命运',
    DC2093: '进展',
    DC2094: '船体',
    DC2095: '船员',
    DC2096: '船员',
    DC2097: '船体',
    DC2098: '巴比伦债务',
    DC2099: '泰坦',
    DC2100: '巴比伦债务',
    DC2101: '阿尔戈号知识',
  };
  for (const [code, resource] of Object.entries(expected)) {
    assert.match(app.clueCardByCode(code).effect.text, new RegExp(resource), `${code} 必须标出卡面图标`);
  }
  assert.doesNotMatch(app.clueCardByCode('BC1186').effect.text, /\bX\b|卡面资源|卡面所示资源/);
  assert.equal(app.clueCardByCode('BC1186').effect.text.startsWith('失去 1 名船员；'), true);
});

test('卡牌预览不再打印卡面长效果，只留编号/名称/来源', () => {
  const app = dashboard();
  app.renderCluePreviewMeta(app.clueCardByCode('AC0068'));
  const meta = app.elements.cluePreviewMeta.innerHTML;
  assert.match(meta, /AC0068/);
  assert.doesNotMatch(meta, /被弃置时/, '不再显示触发表述');
  assert.doesNotMatch(meta, /再弃 1 张/);
  assert.doesNotMatch(meta, /洗回神庙牌堆/);
});

test('牌堆抽卡不再打印长卡面效果，也不再有最近揭出块', () => {
  const app = dashboard({ cycle: 'c2', story: 6 });
  const blue = app.clueGroups().find(item => item.cycle === 'c2' && item.label === 'BLUE CLUE 3B');
  app.buildClueDeck(blue.id);
  const deck = app.state.clues.decks[blue.id];
  deck.codes = ['BC1203'];
  app.drawClueDeckCard(blue.id);

  const markup = panel(app);
  const notice = markup.match(/<p class="clue-notice"[^>]*>([\s\S]*?)<\/p>/)?.[1] || '';
  assert.doesNotMatch(notice, /拥有本卡时/, '长效果不再塞进顶部通知');
  assert.doesNotMatch(markup, /data-clue-last-draw/, '不再渲染最近揭出块');
  assert.doesNotMatch(markup, /拥有本卡时，所有减少卡面资源获得的豁免检定结果 \+1/, '长效果文本不再出现在面板');
  assert.match(html, /\.clue-notice\s*\{[\s\S]*?padding: 7px 9px;[\s\S]*?border-radius: 8px;/);
});

test('五轮全部线索组的阶段、动作与卡片归属都可追溯且无重复归属', () => {
  for (const cycle of ['c1', 'c2', 'c3', 'c4', 'c5']) {
    const app = dashboard({ cycle });
    const cards = app.clueCards().filter(card => card.cycle === cycle);
    const groups = app.clueCycleGroups();
    const assigned = new Map();
    for (const group of groups) {
      if (group.gateStep) {
        const steps = app.clueTrackSteps(group.gateTrack === 'doom' ? 'doom' : 'story');
        assert.ok(steps.some(step => step.label === group.gateStep), `${group.id} 的门槛 ${group.gateStep} 必须存在`);
      }
      if (group.action === 'random' || group.action === 'deck') {
        assert.ok(group.rule?.draw, `${group.id} 的 ${group.action} 动作必须有 draw 规则`);
      }
      if (group.action === 'deck') {
        assert.equal(group.rule?.availability !== undefined, ['c1-1', 'c4-19', 'c5-33'].includes(group.id),
          `${group.id} 只应在卡面确有地图条件时声明 availability`);
      }
      if (group.action === 'tile') {
        assert.ok(group.tilePicks?.length, `${group.id} 按板块择一时必须有 tilePicks`);
      }
      for (const code of group.codes) {
        assert.equal(assigned.has(code), false, `${code} 不能同时属于两个触发组`);
        assigned.set(code, group.id);
      }
    }
    assert.equal(assigned.size, cards.length, `${cycle} 的每张卡都应恰好属于一个触发组`);
    cards.forEach(card => assert.equal(assigned.get(card.code), card.groupId));
  }
});

test('「直接获得」的组不进面板，编号／搜索仍能拿到', () => {
  const app = dashboard({ cycle: 'c2', story: 3 });
  const markup = panel(app);
  const direct = app.clueGroups().filter(group => group.cycle === 'c2' && group.kind === 'story_gain');
  assert.ok(direct.length, 'c2 应有直接获得的组');
  direct.forEach((group) => {
    assert.doesNotMatch(markup, new RegExp(`data-clue-group="${group.id}"`), `${group.label} 不该占面板`);
  });
  // 但仍然能靠编号拿到
  const card = direct[0].codes[0];
  app.submitClueCode(card);
  assert.equal(app.state.clues.acquired.map(entry => entry.code).join(','), card, app.cluePanelNotice.text);
});

test('牌堆严格随故事阶段结束：3A 不抽 2B，3B 不抽 3A', () => {
  const app = dashboard({ cycle: 'c1', story: 4 }); // 2B
  app.buildClueDeck('c1-1', { story2AProgress: 0, params: { story2AProgress: 0 } });
  app.state.mapSnapshot = { cycleId: 'c1', currentTileId: '031', currentTileTags: ['river'] };
  const twoB = app.state.clues.decks['c1-1'];
  const twoBCount = twoB.codes.length;

  app.state.cardTracks.story = { position: 5, progress: 0 }; // 3A
  const markup = panel(app);
  const readyBlock = markup.match(/本阶段可执行[\s\S]*?<\/section>/)?.[0] || '';
  assert.doesNotMatch(readyBlock, /data-clue-group="c1-1"/, '已过阶段的 2B 不再冒充本阶段动作');
  assert.doesNotMatch(markup, /持续牌堆/, '已结束的牌堆不能再单独保留操作区');
  assert.doesNotMatch(markup, /data-clue-deck-draw="c1-1"/, '推进到 3A 后不能抽 2B');
  app.drawClueDeckCard('c1-1');
  assert.equal(twoB.codes.length, twoBCount, '底层函数也必须拒绝过阶段牌堆');
  assert.match(app.cluePanelNotice.text, /已随故事阶段结束/);

  app.state.cardTracks.story = { position: 5, progress: 0 };
  app.buildClueDeck('c1-2');
  const threeA = app.state.clues.decks['c1-2'];
  const threeACount = threeA.codes.length;
  app.state.cardTracks.story = { position: 6, progress: 0 }; // 3B
  const atThreeB = panel(app);
  assert.doesNotMatch(atThreeB, /data-clue-deck-draw="c1-2"/, '推进到 3B 后不能抽 3A');
  app.drawClueDeckCard('c1-2');
  assert.equal(threeA.codes.length, threeACount, '3A 牌堆在 3B 同样必须失效');

  app.state.mapSnapshot = { cycleId: 'c1', currentTileId: '032', currentTileTags: [] };
  assert.doesNotMatch(panel(app), /data-clue-deck-draw="c1-1"/);
});

test('五轮所有组成牌堆在越过各自故事阶段后都会失效', () => {
  for (const cycle of ['c1', 'c2', 'c3', 'c4', 'c5']) {
    const probe = dashboard({ cycle });
    for (const group of probe.clueCycleGroups().filter(item => item.action === 'deck')) {
      const track = group.gateTrack === 'doom' ? 'doom' : 'story';
      const steps = probe.clueTrackSteps(track);
      const targetIndex = steps.findIndex(step => step.label === group.gateStep);
      assert.ok(targetIndex >= 0 && targetIndex + 1 < steps.length, `${group.id} 应有后续阶段`);
      const app = dashboard({ cycle });
      app.state.cardTracks.story = { position: track === 'story' ? targetIndex + 1 : 0, progress: 0 };
      app.state.cardTracks.doom = { position: track === 'doom' ? targetIndex + 1 : 0, progress: 0, doom: 0 };
      app.buildClueDeck(group.id);
      const deck = app.state.clues.decks[group.id];
      assert.ok(deck, `${group.id} 应在当前阶段成功组堆`);
      const before = deck.codes.length;

      if (track === 'story') app.state.cardTracks.story = { position: targetIndex + 2, progress: 0 };
      else app.state.cardTracks.doom = { position: targetIndex + 2, progress: 0, doom: 0 };
      const markup = panel(app);
      const readyBlock = markup.match(/本阶段可执行[\s\S]*?<\/section>/)?.[0] || '';
      assert.doesNotMatch(readyBlock, new RegExp(`data-clue-group="${group.id}"`), `${group.id} 已过阶段仍出现在可执行区`);
      app.drawClueDeckCard(group.id);
      assert.equal(deck.codes.length, before, `${group.id} 越过阶段后底层仍能抽牌`);
    }
  }
});

test('随机组和按板块组越过阶段后，底层也不会继续发牌', () => {
  for (const cycle of ['c1', 'c2', 'c3', 'c4', 'c5']) {
    const probe = dashboard({ cycle });
    for (const group of probe.clueCycleGroups().filter(item => ['random', 'tile'].includes(item.action))) {
      const track = group.gateTrack === 'doom' ? 'doom' : 'story';
      const steps = probe.clueTrackSteps(track);
      const targetIndex = steps.findIndex(step => step.label === group.gateStep);
      assert.ok(targetIndex >= 0 && targetIndex + 1 < steps.length, `${group.id} 应有后续阶段`);
      const app = dashboard({ cycle });
      app.state.cardTracks.story = { position: track === 'story' ? targetIndex + 2 : 0, progress: 99 };
      app.state.cardTracks.doom = { position: track === 'doom' ? targetIndex + 2 : 99, progress: 99, doom: 0 };
      const before = app.state.clues.acquired.length;
      if (group.action === 'random') app.drawRandomClue(group.id);
      else app.takeClueByTile(group.id, group.codes[0]);
      assert.equal(app.state.clues.acquired.length, before, `${group.id} 越阶段后仍发放了线索卡`);
    }
  }
});

test('搜索能按编号、中英文卡名和模糊片段命中', () => {
  const app = dashboard({ cycle: 'c1', story: 3 });
  assert.equal(app.clueSearch('AC0053')[0].card.code, 'AC0053');
  assert.equal(app.clueSearch('0053')[0].card.code, 'AC0053');
  assert.equal(app.clueSearch('estuary')[0].card.cycle, 'c1');
  assert.ok(app.clueSearch('河道').some(hit => hit.card.code === 'AC0057'));
  // 模糊：少字、顺序对就能中
  assert.ok(app.clueSearch('河口线索a').some(hit => hit.card.code === 'AC0053'));
  assert.ok(app.clueSearch('米诺陶诺斯').some(hit => /^AC00(6[7-9]|7[01])$/.test(hit.card.code)));
  assert.equal(app.clueSearch('没有这张卡').length, 0);
});


test('C5 2B 按当前地图板块只取对应那张，不组牌堆', () => {
  const app = dashboard({ cycle: 'c5', story: 4 }); // c5 2B = position 4
  const group = app.clueGroups().find(item => item.cycle === 'c5' && item.action === 'tile');
  assert.ok(group, 'c5 应有按板块择一的组');
  assert.equal(group.codes.length, 7);
  assert.equal(app.clueGateState(group).ready, true);

  // 地图快照给出板块 021 → 不可靠情报 III = EC2670
  app.state.mapSnapshot = { cycleId: 'c5', currentTileId: '021' };
  const markup = panel(app);
  assert.match(markup, /当前板块 <strong>021<\/strong>/);
  assert.match(markup, /不可靠情报 III（EC2670）/);
  assert.match(markup, /data-clue-tile="EC2670"/);
  assert.doesNotMatch(markup, /data-clue-deck-build/, 'C5 2B 不应再出现组牌堆按钮');

  app.takeClueByTile(group.id, 'EC2670');
  assert.equal(app.state.clues.acquired.map(entry => entry.code).join(','), 'EC2670');
  assert.equal(app.state.clues.acquired[0].via, 'tile');
  assert.equal(Object.keys(app.state.clues.decks).length, 0, '按板块择一不应产生牌堆状态');
  assert.doesNotMatch(panel(app), /data-clue-tile="EC2671"/, '2B 首张取得后不能继续拿其他板块的卡');

  // 板块不在 7 张之内、或快照属于别的循环时，退回手动选择
  const off = dashboard({ cycle: 'c5', story: 4 });
  off.state.mapSnapshot = { cycleId: 'c5', currentTileId: '045' };
  assert.match(panel(off), /不在 STORY 2B 的这 7 个板块里/);

  const stale = dashboard({ cycle: 'c5', story: 4 });
  stale.state.mapSnapshot = { cycleId: 'c1', currentTileId: '021' };
  assert.match(panel(stale), /地图上还没有当前板块/);

  // 旧存档里若残留这组的牌堆状态，读档时必须丢掉（它已不是牌堆组）
  const cleaned = dashboard({ cycle: 'c5', story: 4 }).normalizeClues(
    { decks: { [group.id]: { codes: ['EC2670'], drawn: [] } } }, 'c5');
  assert.equal(Object.keys(cleaned.decks).length, 0, '按板块择一的组不应保留牌堆状态');
});

test('展示区只画卡面，卡背／删除／编号都收进预览弹窗', () => {
  const app = dashboard({ cycle: 'c1', story: 1 });
  app.acquireClueCard('AC0053', { via: 'direct' });
  const markup = app.renderClueOwnedHtml();
  assert.match(markup, /<div class="clue-grid"><figure class="clue-card">/);
  assert.match(markup, /data-clue-preview="AC0053"/);
  assert.match(markup, /src="\.\/assets\/clues\/c1\/c1-AC0053\.png"/);
  assert.doesNotMatch(markup, /clue-card-flip/, '缩略图不再叠「背」按钮');
  assert.doesNotMatch(markup, /clue-card-remove/, '缩略图不再叠删除按钮');
  assert.doesNotMatch(markup, /figcaption/, '卡面下方不再写编号信息');
  assert.doesNotMatch(markup, /AC0053<\/strong>/, '编号不出现在展示区文本里');
});

test('折叠把卡挪进折叠区，acquired 计数与搜索不变', () => {
  const app = dashboard({ cycle: 'c1', story: 1 });
  app.acquireClueCard('AC0053', { via: 'direct' });
  app.acquireClueCard('AC0054', { via: 'direct' });
  app.setClueNotice = () => {};
  app.setClueHidden('AC0053', 'fold');
  app.setClueHidden('AC0054', 'fold');

  const markup = app.renderClueOwnedHtml();
  assert.match(markup, /<details class="clue-fold" data-clue-fold="fold"><summary>折叠区 · 2<\/summary>/);
  assert.match(markup, /data-clue-hidden="fold"/);
  assert.doesNotMatch(markup, /归档区/);
  // 常驻网格空了：明确提示去折叠里找，而不是「还没有线索卡」
  assert.match(markup, /都已折叠，展开下面查看。/);
  assert.doesNotMatch(markup, /还没有线索卡/);

  assert.equal(app.state.clues.acquired.length, 2, '折叠不删卡');
  assert.equal(app.clueOwnedCodes().has('AC0053'), true);

  // 取消折叠后回到常驻网格
  app.setClueHidden('AC0053', '');
  app.setClueHidden('AC0054', '');
  const back = app.renderClueOwnedHtml();
  assert.match(back, /<div class="clue-grid"><figure class="clue-card">/);
  assert.doesNotMatch(back, /data-clue-fold="fold"/, '取消折叠后折叠区整段不渲染');
});

test('预览只保留一个删除按钮，不再提供归档入口或归档区', () => {
  assert.match(html, /id="cluePreviewRemove"[^>]*>删除<\/button>/);
  assert.doesNotMatch(html, /id="cluePreviewArchive"/);
  assert.doesNotMatch(html, /归档区/);
});

test('删除按钮会把线索卡真正从已获得中移除', () => {
  const app = dashboard({ cycle: 'c1', story: 1 });
  app.acquireClueCard('AC0053', { via: 'random', groupId: 'c1-0' });
  app.state.clues.randoms['c1-0'] = { code: 'AC0053', at: '' };

  app.removeClueCard('AC0053');
  assert.equal(app.state.clues.acquired.length, 0);
  assert.equal(app.state.clues.randoms['c1-0'], undefined, '删除后应允许重新抽取');
  assert.equal(app.clueOwnedCodes().has('AC0053'), false);
  assert.match(app.cluePanelNotice.text, /已删除 AC0053/);
});

test('读档时保留折叠标记，旧归档标记与非法值一律当常驻', () => {
  const app = dashboard();
  const result = app.normalizeClues({
    acquired: [
      { code: 'AC0053', hidden: 'fold' },
      { code: 'AC0054', hidden: 'archive' },
      { code: 'AC0055', hidden: 'nope' },
      { code: 'AC0056' },
    ],
  }, 'c1');
  assert.equal(result.acquired.map(entry => entry.hidden).join(','), 'fold,,,');
});

test('C5 4A 未知提洛岛：抽到的卡留在该板块并标记已搜索', () => {
  const app = dashboard({ cycle: 'c5', story: 7 });
  const group = app.clueGroups().find(item => item.cycle === 'c5' && item.label === 'STORY 4A');
  app.buildClueDeck(group.id);
  const deck = app.state.clues.decks[group.id];
  assert.equal(deck.codes.length, 7);
  app.state.mapSnapshot = { cycleId: 'c5', currentTileId: '021', currentTileTags: ['city'] };
  app.drawClueDeckCard(group.id);
  assert.equal(app.state.clues.acquired.length, 0, '4A 的卡留在板块上，不算已获得');
  assert.equal(deck.archived.length, 1);
  assert.equal(deck.codes.length, 6);
  assert.match(app.cluePanelNotice.text, /从 STORY 4A 抽到 /);
  assert.doesNotMatch(app.cluePanelNotice.text, /地图板块/, '不再显示去向说明');

  const ruin = dashboard({ cycle: 'c5', story: 7 });
  ruin.buildClueDeck(group.id);
  ruin.state.mapSnapshot = {
    cycleId: 'c5',
    currentTileId: '001',
    currentTileTags: [],
    markers: ['001:c5_ruin(up)'],
  };
  assert.equal(ruin.clueDeckAvailability(group, ruin.state.clues.decks[group.id], 'draw').ready, true,
    '带 C5 Ruin 指示物的普通板块也应允许抽未知提洛岛');
});

test('C2 3A 阿尔戈温泉关：抽到解决后放一边，用尽全部洗回', () => {
  const app = dashboard({ cycle: 'c2', story: 5 });
  const group = app.clueGroups().find(item => item.cycle === 'c2' && item.label === 'STORY 3A');
  app.buildClueDeck(group.id);
  const deck = app.state.clues.decks[group.id];
  assert.equal(deck.codes.length, 7);
  for (let i = 0; i < 7; i += 1) app.drawClueDeckCard(group.id);
  assert.equal(deck.codes.length, 0);
  assert.equal(app.state.clues.acquired.length, 0, '解决过的卡不算已获得');
  assert.equal(deck.archived.length, 7);
  // 再点抽牌 = 用尽洗回
  app.drawClueDeckCard(group.id);
  assert.equal(app.state.clues.decks[group.id].codes.length, 7);
  assert.equal(app.state.clues.decks[group.id].archived.length, 0);
  assert.match(app.cluePanelNotice.text, /洗回/);
});

test('弃牌：C1 3A 揭示弃顶（不算抽取）、C4 2A 不看弃 1 张', () => {
  const c1 = dashboard({ story: 5 });
  const g1 = c1.clueGroups().find(item => item.cycle === 'c1' && item.label === 'STORY 3A');
  c1.buildClueDeck(g1.id);
  const deck1 = c1.state.clues.decks[g1.id];
  deck1.codes = ['AC0068', 'AC0069', 'AC0070', 'AC0071', 'AC0067'];
  c1.discardClueDeckCard(g1.id);
  assert.equal(deck1.codes.length, 4);
  assert.equal(deck1.discarded.join(','), 'AC0070');
  assert.equal([...deck1.codes].sort().join(','), ['AC0067', 'AC0068', 'AC0069', 'AC0071'].sort().join(','));
  assert.equal(deck1.lastDiscard.returned.sort().join(','), 'AC0068,AC0069');
  assert.equal(c1.state.clues.acquired.length, 0, '弃掉不算获得');
  assert.match(c1.cluePanelNotice.text, /不算抽取/);
  assert.match(c1.cluePanelNotice.text, /已洗回牌堆/);

  const c4 = dashboard({ cycle: 'c4', story: 3 });
  const g4 = c4.clueGroups().find(item => item.cycle === 'c4' && item.label === 'STORY 2A' && item.action === 'deck');
  c4.buildClueDeck(g4.id);
  const deck4 = c4.state.clues.decks[g4.id];
  c4.discardClueDeckCard(g4.id);
  assert.equal(deck4.codes.length, 4);
  assert.equal(deck4.discarded.length, 1);
  assert.match(c4.cluePanelNotice.text, /不看并弃掉/);
});

test('C5 3A 也是按板块择一（A–F），021 与 062 共用一张', () => {
  const app = dashboard({ cycle: 'c5', story: 5, progress: 0 });
  const group = app.clueGroups().find(item => item.cycle === 'c5' && item.label === 'STORY 3A');
  assert.equal(group.action, 'tile');
  assert.equal(group.codes.length, 6);
  const shared = group.tilePicks.find(pick => pick.roman === 'C');
  assert.equal(app.cluePickTiles(shared).join('/'), '021/062');
  assert.equal(shared.code, 'EC3200');
  assert.equal(app.clueTilePick(group).hit, null, '没有当前板块时不给默认命中');

  app.takeClueByTile(group.id, 'EC3198');
  assert.doesNotMatch(panel(app), /data-clue-tile="EC3199"/, '首张取得后关闭板块择一');
  assert.match(panel(app), /3\+ W/);
  app.state.cardTracks.story.progress = 3;
  assert.match(panel(app), new RegExp(`data-clue-tile-random="${group.id}"`));
  app.drawClueTileProgressRandom(group.id);
  assert.equal(app.state.clues.acquired.length, 2);
  const extra = app.state.clues.randoms[group.id].code;
  assert.ok(group.codes.includes(extra), '追加结果必须来自本组 3A 卡');
  assert.notEqual(extra, 'EC3198', '追加结果不能重复首张');
  assert.doesNotMatch(panel(app), new RegExp(`data-clue-group="${group.id}"`), '首张和 3+ W 随机追加都完成后整组消失');
});

test('规则折叠里分区写清「适用范围」和「抽到后」', () => {
  const app = dashboard({ story: 5 });
  const markup = panel(app);
  const c1_2b = app.clueGroups().find(item => item.cycle === 'c1' && item.label === 'STORY 2B');
  assert.match(markup, new RegExp(`data-clue-group="${c1_2b.id}"`));
  assert.match(markup, /适用范围/);
  assert.match(markup, /抽到后/);
  assert.match(markup, /河流符号/);
  assert.match(markup, /移出游戏/);
  assert.match(markup, /归档/);
});

test('只有牌堆组带抽取规则，密文／直接获得组不会被误挂牌堆字段', () => {
  const app = dashboard({ cycle: 'c4', story: 3 });
  for (const group of app.clueGroups()) {
    const draw = group.rule?.draw;
    if (group.action === 'deck' || group.action === 'random') {
      assert.ok(draw, `${group.label} 应带 draw`);
      continue;
    }
    assert.equal(draw, undefined, `${group.label} 不该有 draw（action=${group.action}）`);
  }
  const cipher = app.clueGroups().find(group => group.codes.includes('DC2106'));
  assert.equal(cipher.action, 'direct');
  assert.doesNotMatch(cipher.rule?.settle || '', /云端追逐/);
});

test('C4 2B 云端追逐在主控台只读，操作入口指向地图页', () => {
  const app = dashboard({ cycle: 'c4', story: 4 });
  const group = app.clueGroups().find(item => item.cycle === 'c4' && item.action === 'deck' && item.label === 'STORY 2B');
  app.buildClueDeck(group.id);
  app.drawClueDeckCard(group.id);
  const markup = panel(app);
  assert.match(markup, /data-clue-chase-map-control/, '主控台只留只读的牌堆状态');
  assert.match(markup, /map\/index\.html\?cycle=c4/, '给出地图页入口');
  assert.doesNotMatch(markup, /data-clue-deck-pick=/, '选牌已经移到地图页');
  assert.doesNotMatch(markup, new RegExp(`data-clue-deck-build="${group.id}"`));
  assert.doesNotMatch(markup, new RegExp(`data-clue-deck-draw="${group.id}"`));
  assert.doesNotMatch(markup, new RegExp(`data-clue-deck-dissolve="${group.id}"`));
});
