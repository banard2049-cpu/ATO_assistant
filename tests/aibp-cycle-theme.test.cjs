const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../aibp/cycle-theme.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../aibp/index.html'), 'utf8');

function setup(search = '') {
  const icons = [];
  let onMessage;
  const context = {
    document: { body: { dataset: {} }, querySelector: () => ({}) },
    window: { location: { search }, ATO_CYCLE_SYMBOLS: { prependModuleLogo: (_target, logo) => icons.push(logo) } },
    URLSearchParams,
    BroadcastChannel: class {
      constructor(name) { assert.equal(name, 'ato-dashboard-cycle-v1'); }
      addEventListener(type, handler) { assert.equal(type, 'message'); onMessage = handler; }
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { context, icons, message: data => onMessage({ data }) };
}

test('direct links use the requested cycle before campaign loading', () => {
  const { context, icons } = setup('?cycle=c5');
  assert.equal(context.document.body.dataset.cycle, 'c5');
  assert.equal(icons.at(-1), 'evolution');
  assert.equal(setup('?cycle=invalid').context.document.body.dataset.cycle, 'c1');
});

test('dashboard notifications update the color theme but keep the fixed module logo', () => {
  const { context, icons, message } = setup();
  for (const cycleId of ['c2', 'c3', 'c4', 'c5']) {
    message({ type: 'active-cycle-changed', cycleId });
    assert.equal(context.document.body.dataset.cycle, cycleId);
    assert.equal(icons.at(-1), 'evolution');
  }
  message({ type: 'other', cycleId: 'c1' });
  message({ type: 'active-cycle-changed', cycleId: 'invalid' });
  assert.equal(context.document.body.dataset.cycle, 'c5');
});

function campaignSetup() {
  const { context } = setup('?cycle=c1');
  const reminders = [...html.matchAll(/class="battle-terrain-reminder" data-term-scope="survey-record"/g)].map(() => ({
    hidden: true, children: [], dataset: {},
    replaceChildren() { this.children = []; },
    append(...items) { this.children.push(...items); },
  }));
  context.document.querySelectorAll = selector => selector === '.battle-terrain-reminder' ? reminders : [];
  context.document.createElement = tagName => ({ tagName });
  Object.assign(context, {
    syncHeliosAccess() {}, dashboardMapFactions: () => ({}),
    recordStateFromCampaign: () => ({}), renderMapFactionStatus() {},
  });
  const dashboard = html.match(/    function activeDashboardCycleFromCampaign\(campaign\) \{[\s\S]*?\n    \}/)[0];
  const terrain = html.match(/    function renderBattleTerrainReminder\(pending\) \{[\s\S]*?\n    \}/)[0];
  const apply = html.match(/    function applyCampaignMapFactionState\(campaign, user\) \{[\s\S]*?\n    \}/)[0];
  vm.runInContext(`let heliosAccountId; let campaignMapFactionState; ${dashboard}\n${terrain}\n${apply}`, context);
  context.campaign = { sections: { dashboard: { activeProfileId: 'current', profiles: {
    old: { activeCycleId: 'c2' }, current: { activeCycleId: 'c4', cycles: { c4: { state: {} } } },
  } } } };
  return { context, reminders };
}

test('campaign refresh uses the active dashboard profile, overriding stale URLs', () => {
  const { context } = campaignSetup();
  vm.runInContext('applyCampaignMapFactionState(campaign, {});', context);
  assert.equal(context.document.body.dataset.cycle, 'c4');
  vm.runInContext('applyCampaignMapFactionState(null, {});', context);
  assert.equal(context.document.body.dataset.cycle, 'c4');
});

test('both AIBP reminders follow pending terrain without consuming it or retaining the previous profile', () => {
  const { context, reminders } = campaignSetup();
  assert.equal(reminders.length, 2);
  const dashboard = context.campaign.sections.dashboard;
  const state = dashboard.profiles.current.cycles.c4.state;
  const pending = Object.freeze({ terrain: ' Cyclops Trap (Outer 3) ', hub: 'Consider the Ant', source: '7-8 · Arms Factory' });
  state.nextBattleTerrain = pending;
  const refresh = () => context.applyCampaignMapFactionState(context.campaign, {});
  refresh();
  refresh();
  assert.equal(state.nextBattleTerrain, pending);
  for (const reminder of reminders) {
    assert.equal(reminder.hidden, false);
    assert.deepEqual(reminder.children.map(child => child.textContent),
      ['下次定时战斗额外地形', 'Cyclops Trap (Outer 3)', 'Consider the Ant · 7-8 · Arms Factory']);
  }
  dashboard.activeProfileId = 'old';
  refresh();
  assert.ok(reminders.every(item => item.hidden && !item.children.length));
  dashboard.activeProfileId = 'current';
  state.nextBattleTerrain = { terrain: 'Giant Shell (Inner 3)' };
  refresh();
  assert.ok(reminders.every(item => !item.hidden && item.children.length === 2));
  for (const value of [null, { terrain: '  ' }]) {
    state.nextBattleTerrain = value;
    refresh();
    assert.ok(reminders.every(item => item.hidden && !item.children.length));
  }
});

test('a settlement arriving during dashboard refresh clears both reminders and theatre ignores it', async () => {
  const { context, reminders } = campaignSetup();
  const state = context.campaign.sections.dashboard.profiles.current.cycles.c4.state;
  state.nextBattleTerrain = { terrain: 'Giant Shell (Inner 3)' };
  let reads = 0;
  context.fetch = async () => {
    reads++;
    const campaign = structuredClone(context.campaign);
    return { ok: true, json: async () => ({ campaign }) };
  };
  context.recordStorageUrl = 'campaign';
  context.theatreRequest = null;
  const refresh = html.match(/    async function refreshCampaignMapFactionState\(\) \{[\s\S]*?\n    \}/)[0];
  vm.runInContext(`let campaignMapFactionRefreshInFlight = false, campaignMapFactionRefreshPending = false; ${refresh}`, context);
  const loading = context.refreshCampaignMapFactionState();
  state.nextBattleTerrain = null;
  await context.refreshCampaignMapFactionState();
  await loading;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 2);
  assert.ok(reminders.every(item => item.hidden));
  context.theatreRequest = { valid: true };
  await context.refreshCampaignMapFactionState();
  assert.equal(reads, 2);
});
