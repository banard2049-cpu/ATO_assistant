const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const inventory = require('../technology/gear-inventory.js');
const loadout = require('../technology/arsenal-loadout.js');
const ascensionCore = require('../technology/ascension-core.js');
const source = fs.readFileSync(path.join(__dirname, '../technology/index.html'), 'utf8').replace(/\r\n/g, '\n');
const clone = value => JSON.parse(JSON.stringify(value));
const noop = () => {};
function context(names, values) {
  const scope = vm.createContext(values);
  for (const name of names) {
    const match = source.match(new RegExp('^(?:async )?function ' + name + '\\([^]*?^}', 'm'));
    assert.ok(match, name);
    vm.runInContext(match[0], scope);
  }
  return scope;
}

test('manual stock changes preserve manufacturing totals and zero-stock history', () => {
  const original = { AJ0160: { quantity: 2, manufactured: 2 } };
  const added = inventory.adjust(original, '1xaj0160', 3);
  assert.deepEqual(added.AJ0160, { quantity: 5, manufactured: 2 });
  const empty = inventory.adjust(added, 'AJ0160', -8);
  assert.deepEqual(empty.AJ0160, { quantity: 0, manufactured: 2 });
  assert.deepEqual(inventory.adjust(empty, 'AJ0160', 1, true).AJ0160, { quantity: 1, manufactured: 3 });
  assert.deepEqual(original.AJ0160, { quantity: 2, manufactured: 2 });
  assert.deepEqual(inventory.adjust({}, 'T:tt_earthshaker', 1, true)['T:tt_earthshaker'], { quantity: 1, manufactured: 1 });
});

test('inventory rejects invalid mutations and safely normalizes old or malformed data', () => {
  assert.deepEqual(inventory.normalize(null), {});
  assert.deepEqual(inventory.normalize({ __proto__: {}, invalid: {}, AJ0160: { quantity: -3, manufactured: '2' }, '1xaj0160': { quantity: 4.9, manufactured: Infinity } }), { AJ0160: { quantity: 4, manufactured: 2 } });
  for (const delta of [0, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => inventory.adjust({}, 'AJ0160', delta));
  }
  assert.throws(() => inventory.adjust({}, '__proto__', 1));
  assert.throws(() => inventory.adjust({}, 'AJ0160', -1, true));
});

test('ascension transfers one copy per cycle and keeps manufacturing history on the original card', () => {
  const start = { AJ0160: { quantity: 2, manufactured: 5 } };
  const c2 = inventory.ascend(start, 'AJ0160', 'c1');
  assert.deepEqual(c2, {
    AJ0160: { quantity: 1, manufactured: 5 },
    'AJ0160@c2': { quantity: 1, manufactured: 0 },
  });
  assert.equal(start.AJ0160.quantity, 2);
  assert.deepEqual(inventory.normalize(c2), c2);
  const c3 = inventory.ascend(c2, '1xaj0160@C2', 'c1');
  assert.equal(c3['AJ0160@c2'].quantity, 0);
  assert.equal(c3['AJ0160@c3'].quantity, 1);
  assert.throws(() => inventory.ascend(c3, 'AJ0160', 'c1', 1), /主要配装/);
  assert.throws(() => inventory.ascend(c3, 'AJ0160@c2', 'c1'), /没有库存/);
  assert.throws(() => inventory.ascend(c3, 'AJ0160@c5', 'c1'), /无法再登升/);
});

function craftContext({ conflict = false, fail = false, remoteMissing = false, loseResponse = false, malformedResponse = false,
  offlineRecovery = false, initialRecord = { resources: { material: 10 }, arsenal: {} }, initialTheatre = null,
  theatreConflict = false } = {}) {
  let server = clone(initialRecord);
  let theatre = clone(initialTheatre);
  let theatreRevision = 1;
  let revision = 1;
  let posts = 0;
  const warnings = [];
  const pending = new Map();
  const sessionStorage = { getItem: key => pending.get(key) ?? null,
    setItem: (key, value) => pending.set(key, value), removeItem: key => pending.delete(key) };
  const c = context(['recordStateFromCampaign', 'readLatestCampaign', 'readLatestRecordState', 'mutateCampaignRecordState',
    'resourceAmount', 'evaluateCraftOption', 'gearCraftOperationKey', 'craftGear',
    'pendingGearAscension', 'rememberGearAscension', 'ascensionCoreBalance', 'ascendArsenalGear'], {
    window: { ATO_GEAR_INVENTORY: inventory, ATO_ARSENAL_LOADOUT: loadout, ATO_ASCENSION_CORE: ascensionCore, sessionStorage },
    isPlainObject: value => !!value && typeof value === 'object' && !Array.isArray(value),
    normalizeCraftRecordResources: clone,
    activeAccountId: 'A', campaignTechLoaded: true,
    CAMPAIGN_STORAGE_URL: '/api', CAMPAIGN_RECORD_URL: '/api?section=record', CAMPAIGN_THEATRE_URL: '/api?section=theatre',
    campaignSession: { accountId: 'login-A', changed: false, accept: value => value },
    gearRecordState: clone(server), gearRecordError: '', gearRecordRevision: 1, gearRecordUserId: 'A',
    gearMutationInFlight: false, gearRecordSyncChannel: { postMessage: noop }, gearTheatreSyncChannel: { postMessage: noop },
    gearCraftOperations: new Map(), gearAscensionOperations: new Map(),
    gearCraftPlans: new Map([['recipe', { gearId: 'AJ0160', gearName: '装备', options: [{ parts: [{ storageKey: 'material', amount: 3, label: '3×材料', unsupported: false }] }] }]]),
    mainView: { querySelectorAll: () => [] }, CSS: { escape: value => value },
    arsenalMessage: '', arsenalMessageError: false,
    alert: message => warnings.push(message), confirm: () => true,
    loadGearRecordState: noop, renderGearInventoryView: noop,
    fetch: async (url, options) => {
      if (String(url).includes('section=theatre')) {
        assert.equal(options?.method, undefined, 'a separate Theatre write is never safe for ascension');
        return { ok: true, status: 200, json: async () => ({ ok: true, state: clone(theatre), revision: theatreRevision }) };
      }
      if (!options?.method) {
        if (offlineRecovery && posts > 0) throw new Error('offline');
        const state = clone(server);
        if (remoteMissing) state.resources.material = 0;
        return { ok: true, status: 200, json: async () => ({ ok: true, campaign: {
          sections: { dashboard: { activeProfileId: 'B', profiles: { A: {}, B: {} } },
            record: { users: { A: state, B: { resources: { material: 999 } } } }, theatre: clone(theatre) },
          sectionRevisions: { dashboard: 3, record: revision, theatre: theatreRevision },
        } }) };
      }
      posts++;
      const payload = JSON.parse(options.body);
      assert.equal(payload.userId, 'A');
      assert.equal(payload.expectedAccountId, 'login-A');
      if (fail) return { ok: false, status: Number.isInteger(fail) ? fail : 500, json: async () => ({ ok: false, error: '保存失败' }) };
      const atomic = url === '/api?action=import-sections';
      if (atomic && theatreConflict && posts === 1) {
        theatre.hold.c1.core = { count: 5, notes: 'another page' };
        theatreRevision++;
        return { ok: false, status: 409, json: async () => ({ code: 'SAVE_CONFLICT' }) };
      }
      if (conflict && posts === 1) {
        server.resources.material = 20;
        server.arsenal = inventory.adjust(server.arsenal, 'AJ0160', 4);
        revision++;
        return { ok: false, status: 409, json: async () => ({ code: 'SAVE_CONFLICT' }) };
      }
      if (atomic) {
        assert.deepEqual(payload.expectedRevisions, { dashboard: 3, record: revision, theatre: theatreRevision });
        assert.deepEqual(Object.keys(payload.sections).sort(), ['record', 'theatre']);
        server = payload.sections.record;
        theatre = payload.sections.theatre;
        theatreRevision++;
      } else {
        assert.equal(payload.expectedRevision, revision);
        server = payload.state;
      }
      revision++;
      if (loseResponse) { loseResponse = false; throw new Error('response lost after commit'); }
      if (malformedResponse) { malformedResponse = false; return { ok: true, status: 200, json: async () => { throw new Error('truncated JSON'); } }; }
      return { ok: true, status: 200, json: async () => atomic
        ? { ok: true, sections: { record: revision, theatre: theatreRevision } } : { ok: true, revision } };
    },
  });
  return { c, warnings, server: () => server, theatre: () => theatre, posts: () => posts, reconnect: () => { offlineRecovery = false; } };
}

test('retrying after a lost ascension response and reload transfers one copy and spends one core', async () => {
  const { c, server, theatre, posts, reconnect } = craftContext({
    initialRecord: { resources: { material: 10 }, arsenal: { AJ0160: { quantity: 2 } } },
    initialTheatre: { hold: { c1: { core: { count: 2, notes: '' } } } },
    loseResponse: true, offlineRecovery: true,
  });
  const item = { gearId: 'AJ0160', originCycle: 'c1', name: '装备' };
  const key = c.gearCraftOperationKey('ascension:AJ0160');
  await assert.rejects(c.ascendArsenalGear(item, 'c2', key), /response lost/);
  assert.equal(theatre().hold.c1.core.count, 1);
  assert.equal(server().arsenal['AJ0160@c2'].quantity, 1);
  c.gearAscensionOperations = new Map();
  reconnect();
  await c.ascendArsenalGear(item, 'c2', key);
  assert.equal(posts(), 1);
  assert.deepEqual(server().arsenal, {
    AJ0160: { quantity: 1, manufactured: 0 },
    'AJ0160@c2': { quantity: 1, manufactured: 0 },
  });
  assert.deepEqual(server().resources, { material: 10 });
  // 两次调用只消耗一件对应故事集的升华核心（重试读到收据就不再扣）。
  assert.equal(theatre().hold.c1.core.count, 1);
  assert.equal(Object.keys(server()._gearCraftReceipts).length, 1);
  assert.equal(c.pendingGearAscension(key), null);
  assert.match(c.arsenalMessage, /消耗迷纹登升核心 ×1/);
});

test('登升会消耗装备当前故事集的升华核心，余额不足时拒绝登升', async () => {
  const { c, server, theatre, posts } = craftContext({
    initialRecord: { resources: { material: 10 }, arsenal: { AJ0160: { quantity: 2 } } },
    initialTheatre: { hold: { c1: { core: { count: 1, notes: '' } } } },
  });
  const item = { gearId: 'AJ0160', originCycle: 'c1', name: '装备' };
  const key = c.gearCraftOperationKey('ascension:AJ0160');

  await c.ascendArsenalGear(item, 'c2', key);
  assert.equal(theatre().hold.c1.core.count, 0);
  assert.equal(server().arsenal['AJ0160@c2'].quantity, 1);

  // 核心用完了：第二件拒绝登升，军械库不动，也不再弹一次保存。
  const before = posts();
  await assert.rejects(c.ascendArsenalGear(item, 'c2', key), /缺少迷纹登升核心/);
  assert.equal(posts(), before);
  assert.equal(server().arsenal.AJ0160.quantity, 1);
  assert.equal(theatre().hold.c1.core.count, 0);
});

test('an unsuccessful ascension commit leaves both the inventory and core balance intact', async () => {
  const { c, server, theatre, posts } = craftContext({
    initialRecord: { resources: { material: 10 }, arsenal: { AJ0160: { quantity: 1 } } },
    initialTheatre: { hold: { c2: { core: { count: 1, notes: '备注' } } } },
    fail: 400,
  });
  const key = c.gearCraftOperationKey('ascension:AJ0160');
  await assert.rejects(c.ascendArsenalGear({ gearId: 'AJ0160', originCycle: 'c2', name: '装备' }, 'c3',
    key), /保存失败/);
  assert.equal(posts(), 1);
  assert.equal(server().arsenal.AJ0160.quantity, 1);
  assert.equal(server().arsenal['AJ0160@c3'], undefined);
  assert.equal(server()._gearCraftReceipts, undefined);
  assert.equal(theatre().hold.c2.core.count, 1);
  assert.equal(theatre().hold.c2.core.notes, '备注');
  assert.equal(c.pendingGearAscension(key), null);
});

test('an ascension conflict re-reads the Theatre stock and preserves the concurrent edit', async () => {
  const { c, server, theatre, posts } = craftContext({
    initialRecord: { resources: { material: 10 }, arsenal: { AJ0160: { quantity: 1 } } },
    initialTheatre: { hold: { c1: { core: { count: 2, notes: '' } } } },
    theatreConflict: true,
  });
  await c.ascendArsenalGear({ gearId: 'AJ0160', originCycle: 'c1', name: '装备' }, 'c2', c.gearCraftOperationKey('ascension:AJ0160'));
  assert.equal(posts(), 2);
  assert.deepEqual(theatre().hold.c1.core, { count: 4, notes: 'another page' });
  assert.equal(server().arsenal['AJ0160@c2'].quantity, 1);
  assert.equal(Object.keys(server()._gearCraftReceipts).length, 1);
});

test('switching profile while reading the ascension snapshot stops the whole transaction', async () => {
  const { c, theatre, posts } = craftContext({
    initialRecord: { resources: { material: 10 }, arsenal: { AJ0160: { quantity: 1 } } },
    initialTheatre: { hold: { c1: { core: { count: 1, notes: '' } } } },
  });
  const fetch = c.fetch;
  c.fetch = async (...args) => { const response = await fetch(...args); c.activeAccountId = 'B'; return response; };
  await assert.rejects(c.ascendArsenalGear({ gearId: 'AJ0160', originCycle: 'c1', name: '装备' }, 'c2',
    c.gearCraftOperationKey('ascension:AJ0160')), /档案.*已切换/);
  assert.equal(posts(), 0);
  assert.equal(theatre().hold.c1.core.count, 1);
});

test('record selection keeps cleared canonical profiles and reads unmigrated legacy profiles', () => {
  const { c } = craftContext();
  c.SHARED_RECORD_RESOURCE_KEYS = [];
  context(['normalizeCraftRecordResources'], c);
  const legacy = { resources: {}, arsenal: { AJ0160: { quantity: 1 } } };
  const campaign = { sections: { record: { users: { A: null }, accounts: { A: legacy, B: legacy } } } };
  assert.deepEqual(c.recordStateFromCampaign(campaign).state.arsenal, {});
  c.activeAccountId = 'B';
  assert.equal(c.recordStateFromCampaign(campaign).state.arsenal.AJ0160.quantity, 1);
});

test('a delayed ascension response keeps the newer inventory already synced to the page', async () => {
  const { c, server, theatre, posts } = craftContext({
    initialRecord: { resources: {}, arsenal: { AJ0160: { quantity: 1 } } },
    initialTheatre: { hold: { c1: { core: { count: 1, notes: '' } } } },
  });
  const fetch = c.fetch;
  c.fetch = async (url, options) => {
    const response = await fetch(url, options);
    if (options.method === 'POST') {
      c.gearRecordState = { ...clone(server()), resources: { material: 12 } };
      c.gearRecordRevision = 3;
    }
    return response;
  };
  const key = c.gearCraftOperationKey('ascension:AJ0160');
  await c.ascendArsenalGear({ gearId: 'AJ0160', originCycle: 'c1', name: '装备' }, 'c2', key);
  assert.equal(posts(), 1);
  assert.equal(theatre().hold.c1.core.count, 0);
  assert.equal(c.gearRecordRevision, 3);
  assert.equal(c.gearRecordState.resources.material, 12);
  assert.equal(c.pendingGearAscension(key), null);
});

test('a delayed inventory read cannot rewind a completed ascension', async () => {
  const initialRecord = { resources: {}, arsenal: { AJ0160: { quantity: 1 } } };
  const { c } = craftContext({
    initialRecord, initialTheatre: { hold: { c1: { core: { count: 1, notes: '' } } } },
  });
  context(['loadGearRecordState'], c);
  let resolveRead;
  Object.assign(c, { gearRecordLoadInFlight: false, campaignStorageAvailable: false,
    refreshExplorationTechLockDisplay: noop,
    readLatestRecordState: () => new Promise(resolve => { resolveRead = resolve; }) });
  const refresh = c.loadGearRecordState();
  await c.ascendArsenalGear({ gearId: 'AJ0160', originCycle: 'c1', name: '装备' }, 'c2',
    c.gearCraftOperationKey('ascension:AJ0160'));
  resolveRead({ userId: 'A', state: initialRecord, revision: 1 });
  await refresh;
  assert.equal(c.gearRecordRevision, 2);
  assert.equal(c.gearRecordState.arsenal['AJ0160@c2'].quantity, 1);
});

test('manufacturing atomically deducts materials and records one finished item', async () => {
  const { c, server, warnings } = craftContext();
  await c.craftGear('recipe', 0);
  assert.equal(server().resources.material, 7);
  assert.deepEqual(server().arsenal.AJ0160, { quantity: 1, manufactured: 1 });
  assert.equal(c.gearMutationInFlight, false);
  assert.match(c.arsenalMessage, /已存入军械库/);
  assert.deepEqual(warnings, []);
});

test('a save conflict retries against fresh stock without double-counting manufacturing', async () => {
  const { c, server, posts } = craftContext({ conflict: true });
  await c.craftGear('recipe', 0);
  assert.equal(posts(), 2);
  assert.equal(server().resources.material, 17);
  assert.deepEqual(server().arsenal.AJ0160, { quantity: 5, manufactured: 1 });
});

test('failed saves and newly missing materials do not record manufactured gear', async () => {
  for (const options of [{ fail: true }, { remoteMissing: true }]) {
    const { c, server, warnings } = craftContext(options);
    await c.craftGear('recipe', 0);
    assert.equal(server().resources.material, 10);
    assert.deepEqual(server().arsenal, {});
    assert.equal(c.gearMutationInFlight, false);
    assert.match(warnings[0], /未确认/);
  }
});

test('repeated clicks while a manufacture is pending produce only one item', async () => {
  const { c, server, posts } = craftContext();
  const first = c.craftGear('recipe', 0);
  await c.craftGear('recipe', 0);
  await first;
  assert.equal(posts(), 1);
  assert.equal(server().arsenal.AJ0160.quantity, 1);
});

test('switching profile during the read stops the stock write', async () => {
  const { c, posts } = craftContext();
  const fetch = c.fetch;
  c.fetch = async (...args) => { const response = await fetch(...args); c.activeAccountId = 'B'; return response; };
  await assert.rejects(c.mutateCampaignRecordState(state => state), /档案.*已切换/);
  assert.equal(posts(), 0);
});

test('lost or malformed manufacture responses recover the committed receipt without charging twice', async () => {
  for (const options of [{ loseResponse: true }, { malformedResponse: true }]) {
    const { c, server, posts, warnings } = craftContext(options);
    await c.craftGear('recipe', 0);
    assert.equal(posts(), 1);
    assert.equal(server().resources.material, 7);
    assert.equal(server().arsenal.AJ0160.quantity, 1);
    assert.equal(Object.keys(server()._gearCraftReceipts).length, 1);
    assert.equal(c.gearCraftOperations.size, 0);
    assert.deepEqual(warnings, []);
    // A confirmed success permits a genuinely new manufacture.
    await c.craftGear('recipe', 0);
    assert.equal(posts(), 2);
    assert.equal(server().arsenal.AJ0160.quantity, 2);
  }
});

test('offline receipt recovery retains the original operation even after stock is exhausted', async () => {
  const { c, server, posts, reconnect, warnings } = craftContext({ loseResponse: true, offlineRecovery: true });
  c.gearCraftPlans.get('recipe').options[0].parts[0].amount = 10;
  await c.craftGear('recipe', 0);
  assert.equal(c.gearCraftOperations.size, 1);
  assert.equal(server().resources.material, 0);
  assert.match(warnings[0], /确认上次制造结果/);
  reconnect();
  c.gearRecordState = clone(server());
  await c.craftGear('recipe', -1);
  assert.equal(posts(), 1);
  assert.equal(server().arsenal.AJ0160.quantity, 1);
  assert.equal(c.gearCraftOperations.size, 0);
});

test('pending manufacture button remains actionable after the saved stock is depleted', () => {
  const c = context(['gearCraftOperationKey', 'renderCraftPanel'], {
    activeAccountId: 'A', campaignSession: { accountId: 'login-A' }, gearCraftPlans: new Map(),
    gearCraftOperations: new Map([[JSON.stringify(['login-A', 'A', 'recipe']), { optionIndex: 0 }]]),
    craftPlanForGear: () => ({ key: 'recipe', actionableIndex: -1, options: [{ unsupported: [] }] }),
    describeCraftPlan: () => ({ text: '材料不足', className: 'blocked' }), esc: String,
    gearMutationInFlight: false, gearRecordLoadInFlight: false, gearRecordState: {}, gearRecordError: '',
  });
  const html = c.renderCraftPanel({}, {});
  assert.match(html, /确认上次制造结果/);
  assert.match(html, /data-craft-option="0"/);
  assert.doesNotMatch(html, / disabled/);
});

test('a lost loadout save response is recovered from the record without writing twice', async () => {
  const initialRecord = {
    resources: { material: 10 },
    arsenal: { AJ0163: { quantity: 1, manufactured: 3 } },
    titans: [{ id: 'dream', name: '梦行者', count: 1 }],
  };
  const { c, server, posts } = craftContext({ loseResponse: true, initialRecord });
  context(['arsenalLoadoutDraft', 'loadGearRecordState', 'saveArsenalLoadout'], c);
  c.window.ATO_ARSENAL_LOADOUT = loadout;
  Object.assign(c, { arsenalLoadoutEditor: null, gearRecordLoadInFlight: false, campaignStorageAvailable: false,
    refreshExplorationTechLockDisplay: noop });
  const editor = c.arsenalLoadoutDraft();
  assert.deepEqual(clone(editor.baseline), loadout.normalize(null));
  editor.draft.slots[0] = { titanId: 'dream', equipment: ['AJ0163'] };
  const names = new Map([['AJ0163', 'Club']]);
  await c.saveArsenalLoadout(editor, names);
  assert.equal(posts(), 1);
  assert.deepEqual(server(), { ...initialRecord, arsenalLoadouts: clone(editor.draft) });
  assert.deepEqual(clone(editor.baseline), clone(editor.draft));
  assert.match(editor.notice, /配装已保存/);
  assert.equal(editor.error, '');
  assert.equal(c.gearMutationInFlight, false);
  await c.saveArsenalLoadout(editor, names);
  assert.equal(posts(), 1);
});

function catalogContext() {
  const production = require('../technology/ato_gear_production.json');
  return context(['normalizeGearId', 'gearCardTranslation', 'gearCardSearchNames', 'getGearName', 'getTechDisplayName', 'gearPart', 'gearPartMatchesFilter', 'productionRecordCycle', 'arsenalCatalog', 'arsenalItemMatchesFilters'], {
    window: { ATO_GEAR_INVENTORY: inventory }, gearProductionData: production,
    gearCardDetails: require('../technology/gear_card_images.json').cards,
    gearCardTranslations: {},
    gearPartLabels: require('../technology/gear_part_labels.json').labels,
    treeLanguage: 'zh', TITAN_NAMES_ZH: { tt_earthshaker: '撼地者' },
    PRODUCTION_CYCLE_TO_RECORD_CYCLE: { CYCLE_01: 'c1', CYCLE_02: 'c2', CYCLE_03: 'c3', CYCLE_04: 'c4', CYCLE_05: 'c5' },
    gearRecordState: { arsenal: { AJ0160: { quantity: 0, manufactured: 2 }, BJ0827: { quantity: 3, manufactured: 3 } } },
    arsenalPartFilter: '', arsenalCycleFilter: '',
  });
}

test('manufacture and arsenal card details keep the scan and show rule text when the scan is missing', () => {
  const dialogs = [];
  const c = catalogContext();
  Object.assign(c, {
    gearCardImages: { DJ2229: 'images/gear_cards/dj2229.jpg' },
    gearCardTranslations: { DJ2229: {
      printedId: 'DJ2230',
      title: { en: 'Sample Sword', zh: '测试之剑' },
      traits: { en: 'Sword', zh: '剑' },
      rules: { en: 'Test rule\nValue < 2', zh: '测试规则\n数值 < 2' },
      reverse: { title: { en: 'Other Sword', zh: '另一把剑' }, rules: { en: 'Other rule', zh: '背面规则' } },
    } },
    document: {
      documentElement: { dataset: { atoLanguage: 'fan' } },
      body: { appendChild: dialog => dialogs.push(dialog) },
      createElement: () => ({ setAttribute: noop, addEventListener: noop, querySelector: noop, showModal: noop }),
    },
    campaignSession: { changed: true }, pendingGearAscension: () => false,
  });
  context(['esc', 'gearImageSrc', 'gearCardTextLanguage', 'gearCardTextHtml', 'gearDetailHeaderHtml', 'gearDetailCardHtml',
    'openGearDetailDialog', 'showGearImageModal', 'showArsenalGearDetails', 'arsenalCoreBadge'], c);
  const item = c.arsenalCatalog().find(row => row.gearId === 'DJ2229');
  assert.equal(item.name, '测试之剑');
  assert.equal(c.arsenalItemMatchesFilters(item, 'other sword'), true);
  assert.equal(c.arsenalItemMatchesFilters(item, 'eclipse sword'), true);
  assert.equal(c.arsenalItemMatchesFilters(item, 'dj2230'), true);
  assert.equal(c.arsenalCatalog().some(row => row.gearId === 'DJ2230'), false);
  c.showGearImageModal(item.baseGearId);
  c.showArsenalGearDetails({ ...item, originCycle: 'c5' }, false);
  for (const dialog of dialogs) {
    assert.match(dialog.innerHTML, /<h3[^>]*>测试之剑<\/h3>/);
    assert.doesNotMatch(dialog.innerHTML, /gear-card-text|gear-face-notice/);
    assert.match(dialog.innerHTML, /<header>[\s\S]*?<form method="dialog">[^]*?data-gear-face-language[^]*?data-gear-face-flip[^]*?type="submit" autofocus>关闭<\/button>\s*<\/form>\s*<\/header>/);
    assert.match(dialog.innerHTML, /images\/gear_cards\/dj2229\.jpg/);
  }
  c.document.documentElement.dataset.atoLanguage = 'en';
  c.showGearImageModal('DJ2229');
  assert.match(dialogs.at(-1).innerHTML, /<h3[^>]*>Sample Sword<\/h3>/);
  assert.doesNotMatch(dialogs.at(-1).innerHTML, /gear-card-text/);
  c.showGearImageModal('AJ0160');
  assert.doesNotMatch(dialogs.at(-1).innerHTML, /gear-card-text/);
  delete c.gearCardImages.DJ2229;
  c.showArsenalGearDetails({ ...item, originCycle: 'c5' }, false);
  assert.match(dialogs.at(-1).innerHTML, /arsenal-card-fallback"\s*>DJ2229<\/span>/);
  assert.match(dialogs.at(-1).innerHTML, /测试规则/);
  assert.match(dialogs.at(-1).innerHTML, /<summary[^>]*>中文译文<\/summary>/);
  const cards = require('../technology/gear_card_translations.json').cards;
  for (const id of ['DJ9991', 'DJ9992', 'EJ9978', 'EJ9979', 'EJ9980', 'EJ9981']) {
    c.gearCardTranslations[id] = cards[id];
    const reference = c.gearCardTextHtml(id, 'zh');
    assert.match(reference, /待核原卡/);
    assert.match(reference, /英文规则参考/);
    assert.doesNotMatch(reference, /英文原文/);
    assert.ok(reference.includes(cards[id].reference.url));
    assert.match(c.gearDetailCardHtml(id, cards[id].title.zh), /gear-card-reference-id/);
  }
  assert.match(c.gearCardTextHtml('DJ9991', 'zh'), /命运9\+，横置本卡/);
  assert.match(c.gearCardTextHtml('DJ9992', 'zh'), /\+2命运.*回溯.*宙锚/);
});

test('catalog includes every manufacture recipe, deduplicates variants and retains zero stock', () => {
  const c = catalogContext();
  const catalog = c.arsenalCatalog();
  const ids = new Set(catalog.map(item => item.gearId));
  for (const entry of c.gearProductionData.techProduction) {
    for (const gear of entry.produces) assert.ok(ids.has(inventory.gearKey(gear.gearId)), gear.gearId);
  }
  assert.equal(catalog.length, ids.size);
  assert.equal(catalog.find(item => item.gearId === 'AJ0160').recorded, true);
  assert.equal(catalog.find(item => item.gearId === 'AJ0160').quantity, 0);
});

test('manual entry includes the complete gear dictionary, including equipment with no recipe', () => {
  const c = catalogContext();
  const catalog = c.arsenalCatalog();
  const recipes = new Set(c.gearProductionData.techProduction.flatMap(entry => entry.produces.map(gear => inventory.gearKey(gear.gearId))));
  const ids = new Set(catalog.map(item => item.gearId));
  for (const gearId of Object.keys(c.gearProductionData.gearCards)) assert.ok(ids.has(gearId), gearId);
  const loot = catalog.find(item => item.gearId === 'AJ0257');
  assert.equal(recipes.has(loot.gearId), false);
  assert.deepEqual(clone(loot.cycles), ['c1']);
  assert.equal(c.arsenalItemMatchesFilters(loot, '护盾之刃'), true);
  assert.equal(c.arsenalItemMatchesFilters(loot, 'shieldblade'), true);
  c.arsenalCycleFilter = 'c1';
  assert.equal(c.arsenalItemMatchesFilters(loot, 'aj0257'), true);
  c.arsenalCycleFilter = 'c2';
  assert.equal(c.arsenalItemMatchesFilters(loot, ''), false);
});

test('every indexed C4/C5 gear scan has bilingual rules and traits for the displayed face', () => {
  const { images } = require('../technology/gear_card_images.json');
  const { gearCycles } = require('../technology/ato_gear_production.json');
  const { version, cards } = require('../technology/gear_card_translations.json');
  const expected = Object.keys(images).filter(id => /^[DE]J/.test(id) || ['c4', 'c5'].includes(gearCycles[id]));
  assert.equal(version, 1);
  for (const id of expected) {
    const card = cards[id];
    assert.ok(card, id);
    assert.match(card.printedId || id, /^[DEZ]J\d{4}$/, id);
    for (const face of [card, ...(card.reverse ? [card.reverse] : [])]) {
      for (const field of ['title', 'rules', 'traits']) {
        assert.match(face[field]?.en || '', /[A-Za-z]/, `${id} ${field} en`);
        assert.match(face[field]?.zh || '', /\p{Script=Han}/u, `${id} ${field} zh`);
      }
    }
  }
  assert.match(cards.DJ2225.reverse.rules.en, /Restricted \(Cryptex\)/);
  assert.match(cards.DJ2298.reverse.rules.zh, /反击攻击/);
  assert.match(cards.DJ2364.reverse.rules.en, /Black 3/);
  assert.match(cards.DJ2386.reverse.rules.zh, /精制/);
  // The named item and its standalone trait have different glossary entries.
  assert.equal(cards.DJ2327.title.zh, '风神刀盾');
  assert.match(cards.DJ2327.traits.zh, /阿涅摩伊/);
  assert.match(cards.EJ2391.traits.zh, /邦联同盟/);
});

test('each printed technology symbol has a usable sprite and a unique translation anchor', () => {
  const { cards, iconAtlas } = require('../technology/tech_card_translations.json');
  const aliases = {
    '1 Charge': 'charge', '2 Charges': 'charge+charge', 'Black Power dice': 'black-die',
    'Adversary Activation': 'adversary', 'Evasion Re-roll': 'evasion-reroll',
  };
  for (const [id, face] of Object.entries(cards)) {
    for (const [name, [x, y, w, h]] of Object.entries(face.iconCrops || {})) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 &&
        x + w <= face.size[0] && y + h <= face.size[1], `${id} ${name}`);
    }
    for (const { en, zh, icons = [] } of face.sections) {
      const expected = Array.from(en.matchAll(/\[([^\]]+)\]/g), ([, tag]) =>
        aliases[tag] || tag.toLowerCase().replaceAll(' ', '-'));
      assert.deepEqual(icons.map(icon => icon[1]).sort(), expected.sort(), `${id} ${en}`);
      const ranges = [];
      for (const [phrase, names, occurrence = 0] of icons) {
        for (const name of names.split('+')) {
          assert.ok(face.iconCrops?.[name] || iconAtlas.sprites[name], `${id} ${name}`);
        }
        let start = 0;
        for (let n = 0; n <= occurrence; n++) {
          start = zh.indexOf(phrase, n ? start + phrase.length : 0);
          assert.ok(start >= 0, `${id} ${phrase} #${n + 1}`);
        }
        const end = start + phrase.length;
        assert.ok(ranges.every(([a, b]) => end <= a || b <= start), `${id} ${phrase}`);
        ranges.push([start, end]);
      }
    }
  }
});

test('gear overlay positions cover all translated scans and leave the English title and traits unpainted', () => {
  const { cards: imageCards } = require('../technology/gear_card_images.json');
  const { cards: translations } = require('../technology/gear_card_translations.json');
  const { version, cards: layouts } = require('../technology/gear_card_layouts.json');
  assert.equal(version, 1);
  const expected = Object.keys(translations).filter(id => imageCards[id] && translations[id].rules);
  assert.deepEqual(Object.keys(layouts).sort(), expected.sort());
  assert.match(translations.DJ2233.rules.zh, /\[\[danger\|[^\]]+~6\+\]\].*\[\[charge\|.*\[\[fate\|.*\[\[exhaust\|/);
  assert.match(translations.DJ2245.rules.zh, /\[\[fate,fate,fate\|/);
  assert.deepEqual(layouts.DJ2364.front.ruleChunks, [[1, 3], [1, 1], [1, 3], [1, 2]]);
  const [firstBlock, secondBlock] = layouts.ZJ2572.front.ruleAnchors.body.slice(3, 5).map(section => section[0]);
  assert.ok(firstBlock[2] < secondBlock[0]);
  assert.equal(firstBlock[1], secondBlock[1]);
  for (const [side, layout] of Object.entries(layouts.DJ2364)) {
    const rules = (side === 'front' ? translations.DJ2364 : translations.DJ2364.reverse).rules.en;
    assert.match(rules, /\[Rage 7\+\].*\+3 \[Rage\]/);
    const [threshold, gain] = layout.iconGuards.gates[0].rects;
    assert.ok(threshold[0] < 40 && threshold[2] < 150);
    assert.ok(gain[0] > 380 && gain[2] > 435);
  }
  for (const [id, faces] of Object.entries(layouts)) {
    assert.ok(faces.front, id);
    assert.equal(Boolean(faces.back), Boolean(imageCards[id].back), id);
    assert.equal(Boolean(faces.back), Boolean(translations[id].reverse), id);
    for (const face of Object.values(faces)) {
      const [width, height] = face.size;
      const valid = ([left, top, right, bottom]) => left >= 0 && top >= 0 && right <= width
        && bottom <= height && right > left && bottom > top;
      assert.ok(valid(face.title), id);
      assert.equal(face.traits, undefined, id);
      for (const [left, centerY, right] of Object.values(face.ruleAnchors).flat(2)) {
        assert.ok(left >= 0 && right > left && right <= width && centerY > 0 && centerY < height, `${id} baseline`);
      }
      for (const section of Object.values(face.iconGuards || {}).flat()) {
        for (const rect of section?.rects || []) assert.ok(valid(rect), `${id} icon: ${rect}`);
      }
      for (const box of [...face.body, ...face.gates, ...(face.gateCaps || [])]) {
        assert.ok(valid(box), `${id}: ${box}`);
        const [left, top, right, bottom] = face.title;
        assert.ok(box[2] <= left || box[0] >= right || box[3] <= top || box[1] >= bottom, `${id}: ${box}`);
      }
    }
  }
});

test('all campaign-eligible Theatre gear uses the same card image in the arsenal', () => {
  const c = catalogContext();
  const { loot, rewardKey } = require('../theatre/catalog.js');
  const terms = require('../theatre/terms.js');
  const rewardImages = require('../theatre/reward-images.json');
  const { images } = require('../technology/gear_card_images.json');
  const lookup = context(['gearImageSrc'], { gearCardImages: images });
  const arsenal = new Map(c.arsenalCatalog().map(item => [item.gearId, item]));
  const rewards = Object.values(loot).flat();
  const paths = [...rewards.flatMap(reward => rewardImages[rewardKey(reward)]), ...rewardImages.skyseer];
  for (const imagePath of paths) {
    const id = path.basename(imagePath, '.jpg').toUpperCase();
    assert.ok(arsenal.has(id), id);
    assert.equal('technology/' + lookup.gearImageSrc(id), imagePath);
  }
  assert.deepEqual(clone(arsenal.get('ZJ1239').cycles), ['c1']);
  assert.deepEqual(clone(arsenal.get('ZJ1240').cycles), ['c1']);
  assert.equal(inventory.adjust({}, 'ZJ1240', 1).ZJ1240.quantity, 1);
  for (const reward of rewards) {
    const id = path.basename(rewardImages[rewardKey(reward)][0], '.jpg').toUpperCase();
    for (const language of ['fan', 'official', 'en']) {
      const name = terms.loot(reward, language).toLowerCase();
      assert.ok(c.arsenalItemMatchesFilters(arsenal.get(id), name), name);
    }
  }
  for (const name of ['揽月', '摘天之盔', 'skyreach']) assert.ok(c.arsenalItemMatchesFilters(arsenal.get('ZJ1240'), name), name);
});

test('campaign reward variants can be found under their own cycles and names', () => {
  const c = catalogContext();
  const arsenal = new Map(c.arsenalCatalog().map(item => [item.gearId, item]));
  c.arsenalCycleFilter = 'c4';
  assert.ok(c.arsenalItemMatchesFilters(arsenal.get('ZJ2573'), '盖亚神盾'));
  assert.ok(c.arsenalItemMatchesFilters(arsenal.get('ZJ2574'), 'blades of rage'));
  assert.equal(c.arsenalItemMatchesFilters(arsenal.get('ZJ3000'), 'pantheon'), false);
  c.arsenalCycleFilter = 'c5';
  assert.ok(c.arsenalItemMatchesFilters(arsenal.get('ZJ3000'), 'pantheon'));
  assert.equal(arsenal.get('ZJ3000').part.key, 'arm_all_h');
});

test('non-manufacturable gear can be added, reloaded and adjusted without changing manufacturing totals', async () => {
  const c = catalogContext();
  context(['adjustArsenal'], c);
  Object.assign(c, {
    gearMutationInFlight: false, gearRecordError: '', arsenalMessage: '', arsenalMessageError: false,
    renderGearInventoryView: noop, loadGearRecordState: noop,
    alert: message => assert.fail(message),
    mutateCampaignRecordState: async mutator => { c.gearRecordState = clone(mutator(clone(c.gearRecordState))); },
  });
  const before = clone(c.gearRecordState.arsenal.AJ0160);
  await c.adjustArsenal('AJ0257', 3);
  c.gearRecordState = clone(c.gearRecordState);
  assert.deepEqual(clone(c.arsenalCatalog().find(item => item.gearId === 'AJ0257').quantity), 3);
  await c.adjustArsenal('AJ0257', -1);
  assert.deepEqual(clone(c.gearRecordState.arsenal.AJ0257), { quantity: 2, manufactured: 0 });
  assert.deepEqual(clone(c.gearRecordState.arsenal.AJ0160), before);
});

test('category and cycle filters combine with Chinese, English and ID searches', () => {
  const c = catalogContext();
  const gear = c.arsenalCatalog().find(item => item.gearId === 'AJ0160');
  for (const query of ['帆布', 'sail spolas', 'aj0160']) assert.equal(c.arsenalItemMatchesFilters(gear, query), true);
  c.arsenalPartFilter = 'armor'; c.arsenalCycleFilter = 'c1';
  assert.equal(c.arsenalItemMatchesFilters(gear, '帆布'), true);
  c.arsenalPartFilter = 'arm';
  assert.equal(c.arsenalItemMatchesFilters(gear, ''), false);
  c.arsenalPartFilter = ''; c.arsenalCycleFilter = 'c2';
  assert.equal(c.arsenalItemMatchesFilters(gear, ''), false);
});

test('the arsenal opens a draft from the active profile and renders retained gear and available stock', () => {
  const c = catalogContext();
  context(['arsenalItemIsAvailable', 'arsenalEntryOptions', 'arsenalMessageHtml', 'arsenalThumbnailHtml', 'arsenalGearNames', 'arsenalLoadoutDraft', 'arsenalLoadoutCards',
    'hasSavedArsenalLoadout', 'savedArsenalLoadoutImage', 'renderArsenalLoadout', 'arsenalItemHtml', 'bindArsenalLoadout', 'renderArsenalPage'], c);
  c.window.ATO_ARSENAL_LOADOUT = loadout;
  const control = { addEventListener: noop };
  const panel = { querySelectorAll: () => [], querySelector: () => control };
  Object.assign(c, {
    ARSENAL_SIDE_LIMIT: 4,
    activeAccountId: 'A', campaignSession: { accountId: 'login-A' }, arsenalLoadoutEditor: null,
    mainView: { classList: { remove: noop }, querySelectorAll: () => [],
      querySelector: selector => selector === '.arsenal-loadout' ? panel : control },
    data: { pages: [] }, search: { value: '' }, count: {}, currentTab: 'arsenal',
    arsenalOnlyAvailable: false, arsenalSelectedGear: '', arsenalAddQuantity: 1, arsenalMessage: '',
    arsenalEntryQuery: '', arsenalShowEntryNames: false,
    gearMutationInFlight: false, gearRecordLoadInFlight: false, gearRecordError: '', gearImageSrc: id => `cards/${id}.jpg`,
    renderCycleButton: noop, requestGearRecordState: noop, mountGearThumbnails: noop, esc: String,
  });
  c.gearRecordState = {
    titans: [{ id: 'dream', name: '梦行者', count: 2 }],
    arsenal: { AJ0160: { quantity: 0, manufactured: 2 }, AJ0163: { quantity: 1, manufactured: 1 },
      AJ0257: { quantity: 1 }, 'T:tt_earthshaker': { quantity: 1 } },
    arsenalLoadouts: { slots: [{ titanId: 'dream', equipment: ['AJ0163'] }], presets: [] },
  };
  assert.equal(c.arsenalLoadoutDraft().open, false);
  c.renderArsenalPage();
  assert.match(c.mainView.innerHTML, /class="gear-page arsenal-page"/);
  assert.doesNotMatch(c.mainView.innerHTML, /data-gear-id="AJ0160"/);
  assert.match(c.mainView.innerHTML, /<option value="AJ0160"/);
  assert.equal(c.count.textContent, '军械库 3 种 / 3 件');
  c.arsenalLoadoutDraft().open = true;
  c.renderArsenalPage();
  const html = c.mainView.innerHTML;
  assert.match(html, /class="gear-page arsenal-page is-loadout-open"/);
  assert.deepEqual([...html.matchAll(/data-loadout-main="(\d+)"/g)].map(match => match[1]), ['0', '1', '2', '3']);
  assert.doesNotMatch(html, />主要装备<\/button>/);
  assert.equal((html.match(/class="arsenal-loadout-player"/g) || []).length, 4);
  assert.equal((html.match(/data-loadout-titan=/g) || []).length, 4);
  assert.match(html, /<option value="dream"\s+selected>梦行者/);
  assert.match(html, /data-loadout-save\s+disabled/);
  assert.equal([...html.matchAll(/data-loadout-export[^>]*>/g)].filter(match => match[0].includes('disabled')).length, 3);
  assert.match(html, /data-loadout-remove="AJ0163"/);
  assert.match(html, /aria-label="手数 1" title="手数 1"><svg viewBox="10 34 78 78"[^>]*><image href="cards\/AJ0163.jpg"[^]*?<\/svg><b>×1<\/b>/);
  assert.doesNotMatch(html, /arsenal-loadout-card-name/);
  assert.match(html, /data-loadout-add="AJ0163"\s+disabled/);
  assert.match(html, /data-loadout-add="AJ0257"\s*>/);
  assert.doesNotMatch(html, /data-loadout-add="T:tt_earthshaker"/);

  c.activeAccountId = 'B';
  c.gearRecordState = { titans: [{ id: 'own', name: '守战者', count: 1 }], arsenal: {} };
  c.renderArsenalPage();
  assert.match(c.mainView.innerHTML, /<option value="own"\s*>守战者/);
  assert.doesNotMatch(c.mainView.innerHTML, /value="dream"|data-loadout-remove="AJ0163"/);
});

test('manual entry shows only IDs by default and searches names and aliases after opt-in', () => {
  const c = catalogContext();
  context(['arsenalItemIsAvailable', 'arsenalEntryOptions'], c);
  Object.assign(c, { arsenalOnlyAvailable: false, arsenalEntryQuery: '  aj0257  ', arsenalShowEntryNames: false, arsenalSelectedGear: 'AJ0160' });
  const catalog = c.arsenalCatalog();
  const options = () => c.arsenalEntryOptions(catalog, (id, label) => `${id}:${label}`);
  assert.equal(options().html, 'AJ0257:AJ0257');
  assert.equal(c.arsenalSelectedGear, 'AJ0257');
  c.arsenalEntryQuery = 'shieldblade';
  assert.equal(options().empty, true);
  assert.equal(c.arsenalSelectedGear, '');
  c.arsenalShowEntryNames = true;
  assert.match(options().html, /AJ0257:护盾之刃 · AJ0257/);
  c.arsenalEntryQuery = '护盾之刃';
  assert.match(options().html, /AJ0257:护盾之刃 · AJ0257/);
  c.arsenalCycleFilter = 'c2';
  assert.equal(options().empty, true);
});

test('usable gear includes current and future tiers plus the previous cycle’s printed Ascended gear', () => {
  const c = catalogContext();
  context(['arsenalItemIsAvailable', 'arsenalEntryOptions', 'arsenalCoreBadge', 'arsenalThumbnailHtml'], c);
  Object.assign(c, {
    arsenalOnlyAvailable: true, arsenalEntryQuery: '', arsenalShowEntryNames: false, arsenalSelectedGear: '',
    currentRecordCycleForGear: () => 'c2', gearImageSrc: id => `cards/${id}.jpg`, esc: String,
  });
  Object.assign(c.gearRecordState.arsenal, {
    'AJ0160@c2': { quantity: 1 }, 'AJ0160@c3': { quantity: 1 },
  });
  const catalog = c.arsenalCatalog();
  const mothlame = catalog.find(item => item.gearId === 'AJ0262');
  assert.equal(mothlame.originCycle, 'c1');
  assert.deepEqual(clone(mothlame.cycles), ['c1']);
  assert.equal(mothlame.ascendedCycle, '');
  assert.ok(inventory.isAvailable(mothlame, 'c1'));
  const usable = new Set(catalog.filter(c.arsenalItemIsAvailable).map(item => item.gearId));
  for (const id of ['BJ0827', 'AJ0262', 'AJ0273', 'ZJ1239', 'ZJ1240', 'CJ1477', 'EJ2995', 'AJ0160@c2', 'AJ0160@c3']) {
    assert.ok(usable.has(id), id);
  }
  assert.ok(!usable.has('AJ0160'));
  const options = c.arsenalEntryOptions(catalog, (id, label) => `${id}:${label}\n`).html;
  assert.match(options, /AJ0160@c2:AJ0160 · 登升至循环 2/);
  assert.match(options, /CJ1477:CJ1477/);
  assert.match(options, /AJ0160@c3:AJ0160 · 登升至循环 3/);
  assert.match(options, /AJ0160:AJ0160/);
  assert.match(c.arsenalThumbnailHtml('AJ0160@c2', '装备'), /cards\/AJ0160.jpg.*theatre-core.svg/);
  assert.match(c.arsenalThumbnailHtml('AJ0262', '蛾锦'), /arsenal-thumbnail-card.*theatre-core.svg/);
  c.currentRecordCycleForGear = () => 'c3';
  const shownInC3 = new Set(catalog.filter(c.arsenalItemIsAvailable).map(item => item.gearId));
  assert.ok(shownInC3.has('AJ0160@c3'));
  assert.ok(shownInC3.has('BJ0948'));
  assert.ok(!shownInC3.has('AJ0160@c2'));
  assert.ok(!shownInC3.has('AJ0262'));
  assert.ok(!shownInC3.has('AJ0273'));
});

test('every equipment card has an explicit icon-verified category in both languages', () => {
  const c = catalogContext();
  const validParts = new Set(['arm_1h', 'arm_2h', 'arm_3h', 'arm_1_2h', 'arm_all_h', 'armor', 'attachment', 'aid']);
  for (const language of ['zh', 'en']) {
    c.treeLanguage = language;
    for (const gearId of Object.keys(c.gearProductionData.gearCards)) {
      const part = c.gearPart(gearId);
      assert.ok(validParts.has(c.gearPartLabels[gearId]), `${gearId} needs an explicit category`);
      assert.equal(part.key, c.gearPartLabels[gearId], `${gearId}/${language}`);
      assert.equal(c.gearPart('1x' + gearId).key, part.key, gearId);
    }
  }
  // One fist, two fists, three fists and the variable-hand starting fists.
  const weapons = {
    arm_1h: ['AJ0163', 'BJ0957', 'CJ1474'],
    arm_2h: ['AJ0177', 'DJ2322', 'CJ1425', 'CJ1472', 'CJ1514', 'DJ2225'],
    arm_3h: ['AJ0230', 'BJ0962', 'DJ2324', 'EJ2930'],
    arm_1_2h: ['AJ0156'], arm_all_h: ['BJ0959', 'BJ0970', 'BJ0971', 'CJ1546'],
  };
  for (const [part, ids] of Object.entries(weapons)) {
    for (const gearId of ids) {
      assert.equal(c.gearPart(gearId).key, part, gearId);
      assert.match(c.gearPart(gearId).label, /武器/, gearId);
    }
  }
});

test('card icons override misleading names and multi-face equipment follows its displayed face', () => {
  const c = catalogContext();
  const catalog = c.arsenalCatalog();
  const examples = {
    armor: ['CJ1521', 'DJ2265', 'DJ2374', 'EJ2829', 'EJ2956', 'BJ0954'],
    arm_1h: ['DJ2253', 'EJ2819', 'EJ2858', 'BJ0957'],
    arm_2h: ['AJ0257', 'DJ2327', 'DJ2225'],
    attachment: ['DJ2245', 'DJ2288', 'EJ2811', 'EJ2959'],
    aid: ['DJ2278', 'DJ2294', 'EJ2854', 'EJ2978'],
  };
  for (const [part, ids] of Object.entries(examples)) {
    c.arsenalPartFilter = part;
    for (const gearId of ids) {
      const item = catalog.find(item => item.gearId === gearId);
      assert.equal(item.part.key, part, gearId);
      assert.equal(c.arsenalItemMatchesFilters(item, ''), true, gearId);
      c.arsenalPartFilter = part.startsWith('arm_') ? 'armor' : 'arm';
      assert.equal(c.arsenalItemMatchesFilters(item, ''), false, gearId);
      c.arsenalPartFilter = part;
    }
  }
});

test('hand-count filters include flexible weapons and the all-weapons filter retains every subtype', () => {
  const c = catalogContext();
  const catalog = c.arsenalCatalog();
  const ids = filter => {
    c.arsenalPartFilter = filter;
    return new Set(catalog.filter(item => c.arsenalItemMatchesFilters(item, '')).map(item => item.gearId));
  };
  const one = ids('arm_1h'), two = ids('arm_2h'), three = ids('arm_3h');
  assert.ok(one.has('AJ0163') && !two.has('AJ0163') && !three.has('AJ0163'));
  assert.ok(!one.has('AJ0257') && two.has('AJ0257') && !three.has('AJ0257'));
  assert.ok(!one.has('AJ0230') && !two.has('AJ0230') && three.has('AJ0230'));
  assert.ok(one.has('AJ0156') && two.has('AJ0156') && !three.has('AJ0156'));
  for (const set of [one, two, three]) assert.ok(set.has('BJ0970'));
  const all = ids('arm');
  assert.equal(all.size, 267);
  assert.ok(two.has('ZJ1239') && !all.has('ZJ1240'));
  for (const set of [one, two, three]) for (const id of set) assert.ok(all.has(id));
  assert.equal(all.has('CJ1521'), false);
  c.arsenalPartFilter = 'arm_2h'; c.arsenalCycleFilter = 'c1';
  assert.equal(c.arsenalItemMatchesFilters(catalog.find(item => item.gearId === 'AJ0257'), '盾'), true);
  assert.equal(c.arsenalItemMatchesFilters(catalog.find(item => item.gearId === 'DJ2327'), ''), false);
  assert.equal(c.gearPartMatchesFilter('arm', 'arm'), true, 'legacy weapon labels remain accessible');
});

test('manufacture grouping uses hand-count categories and renders each recipe once', () => {
  const c = catalogContext();
  context(['renderGearProductionPage'], c);
  Object.assign(c, {
    mainView: { classList: { remove: noop }, querySelectorAll: () => [] },
    gearOnlyCurrentCycle: false, gearOnlyCraftable: false, gearGroupByPart: true,
    renderCycleButton: noop, requestGearRecordState: noop, applyGearSearch: noop, mountGearThumbnails: noop,
    currentProductionCycle: () => 'CYCLE_01', esc: String,
    gearFilterBarHtml: () => '', gearResourceSidebarHtml: () => '',
    gearItemHtml: (_entry, gear) => `<span data-item="${gear.gearId}"></span>`,
    getUnlockedProductions: () => [{ techId: 'test', produces: ['AJ0156', 'AJ0230', 'AJ0257', 'AJ0163'].map(gearId => ({ gearId })) }],
  });
  c.renderGearProductionPage();
  for (const label of ['单手武器', '双手武器', '三手武器', '单手 / 双手武器']) {
    assert.ok(c.mainView.innerHTML.includes(`<span class="gear-group-name">${label}</span>`), label);
  }
  const headers = [...c.mainView.innerHTML.matchAll(/class="gear-group-name">([^<]+)</g)].map(match => match[1]);
  assert.deepEqual(headers, ['单手武器', '双手武器', '三手武器', '单手 / 双手武器']);
  for (const id of ['AJ0163', 'AJ0257', 'AJ0230', 'AJ0156']) {
    assert.equal(c.mainView.innerHTML.split(`data-item="${id}"`).length - 1, 1, id);
  }
});

test('gear production list shows the current cycle, later cycles and persistent adversary techs', () => {
  const c = context(['productionCycleRank', 'isAdversaryProduction', 'shouldShowProductionForCycle'], {
    PERSISTENT_ADVERSARY_PRODUCTION_IDS: new Set(['CA1595']),
  });
  const normal = cycle => ({ techId: 'XX0001', cycle });
  const adversary = cycle => ({ techId: 'CA1595', cycle });

  assert.equal(c.shouldShowProductionForCycle(normal('CYCLE_02'), 'CYCLE_02'), true, '本循环必须显示');
  // 提前解锁后续循环的生产科技是本轮修掉的 bug：必须显示，否则拿到的科技卡造不出装备。
  assert.equal(c.shouldShowProductionForCycle(normal('CYCLE_03'), 'CYCLE_02'), true, '后续循环必须显示');
  assert.equal(c.shouldShowProductionForCycle(normal('CYCLE_05'), 'CYCLE_01'), true, '隔几个循环也要显示');
  assert.equal(c.shouldShowProductionForCycle(normal('CYCLE_01'), 'CYCLE_03'), false, '更早的普通生产科技不显示');
  assert.equal(c.shouldShowProductionForCycle(adversary('CYCLE_01'), 'CYCLE_03'), true, '更早的持续宿敌生产科技仍显示');
  assert.equal(c.shouldShowProductionForCycle(adversary('CYCLE_04'), 'CYCLE_02'), true, '后续的宿敌生产科技同样显示');
  assert.equal(c.shouldShowProductionForCycle(normal(''), 'CYCLE_02'), false, '认不出循环的条目不显示');

  // 真实数据：C1 期间提前解锁 C4 的 DA2162 也要出现在装备制造里。
  const production = require('../technology/ato_gear_production.json');
  const c4Entry = production.techProduction.find(item => item.techId === 'DA2162');
  assert.equal(c4Entry.cycle, 'CYCLE_04');
  assert.equal(c.shouldShowProductionForCycle(c4Entry, 'CYCLE_01'), true);

  // 筛选开关必须说明它包含后续循环，否则玩家会以为后面的循环被藏了。
  assert.match(source, /只显示本循环及以后装备/);
});

function loadoutSkillLabels(labels, folder = '../hero/assets/') {
  const ids = ['courage', 'wisdom', 'will', 'endurance', 'cunning', 'fury'];
  return labels.map((label, index) => ({ label, icon: `${folder}skill_${ids[index]}.png` }));
}

test('PNG reads the matching hero, skill icons and notes and includes both saved equipment faces', () => {
  const c = catalogContext();
  context(['hasSavedArsenalLoadout', 'savedArsenalLoadoutImage'], c);
  c.URL = URL;
  c.document = { currentScript: { src: 'https://example.test/ato/hero/argonaut-portraits.js?v=1' } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../hero/argonaut-portraits.js'), 'utf8'), c);
  c.window.ATO_ARSENAL_LOADOUT = loadout;
  c.window.ATO_HERO_SKILLS = require('../hero/hero-skills.js');
  c.gearImageSrc = id => id === 'AJ0163' ? '' : `cards/${id}.jpg`;
  const record = {
    titans: [{ id: 'dream', name: '梦行者' }],
    arsenalLoadouts: { slots: [{ titanId: 'dream', equipment: ['AJ0160@c2'], sides: [
      { id: 'side', name: '备用', equipment: ['AJ0163', 'DJ2225@c5', 'ZJ3000'] },
    ] }] },
  };
  const original = clone(record);
  const draft = loadout.normalize(record.arsenalLoadouts);
  draft.slots[0].equipment = ['AJ0163'];
  const heroState = { activeHeroId: 'second', heroes: [
    { id: 'first', argonaut: 'blank16', customName: '守夜人', notes: '第一行\n第二行',
      baseSkills: { courage: 2, wisdom: 3, will: 4 }, mnemos: { c1: ['c1_00'] }, fatedMnemos: { count: ['fm_sowed'] } },
    { id: 'second', argonaut: 'circe', skills: { fury: '2' }, abilities: '旧存档的笔记' },
  ] };
  const groups = [[{ front: 'cards/AJ0160.jpg', back: '', spread: false }], [
    { front: 'cards/DJ2225.jpg', back: 'images/gear_cards/dj2225-back.jpg', spread: false },
    { front: 'cards/ZJ3000.jpg', back: '', spread: true },
  ]];
  assert.deepEqual(clone(c.savedArsenalLoadoutImage(record, 0, heroState)), {
    title: '守夜人',
    hero: { src: 'https://example.test/ato/hero/assets/argonaut_16_blank.png', name: '守夜人',
      skills: loadoutSkillLabels(['勇气 3', '智慧 2', '意志 4', '耐力 0', '狡黠 0', '力量 0']), notes: '第一行\n第二行' },
    groups,
  });
  const custom = clone(heroState);
  custom.heroes[0].customPortrait = 'data:image/jpeg;base64,/9j/2Q==';
  assert.equal(c.savedArsenalLoadoutImage(record, 0, custom).hero.src, custom.heroes[0].customPortrait);
  custom.heroes[0].customPortrait = 'https://example.test/external.jpg';
  assert.match(c.savedArsenalLoadoutImage(record, 0, custom).hero.src, /argonaut_16_blank.png$/);
  const savedSlot = record.arsenalLoadouts.slots[0];
  const savedRecord = { arsenalLoadouts: { slots: [savedSlot], presets: [
    { ...savedSlot, id: 'other-player', owner: 1, name: '别人的方案' },
    { ...savedSlot, id: 'legacy', name: '旧方案' },
    { ...savedSlot, id: 'guard', owner: 0, name: '守城方案' },
    { ...savedSlot, id: 'raid', owner: 0, name: '突袭方案', sides: savedSlot.sides.map(side => ({ ...side, id: 'copied-side' })) },
    { ...savedSlot, id: 'changed', owner: 0, name: '不同装备', equipment: ['AJ0163'] },
  ] } };
  assert.equal(c.savedArsenalLoadoutImage(savedRecord, 0, heroState).title, '守城方案');
  assert.equal(c.savedArsenalLoadoutImage(savedRecord, 0, heroState, 'raid').title, '突袭方案');
  assert.equal(c.savedArsenalLoadoutImage(savedRecord, 0, heroState, 'legacy').title, '旧方案');
  assert.equal(c.savedArsenalLoadoutImage(savedRecord, 0, heroState, 'changed').title, '守城方案');
  assert.equal(c.savedArsenalLoadoutImage(savedRecord, 0, heroState, 'other-player').title, '守城方案');
  heroState.heroes.reverse();
  assert.equal(c.savedArsenalLoadoutImage(record, 0, heroState).title, '喀耳刻卫');
  assert.deepEqual(clone(c.savedArsenalLoadoutImage(record, 0, heroState).hero), {
    src: 'https://example.test/ato/hero/assets/argonaut_02_circe.png', name: '喀耳刻卫',
    skills: loadoutSkillLabels(['勇气 0', '智慧 0', '意志 0', '耐力 0', '狡黠 0', '力量 2']), notes: '旧存档的笔记',
  });
  assert.deepEqual(clone(c.savedArsenalLoadoutImage(record, 0)), { title: '1 号泰坦配装', hero: null, groups });
  assert.equal(c.savedArsenalLoadoutImage(record, 1), null);
  assert.deepEqual(record, original);
});

test('PNG includes true-size print density and preserves the full portrait, icons and paired positions', async () => {
  const art = new Map(), text = new Map(), fills = [], crops = [], transforms = [];
  const ctx = {
    scale: (...values) => transforms.push(values), measureText: value => ({ width: value.length * 10 }),
    fillText: (value, x, y) => text.set(value, [x, y]),
    drawImage: (image, ...bounds) => {
      if (bounds.length === 8) crops.push(bounds);
      else art.set(new URL(image.src).pathname, bounds);
    },
    fillRect: (...bounds) => fills.push([ctx.fillStyle, ...bounds]),
  };
  const { crc32 } = require('node:zlib');
  const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6lQAAAAASUVORK5CYII=', 'base64');
  const originalDensity = Buffer.alloc(21);
  originalDensity.writeUInt32BE(9);
  originalDensity.write('pHYs', 4);
  originalDensity.writeUInt32BE(3780, 8);
  originalDensity.writeUInt32BE(3780, 12);
  originalDensity[16] = 1;
  originalDensity.writeUInt32BE(crc32(originalDensity.subarray(4, 17)), 17);
  const original = new Blob([tinyPng.subarray(0, 33), originalDensity, tinyPng.subarray(33)], { type: 'image/png' });
  const canvas = { getContext: () => ctx, toBlob: done => done(original) };
  const link = { click: noop, remove: noop };
  const baseURI = 'https://example.test/';
  const c = vm.createContext({
    window: {}, Blob, URL, location: new URL(baseURI), setTimeout: noop,
    Image: class {
      decode() {
        const sizes = { '/portrait.png': [484, 604], '/front.jpg': [470, 740], '/back.jpg': [482, 745], '/spread.jpg': [964, 745] };
        [this.naturalWidth, this.naturalHeight] = sizes[new URL(this.src).pathname] || [250, 250];
      }
    },
    document: { baseURI, createElement: tag => tag === 'canvas' ? canvas : link, body: { append: noop } },
  });
  let printed;
  c.URL = class extends URL { static createObjectURL(blob) { printed = blob; return 'blob:png'; } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../technology/loadout-image.js'), 'utf8'), c);
  await c.window.ATO_LOADOUT_IMAGE.download({
    title: '配装', hero: { src: 'portrait.png', name: '英雄',
      skills: loadoutSkillLabels(['勇气 3', '智慧 2', '意志 4', '耐力 0', '狡黠 0', '力量 0'], 'icons/'),
      notes: '第一行\n第二行' },
    groups: [[{ front: 'one.jpg' }, { front: 'two.jpg' }, { front: 'front.jpg', back: 'back.jpg' }],
      [], [{ front: 'side.jpg', back: 'side-back.jpg' }, { front: 'spread.jpg', spread: true }],
      [{ front: 'second-side.jpg' }]],
  });
  assert.equal(link.download, '配装.png');
  assert.equal(printed.type, 'image/png');
  const saved = Buffer.from(await printed.arrayBuffer());
  const density = saved.readUInt32BE(41);
  assert.equal(density, Math.round(350 / 0.0254));
  assert.equal(saved.toString('ascii', 37, 41), 'pHYs');
  assert.equal(saved.readUInt32BE(45), density);
  assert.equal(saved[49], 1);
  assert.equal(saved.readUInt32BE(50), crc32(saved.subarray(37, 50)));
  assert.deepEqual(saved.subarray(54), tinyPng.subarray(33));
  const [scaleX, scaleY] = transforms[0];
  assert.equal(scaleX, scaleY);
  assert.equal(canvas.width, Math.round(fills[0][3] * scaleX));
  assert.equal(canvas.height, Math.round(fills[0][4] * scaleY));
  const physicalSize = art.get('/front.jpg').slice(2).map(pixels => pixels * scaleX / density * 1000);
  assert.deepEqual(physicalSize.map(mm => Number(mm.toFixed(6))), [41, 63]);
  assert.equal(ctx.imageSmoothingQuality, 'high');
  const [heroX, heroY, heroWidth, heroHeight] = art.get('/portrait.png');
  assert.ok(Math.abs(heroWidth / heroHeight - 484 / 604) < 0.0001);
  assert.ok(text.get('英雄')[1] > heroY + heroHeight);
  assert.equal(text.get('英雄')[0], heroX + heroWidth / 2);
  assert.ok(text.get('勇气 3')[1] > text.get('英雄')[1]);
  assert.equal(text.get('耐力 0')[0], text.get('勇气 3')[0]);
  assert.ok(text.get('耐力 0')[1] > text.get('勇气 3')[1]);
  for (const { label, icon } of loadoutSkillLabels(['勇气 3', '智慧 2', '意志 4', '耐力 0', '狡黠 0', '力量 0'], '/icons/')) {
    const [iconX, iconY, iconWidth, iconHeight] = art.get(icon);
    assert.equal(text.get(label)[0], iconX + iconWidth + 3);
    assert.equal(iconY, text.get(label)[1] - 4);
    assert.equal(iconWidth, 21);
    assert.equal(iconHeight, 21);
    assert.ok(iconY + iconHeight < text.get('第一行')[1]);
  }
  assert.ok(text.get('力量 0')[1] < text.get('第一行')[1]);
  assert.equal(text.get('第一行')[1], art.get('/back.jpg')[1] + 8);
  assert.equal(text.get('第二行')[0], text.get('第一行')[0]);
  assert.equal(art.get('/front.jpg')[0], art.get('/back.jpg')[0]);
  assert.equal(art.get('/side.jpg')[0], art.get('/side-back.jpg')[0]);
  assert.equal(art.get('/two.jpg')[1], art.get('/back.jpg')[1]);
  assert.ok(art.get('/two.jpg')[0] > text.get('第一行')[0]);
  for (const name of ['one', 'two', 'front', 'back', 'side', 'side-back']) {
    assert.deepEqual(art.get(`/${name}.jpg`).slice(2), art.get('/front.jpg').slice(2));
  }
  assert.equal(crops.length, 2);
  assert.deepEqual(crops[0].slice(0, 4), [0, 0, 482, 745]);
  assert.deepEqual(crops[1].slice(0, 4), [482, 0, 482, 745]);
  assert.equal(crops[0][4], crops[1][4]);
  assert.ok(crops[0][5] < crops[1][5]);
  assert.deepEqual(crops.map(crop => crop.slice(6)), [art.get('/front.jpg').slice(2), art.get('/front.jpg').slice(2)]);
  assert.equal(fills.length, 3);
  assert.deepEqual(fills[0].slice(0, 3), ['#fff', 0, 0]);
  assert.equal(fills[1][1], (art.get('/front.jpg')[0] + 180 + art.get('/side.jpg')[0]) / 2 - 1);
  assert.equal(fills[2][1], (crops[0][4] + 180 + art.get('/second-side.jpg')[0]) / 2 - 1);
  assert.deepEqual(fills[1].slice(2), fills[2].slice(2));

  await c.window.ATO_LOADOUT_IMAGE.download({ title: '反击/守城', groups: [Array.from({ length: 24 }, () => ({ front: 'front.jpg' }))] });
  assert.equal(link.download, '反击_守城.png');
  assert.equal(canvas.width, 4096);
  const wideDensity = Buffer.from(await printed.arrayBuffer()).readUInt32BE(41);
  assert.ok(wideDensity < density);
  const wideSize = art.get('/front.jpg').slice(2).map(pixels => pixels * transforms.at(-1)[0] / wideDensity * 1000);
  assert.deepEqual(wideSize.map(mm => Number(mm.toFixed(6))), [41, 63]);
});
