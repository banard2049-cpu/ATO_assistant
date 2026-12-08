const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const mapSource = fs.readFileSync(path.join(root, 'map/map-data.js'), 'utf8');
const cloudChaseSource = fs.readFileSync(path.join(root, 'map/c4-cloud-chase.js'), 'utf8');

const sandbox = { window: {}, console };
vm.createContext(sandbox);
vm.runInContext(mapSource, sandbox);
vm.runInContext(cloudChaseSource, sandbox);

const rules = sandbox.window.ATO_C4_CLOUD_CHASE;
const cycle = sandbox.window.ATO_MAP_DATA.cycles.find((item) => item.id === 'c4');

function cycleState(startTile = '029', markers = {}) {
  return {
    currentTile: startTile,
    explored: { [startTile]: true },
    previewRevealed: {},
    cloudChase: rules.normalizeState({}),
    tokens: { AG: startTile, markers },
  };
}

test('C4 2B uses the ten printed Cloud Chase directions and excludes DC2091', () => {
  assert.deepEqual(Array.from(Object.keys(rules.CARD_DIRECTIONS)), [
    'DC2092', 'DC2093', 'DC2094', 'DC2095', 'DC2096',
    'DC2097', 'DC2098', 'DC2099', 'DC2100', 'DC2101',
  ]);
  assert.deepEqual(
    Object.fromEntries(Object.entries(rules.CARD_DIRECTIONS)),
    {
      DC2092: 'left',
      DC2093: 'right',
      DC2094: 'up',
      DC2095: 'left',
      DC2096: 'right',
      DC2097: 'up',
      DC2098: 'down',
      DC2099: 'down',
      DC2100: 'right',
      DC2101: 'random',
    },
  );
  assert.equal(rules.directionForCard('DC2091'), '');
});

test('a card moves the ship to the next unrevealed tile and leaves the card there', () => {
  const state = cycleState('029');
  const result = rules.placeCard(cycle, state, 'DC2093');
  assert.equal(result.changed, true);
  assert.equal(result.placement.tileId, '030');
  assert.equal(result.placement.direction, 'right');
  assert.equal(state.tokens.markers['029'], undefined);
  assert.equal(state.tokens.markers['030'].c4_cloud_ship, true);
  assert.equal(state.cloudChase.placements.DC2093.tileId, '030');
  assert.equal(state.explored['030'], undefined, 'the destination remains unrevealed');
});

test('blocked directions try the reverse and then the nearest unrevealed tile', () => {
  const reverseState = cycleState('001');
  const reverse = rules.placeCard(cycle, reverseState, 'DC2092');
  assert.equal(reverse.placement.tileId, '002');
  assert.equal(reverse.placement.fallback, 'reverse');

  // 两个方向都被墙挡住时，才改到最近的未探索板块。
  const walled = {
    id: 'c4',
    tiles: ['001', '002', '003'].map((id, index) => ({
      id, label: id, nx: index, ny: 0,
      neighbors: { left: '', right: '', up: '', down: '', special: '' },
      exits: {},
    })),
  };
  const nearestState = cycleState('002');
  nearestState.explored['001'] = true;
  const nearest = rules.placeCard(walled, nearestState, 'DC2093');
  assert.equal(nearest.placement.tileId, '003');
  assert.equal(nearest.placement.fallback, 'nearest');
});

test('DC2101 chooses a random direction once and stores the chosen route', () => {
  const state = cycleState('029');
  const result = rules.placeCard(cycle, state, 'DC2101', { random: () => 0 });
  assert.equal(result.placement.printedDirection, 'random');
  assert.equal(result.placement.direction, 'up');
  assert.equal(result.placement.tileId, '038');
});

test('dashboard deck sync starts at Argo and restores selected cards in order', () => {
  const state = cycleState('029');
  state.tokens.markers = {};
  const synced = rules.syncDeck(cycle, state, {
    mapDeckId: 'deck-a',
    archived: ['DC2093', 'DC2092'],
  });
  assert.equal(synced.changed, true);
  assert.equal(state.cloudChase.deckId, 'deck-a');
  assert.equal(state.cloudChase.placements.DC2093.tileId, '030');
  // 030 向左的 029 已探索，云船沿同方向继续前进到下一块未探索的 028。
  assert.equal(state.cloudChase.placements.DC2092.tileId, '028');
  assert.equal(rules.shipTileId(state), '028');
});

test('building a fresh Cloud Chase deck resets the ship to Argo', () => {
  const state = cycleState('029');
  rules.moveShip(state, '047');
  state.cloudChase = rules.normalizeState({
    deckId: 'old-deck',
    placements: {
      DC2093: { tileId: '046', direction: 'left' },
    },
    consumedCodes: ['DC2092'],
  });
  const synced = rules.syncDeck(cycle, state, { mapDeckId: 'new-deck', archived: [] });
  assert.equal(synced.changed, true);
  assert.equal(rules.shipTileId(state), '029');
  assert.deepEqual(Array.from(Object.keys(state.cloudChase.placements)), []);
  assert.deepEqual(Array.from(state.cloudChase.consumedCodes), []);
});

test('revealing a Cloud Chase tile removes its card and prevents re-adding it', () => {
  const state = cycleState('029');
  rules.placeCard(cycle, state, 'DC2093');
  const resolved = rules.resolveTile(state, '030', '2026-12-08T00:00:00.000Z');
  assert.deepEqual(Array.from(resolved.codes), ['DC2093']);
  assert.equal(state.cloudChase.placements.DC2093, undefined);
  assert.ok(state.cloudChase.consumedCodes.includes('DC2093'));
  assert.equal(state.cloudChase.resolved.at(-1).tileId, '030');

  const retried = rules.placeCard(cycle, state, 'DC2093');
  assert.equal(retried.reason, 'resolved');
  assert.equal(state.cloudChase.placements.DC2093, undefined);
});
