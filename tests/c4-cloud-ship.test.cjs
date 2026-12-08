const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../map/app.js'), 'utf8').replace(/\r\n/g, '\n');
const cloudChaseSource = fs.readFileSync(path.join(__dirname, '../map/c4-cloud-chase.js'), 'utf8');
const mapSource = fs.readFileSync(path.join(__dirname, '../map/map-data.js'), 'utf8');

function functionSource(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `Missing ${name}`);
  return source.slice(start, source.indexOf('\nfunction ', start + 1));
}

function harness() {
  const cycleState = {
    currentTile: '029', explored: { '029': true }, previewRevealed: {},
    tokens: { AG: '029', AD: '', markers: {}, edgeMarkers: {} },
  };
  const context = vm.createContext({
    window: {},
    state: { activeCycleId: 'c4', selectedToken: 'c4_cloud_ship' },
    cycleState, alwaysVisibleStartTileIds: { c4: ['029'] },
    activeCycleState: () => cycleState,
    isPlainObject: value => value && typeof value === 'object' && !Array.isArray(value),
    cloneValue: value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value))),
    // 主控台牌堆缓存：地图页控制器会读它来决定展示哪张牌。
    cloudChaseUi: { deck: null, dashboardCycle: null, loaded: false },
    escapeHtml: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;').replaceAll('"', '&quot;'),
    clearPendingAdversarySpawn() {}, pushUndo() {}, saveState() {}, render() {},
    effectiveTile: tile => tile,
  });
  vm.runInContext(mapSource, context);
  vm.runInContext(cloudChaseSource, context);
  vm.runInContext('const mapData = window.ATO_MAP_DATA; const mapStateLoadedFromServer = true; const mapStateProfileId = "default"; const campaignUserId = "default";', context);
  vm.runInContext(source.slice(source.indexOf('const tokenAssets = ['), source.indexOf('const tokenMenuGroups = [')), context);
  // 卡面缓存：地图标记默认用中文重绘过的那张，没渲染过就退回英文原图。
  vm.runInContext('var cloudChaseFaceReady = new Map();', context);
  for (const name of ['placeToken', 'removeMarkerEverywhere', 'normalizeMarkers',
    'tilePreviewRevealLabels', 'tilePreviewRevealedByMarker', 'tileConnectsTo', 'visibleTileIdsForUnknownFilter',
    'markTileRevealed', 'cloudChaseClueCard', 'cloudChaseMarkerDescription',
    'cloudChaseImagePath', 'cloudChaseCardFront', 'cloudChaseFaceOf',
    'renderCloudChaseMarker']) {
    vm.runInContext(functionSource(name), context);
  }
  return { context, cycleState };
}

test('Emir cloud ship moves as a single C4 marker without revealing or exploring either destination', () => {
  const { context, cycleState } = harness();
  const token = vm.runInContext('tokenAssetById.c4_cloud_ship', context);
  assert.equal(token.group, 'c4');
  assert.deepEqual(Array.from(token.cycles), ['c4']);

  context.placeToken('030');
  context.placeToken('031');
  assert.equal(cycleState.tokens.markers['030'], undefined);
  assert.equal(cycleState.tokens.markers['031'].c4_cloud_ship, true);
  assert.equal(cycleState.currentTile, '029');
  assert.equal(cycleState.tokens.AG, '029');
  assert.deepEqual(cycleState.explored, { '029': true });
  assert.deepEqual(cycleState.previewRevealed, {});
  assert.equal(context.tilePreviewRevealLabels('031', cycleState).length, 0);

  context.placeToken('031');
  assert.deepEqual(cycleState.tokens.markers, {});
});

test('hiding unknown tiles preserves the cloud ship location while keeping its face hidden', () => {
  const { context, cycleState } = harness();
  const cycle = { id: 'c4', tiles: [{ id: '029' }, { id: '030' }, { id: '031' }] };
  context.placeToken('031');
  const visible = context.visibleTileIdsForUnknownFilter(cycle, cycleState);
  assert.equal(visible.has('031'), true);
  assert.equal(visible.has('030'), false);
  assert.equal(context.tilePreviewRevealLabels('031', cycleState).length, 0);
  assert.equal(cycleState.explored['031'], undefined);
});

test('saved cloud ship marker keeps its existing ID and collapses duplicate placements', () => {
  const { context } = harness();
  const normalized = context.normalizeMarkers({
    '030': { c4_cloud_ship: true, c4_city_of_squalor: true },
    '031': { c4_cloud_ship: true, c4_city_of_squalor: true },
  });
  assert.equal(normalized['030'].c4_cloud_ship, true);
  assert.equal(normalized['031'].c4_cloud_ship, undefined);
  assert.equal(normalized['031'].c4_city_of_squalor, true);
});

test('revealing a tile removes the Cloud Chase card stored on it', () => {
  const { context, cycleState } = harness();
  cycleState.cloudChase = context.window.ATO_C4_CLOUD_CHASE.normalizeState({
    placements: {
      DC2093: { tileId: '030', direction: 'right' },
    },
  });
  assert.equal(cycleState.cloudChase.placements.DC2093.tileId, '030');
  context.markTileRevealed(cycleState, '030');
  assert.equal(cycleState.cloudChase.placements.DC2093, undefined);
  assert.ok(cycleState.cloudChase.consumedCodes.includes('DC2093'));
  assert.equal(cycleState.cloudChase.resolved.at(-1).tileId, '030');
});

test('the map draws the selected card on its face-down destination tile', () => {
  const { context } = harness();
  context.window.ATO_CLUE_DATA = {
    cards: [{ code: 'DC2093', front: './assets/clues/c4/c4-DC2093.png' }],
  };
  const markup = context.renderCloudChaseMarker({
    code: 'DC2093',
    tileId: '030',
    direction: 'right',
    printedDirection: 'right',
    fallback: '',
  });
  assert.match(markup, /tile-cloud-chase/);
  assert.match(markup, /\.\.\/assets\/clues\/c4\/c4-DC2093\.png/);
  assert.match(markup, /云端追逐 DC2093/);
  assert.match(markup, /云船向右/);
});

test('the map imports the C4 chase deck from the dashboard and saves the placement', () => {
  const { context, cycleState } = harness();
  cycleState.cloudChase = context.window.ATO_C4_CLOUD_CHASE.normalizeState({});
  cycleState.tokens.markers = {};
  context.state.cycles = { c4: cycleState };
  vm.runInContext(functionSource('syncCloudChaseFromDashboard'), context);
  const changed = context.syncCloudChaseFromDashboard({
    sections: {
      dashboard: {
        profiles: {
          default: {
            cycles: {
              c4: {
                state: {
                  clues: {
                    decks: {
                      'c4-20': {
                        mapDeckId: 'cloud-deck-1',
                        archived: ['DC2093', 'DC2092'],
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  assert.equal(changed, true);
  assert.equal(cycleState.cloudChase.deckId, 'cloud-deck-1');
  assert.equal(cycleState.cloudChase.placements.DC2093.tileId, '030');
  // 030 向左的 029 已经探索过，云船沿同方向继续走到下一块未探索的 028。
  assert.equal(cycleState.cloudChase.placements.DC2092.tileId, '028');
  assert.equal(cycleState.tokens.markers['028'].c4_cloud_ship, true);
});

function straightTiles(length, direction = 'right') {
  const vertical = direction === 'up' || direction === 'down';
  const forward = vertical ? 'up' : 'right';
  const backward = vertical ? 'down' : 'left';
  const forwardExit = vertical ? 'TOP_MIDDLE' : 'RIGHT_MIDDLE';
  const backwardExit = vertical ? 'BOTTOM_MIDDLE' : 'LEFT_MIDDLE';
  return Array.from({ length }, (_, index) => {
    const id = String(index + 1).padStart(3, '0');
    const prev = index > 0 ? String(index).padStart(3, '0') : '';
    const next = index < length - 1 ? String(index + 2).padStart(3, '0') : '';
    return {
      id,
      label: id,
      nx: vertical ? 0 : index,
      ny: vertical ? index : 0,
      neighbors: { left: '', right: '', up: '', down: '', [forward]: next, [backward]: prev },
      exits: {
        ...(next ? { [forwardExit]: next } : {}),
        ...(prev ? { [backwardExit]: prev } : {}),
      },
    };
  });
}

function chaseState(tiles, shipId, explored = []) {
  return {
    currentTile: shipId,
    explored: Object.fromEntries(explored.map((id) => [id, true])),
    previewRevealed: {},
    tokens: { AG: shipId, AD: '', markers: { [shipId]: { c4_cloud_ship: true } }, edgeMarkers: {} },
    cloudChase: { version: 1, deckId: 'deck-1', placements: {}, consumedCodes: [], resolved: [] },
  };
}

test('the cloud ship keeps walking in the wind-rose direction past explored tiles', () => {
  const { context } = harness();
  const rules = context.window.ATO_C4_CLOUD_CHASE;
  const cycle = { id: 'c4', tiles: straightTiles(5) };
  const cycleState = chaseState(cycle.tiles, '001', ['001', '002', '003']);
  const result = rules.placeCard(cycle, cycleState, 'DC2093', { playIndex: 1 });
  assert.equal(result.placement.tileId, '004');
  assert.deepEqual([...result.move.path], ['002', '003', '004']);
  assert.equal(cycleState.tokens.markers['004'].c4_cloud_ship, true);
  assert.equal(cycleState.tokens.markers['001'], undefined);
});

test('a direction that cannot be walked falls back to the reverse direction', () => {
  const { context } = harness();
  const rules = context.window.ATO_C4_CLOUD_CHASE;
  const cycle = { id: 'c4', tiles: straightTiles(4) };
  const cycleState = chaseState(cycle.tiles, '003', ['001', '002']);
  // DC2092 印的是向左；003 往左只有已探索的 002、001，所以改走反方向。
  const result = rules.placeCard(cycle, cycleState, 'DC2092', { playIndex: 1 });
  assert.equal(result.placement.fallback, 'reverse');
  assert.equal(result.placement.tileId, '004');
  assert.equal(result.placement.direction, 'right');
});

test('a card with no walkable direction lands on the nearest unrevealed tile', () => {
  const { context } = harness();
  const rules = context.window.ATO_C4_CLOUD_CHASE;
  const tiles = ['001', '002', '003'].map((id, index) => ({
    id,
    label: id,
    nx: index,
    ny: 0,
    neighbors: { left: '', right: '', up: '', down: '', special: '' },
    exits: {},
  }));
  const cycle = { id: 'c4', tiles };
  const cycleState = chaseState(tiles, '002', ['001', '002']);
  const result = rules.placeCard(cycle, cycleState, 'DC2093', { playIndex: 1 });
  assert.equal(result.placement.fallback, 'nearest');
  assert.equal(result.placement.tileId, '003');
});

test('the last cloud chase card repeats its movement up to three times', () => {
  const { context } = harness();
  const rules = context.window.ATO_C4_CLOUD_CHASE;
  const cycle = { id: 'c4', tiles: straightTiles(6, 'up') };
  const cycleState = chaseState(cycle.tiles, '001', ['001']);
  const result = rules.placeCard(cycle, cycleState, 'DC2097', { playIndex: 10 });
  assert.equal(result.placement.repeats, 3);
  assert.equal(result.placement.tileId, '005');
  assert.equal(cycleState.tokens.markers['005'].c4_cloud_ship, true);
});

test('a card that crosses a tile holding another chase card repeats its movement', () => {
  const { context } = harness();
  const rules = context.window.ATO_C4_CLOUD_CHASE;
  const cycle = { id: 'c4', tiles: straightTiles(6) };
  const cycleState = chaseState(cycle.tiles, '001', ['001']);
  cycleState.cloudChase.placements.DC2092 = {
    code: 'DC2092', tileId: '002', direction: 'left', printedDirection: 'left', fallback: '', deckId: 'deck-1',
  };
  // DC2100 向右，会越过 002 上已有的追牌，因此按牌面再执行两次。
  const result = rules.placeCard(cycle, cycleState, 'DC2100', { playIndex: 1 });
  assert.equal(result.placement.crossedCards, 1);
  assert.equal(result.placement.repeats, 2);
  assert.equal(result.placement.tileId, '005');
});

test('an over-card card that never crosses a chase card moves only once', () => {
  const { context } = harness();
  const rules = context.window.ATO_C4_CLOUD_CHASE;
  const cycle = { id: 'c4', tiles: straightTiles(6) };
  const cycleState = chaseState(cycle.tiles, '001', ['001']);
  const result = rules.placeCard(cycle, cycleState, 'DC2100', { playIndex: 1 });
  assert.equal(result.placement.repeats, 0);
  assert.equal(result.placement.tileId, '002');
});

test('cards that do not qualify for a repeat stop after the first move', () => {
  const { context } = harness();
  const rules = context.window.ATO_C4_CLOUD_CHASE;
  const cycle = { id: 'c4', tiles: straightTiles(6) };
  const cycleState = chaseState(cycle.tiles, '001', ['001']);
  const result = rules.placeCard(cycle, cycleState, 'DC2093', { playIndex: 3 });
  assert.equal(result.placement.repeats, 0);
  assert.equal(result.placement.tileId, '002');
});
