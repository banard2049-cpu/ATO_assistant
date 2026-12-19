const storageKey = "ato-map-state-v2";
const dashboardStorageKey = "ato-campaign-dashboard-profiles-v1";
const campaignStorageUrl = "../api/campaign-state.php";
const campaignDashboardUrl = `${campaignStorageUrl}?section=dashboard`;
const mapData = window.ATO_MAP_DATA || { cycles: [] };
const mapTagData = window.ATO_MAP_TILE_TAGS || { tagDefinitions: [], tiles: {} };
const secondScreenMode = new URLSearchParams(window.location.search).get("second") === "1";
const cycleIds = mapData.cycles.map((cycle) => cycle.id);
const c1AlternateTileAssets = Object.fromEntries(
  ["009", "013", "014", "018", "022", "023", "035"].map((id) => [id, {
    front: `./images/c1-tile-${id}-alt-front.jpg`,
    back: `./images/c1-tile-${id}-alt-back.jpg`,
  }]),
);
const edgeDirections = ["up", "right", "down", "left"];
const edgeDirectionLabels = {
  up: "上",
  right: "右",
  down: "下",
  left: "左",
};
const tokenAssets = [
  { id: "mark_explored", label: "标记已探索" },
  { id: "AG", label: "AG进入", path: "./tokens/argo.png", unique: true },
  { id: "AD", label: "AD", path: "./tokens/adversary.png", unique: true },
  { id: "c11", label: "C11", path: "./tokens/c11.jpg", group: "c1", cycles: ["c1"], square: true },
  { id: "c12", label: "C12", path: "./tokens/c12.jpg", group: "c1", cycles: ["c1"], square: true },
  { id: "c13", label: "C13", path: "./tokens/c13.jpg", group: "c1", cycles: ["c1"], square: true },
  { id: "ENGIN", label: "ENGIN", path: "./tokens/engine_nymph.png" },
  { id: "hs", label: "HS", path: "./tokens/hemolia_scout.png", unique: true },
  { id: "last_city", label: "Last City", path: "./tokens/last_visited_city.png", unique: true },
  { id: "night_nymph", label: "Night Nymph", path: "./tokens/night_nymph.png", cycles: ["c3", "c4", "c5"] },
  { id: "last_oasis", label: "最后到访的绿洲", path: "./tokens/last_visited_oasis.png", group: "c4", cycles: ["c4"], unique: true },
  { id: "c4_city_of_squalor", label: "City of Squalor", path: "./tokens/c4_city_of_squalor.png", group: "c4", cycles: ["c4"], square: true },
  { id: "c4_city_of_splendor", label: "City of Splendor", path: "./tokens/c4_city_of_splendor.jpg", group: "c4", cycles: ["c4"], square: true, unique: true },
  { id: "c4_cloud_ship", label: "埃米尔云船 (Emir’s Cloud Ship)", path: "./tokens/c4_cloud_ship.png", group: "c4", cycles: ["c4"], square: true, unique: true },
  { id: "c4_hanging_gardens", label: "Hanging Gardens", path: "./tokens/c4_hanging_gardens.jpg", group: "c4", cycles: ["c4"], square: true, unique: true },
  {
    id: "sandstorm",
    label: "沙尘暴",
    path: "./tokens/sandstorm.jpg",
    group: "c4",
    cycles: ["c4"],
    edge: true,
  },
  {
    id: "last_silver_ruin",
    label: "最后到访的白银遗迹",
    path: "./tokens/silver_remnant.png",
    group: "c5",
    cycles: ["c5"],
    unique: true,
  },
  { id: "c5_atlantean_capital", label: "Atlantean Capital", path: "./tokens/c5_atlantean_capital.png", group: "c5", cycles: ["c5"], square: true },
  { id: "c5_black_beak", label: "Black Beak", path: "./tokens/c5_black_beak.png", group: "c5", cycles: ["c5"], unique: true },
  { id: "c5_last_visited_underwater_city", label: "最后到访的水下城市", path: "./tokens/c5_last_visited_underwater_city.png", group: "c5", cycles: ["c5"], unique: true },
  { id: "c5_nemesis", label: "Nemesis", path: "./tokens/c5_nemesis.png", group: "c5", cycles: ["c5"], unique: true },
  { id: "c5_ae_siren", label: "Ae-Siren", path: "./tokens/c5_ae_siren.png", group: "c5", cycles: ["c5"], unique: true },
  { id: "c5_ruin", label: "Ruin", path: "./tokens/c5_ruin.png", group: "c5", cycles: ["c5"], square: true },
  { id: "taitan", label: "Taitan", path: "./tokens/reward_token_3.png", group: "odyssey" },
  { id: "staff", label: "Staff", path: "./tokens/reward_token_2.png", group: "odyssey" },
  { id: "body", label: "Body", path: "./tokens/reward_token_1.png", group: "odyssey" },
  { id: "knowledge", label: "Knowledge", path: "./tokens/reward_token_4.png", group: "odyssey" },
  { id: "rr", label: "RR", path: "./tokens/reward_token_6.png", group: "odyssey" },
  { id: "dof", label: "DOF", path: "./tokens/reward_token_5.png", group: "odyssey" },
  { id: "end", label: "End", path: "./tokens/end.png", group: "odyssey" },
  {
    id: "token_2",
    label: "AA",
    path: "./tokens/adrianes_anchor.png",
    cycles: ["c3"],
    square: true,
    unique: true,
  },
];
const tokenAssetById = Object.fromEntries(tokenAssets.map((token) => [token.id, token]));
const tokenMenuGroups = [
  { id: "c1", label: "Cycle I", shortLabel: "C1" },
  { id: "c4", label: "Cycle IV", shortLabel: "C4" },
  { id: "c5", label: "Cycle V", shortLabel: "C5" },
  { id: "odyssey", label: "Odyssey", shortLabel: "OO", actions: [{ id: "odyssey_supplies", label: "Auto" }] },
];
const odysseySupplyTokenIds = ["body", "staff", "taitan", "knowledge", "dof", "rr"];
const odysseySupplyPool = [
  ...Array(3).fill("body"),
  ...Array(4).fill("staff"),
  ...Array(6).fill("taitan"),
  ...Array(2).fill("knowledge"),
  "dof",
  "rr",
];
const adventureTileTagIds = ["central_adventure", "rr_adventure", "adventure", "city"];
const alwaysVisibleStartTileIds = {
  c1: ["T00", "027"],
  c2: ["078"],
  c3: ["010"],
  c4: ["029", "052", "074"],
  c5: ["047"],
};
// 「虽然是城市（带 city 标签），但按规则永远不会成为『最后到访的城市』」的格子：
// 离开这些格子时不移动 last_city 标记。c1 的 027 开局就在场上（见上），它是城市，
// 但不会成为最后到访的城市 —— 所以它不进 `isLastVisitedCityTile`。
const lastCityExcludedTileIds = {
  c1: ["027"],
};
const adversaryBattleByCycle = {
  c1: {
    book: "c1",
    chapter: "battle",
    encounter: "赫尔墨斯追踪者战斗-pursuer-battle",
    entry: "赫尔墨斯追踪者战斗-pursuer-battle",
  },
  c2: {
    book: "c2",
    chapter: "battle",
    encounter: "重担之战-burden-battle",
    entry: "重担之战-burden-battle",
  },
  c3: {
    // 循环 3 的宿敌战斗读的仍是 C2 故事书里的重担之战，不是笔误。
    book: "c2",
    chapter: "battle",
    encounter: "重担之战-burden-battle",
    entry: "重担之战-burden-battle",
  },
  c4: {
    book: "c4",
    chapter: "battle",
    encounter: "收割旋风之战-reap-the-whirlwind-battle",
    entry: "收割旋风之战-reap-the-whirlwind-battle",
  },
  c5: {
    book: "c5",
    chapter: "battle",
    encounter: "the-devil-himself-battle-the-devil-himself-battle",
    entry: "the-devil-himself-battle",
  },
};

if ("scrollRestoration" in window.history) {
  window.history.scrollRestoration = "manual";
}

const elements = {
  secondScreenMapModeLabel: document.querySelector("#secondScreenMapModeLabel"),
  secondScreenMapModeToggle: document.querySelector("#secondScreenMapModeToggle"),
  cycleTabs: document.querySelector("#cycleTabs"),
  currentTileSelect: document.querySelector("#currentTileSelect"),
  campaignSaveStatus: document.querySelector("#campaignSaveStatus"),
  searchInput: document.querySelector("#searchInput"),
  searchTileButton: document.querySelector("#searchTileButton"),
  mapZoomInput: document.querySelector("#mapZoomInput"),
  mapZoomValue: document.querySelector("#mapZoomValue"),
  showBackToggle: document.querySelector("#showBackToggle"),
  hideUnknownToggle: document.querySelector("#hideUnknownToggle"),
  showAdjacencyToggle: document.querySelector("#showAdjacencyToggle"),
  showGridToggle: document.querySelector("#showGridToggle"),
  showArtworkIcons: document.querySelector("#showArtworkIcons"),
  cycleTitle: document.querySelector("#cycleTitle"),
  cycleMeta: document.querySelector("#cycleMeta"),
  markCurrentButton: document.querySelector("#markCurrentButton"),
  clearCycleButton: document.querySelector("#clearCycleButton"),
  tokenPalette: document.querySelector("#tokenPalette"),
  edgeDirectionControl: document.querySelector("#edgeDirectionControl"),
  edgeDirectionButtons: [...document.querySelectorAll("[data-edge-direction]")],
  scoutCount: document.querySelector("#scoutCount"),
  hsProduceButton: document.querySelector("#hsProduceButton"),
  hsRecallButton: document.querySelector("#hsRecallButton"),
  hsDestroyButton: document.querySelector("#hsDestroyButton"),
  adSpawnButton: document.querySelector("#adSpawnButton"),
  adMoveButton: document.querySelector("#adMoveButton"),
  titanXTrack: document.querySelector("#titanXTrack"),
  titanXTrackSpaces: document.querySelector("#titanXTrackSpaces"),
  titanXRetreatButton: document.querySelector("#titanXRetreatButton"),
  titanXTrackStatus: document.querySelector("#titanXTrackStatus"),
  revealTileButton: document.querySelector("#revealTileButton"),
  revealUnderwaterTileButton: document.querySelector("#revealUnderwaterTileButton"),
  revealSurfaceTileButton: document.querySelector("#revealSurfaceTileButton"),
  undoButton: document.querySelector("#undoButton"),
  saveReturnButton: document.querySelector("#saveReturnButton"),
  headerSaveReturnButton: document.querySelector("#headerSaveReturnButton"),
  openTagEditorButton: document.querySelector("#openTagEditorButton"),
  tileGridViewport: document.querySelector(".tile-grid-viewport"),
  tileGrid: document.querySelector("#tileGrid"),
  tileNoteDialog: document.querySelector("#tileNoteDialog"),
  tileNoteTitle: document.querySelector("#tileNoteTitle"),
  tileNoteInput: document.querySelector("#tileNoteInput"),
  saveNoteButton: document.querySelector("#saveNoteButton"),
  deleteNoteButton: document.querySelector("#deleteNoteButton"),
  closeNoteButton: document.querySelector("#closeNoteButton"),
  cloudChasePanel: document.querySelector("#cloudChasePanel"),
  cloudChaseStatus: document.querySelector("#cloudChaseStatus"),
  cloudChaseBody: document.querySelector("#cloudChaseBody"),
  cloudChasePreviewDialog: document.querySelector("#cloudChasePreviewDialog"),
  cloudChasePreviewTitle: document.querySelector("#cloudChasePreviewTitle"),
  cloudChasePreviewImage: document.querySelector("#cloudChasePreviewImage"),
  cloudChasePreviewText: document.querySelector("#cloudChasePreviewText"),
  cloudChasePreviewFlip: document.querySelector("#cloudChasePreviewFlip"),
  cloudChasePreviewClose: document.querySelector("#cloudChasePreviewClose"),
};

let state = loadState();
const campaignSession = window.ATO_CAMPAIGN_SESSION.create();
let campaignStorageAvailable = false;
let campaignUserId = "default";
// Dashboard day per cycle, read from the campaign's dashboard section. A tile
// revealed on day N only counts as explored for the story-step technology
// reminders from day N+1 (the app's `explored` flag itself still flips on
// reveal so the map can show the face and count).
let campaignDays = {};
let campaignSaveTimer = null;
let campaignSaveInFlight = false;
let campaignSavePending = false;
let campaignSaveQueuedBeforeReady = false;
let campaignReconnectTimer = null;
let campaignReconnectInFlight = false;
let campaignReconnectDelay = 2000;
let mapSectionRevision = 0;
let dashboardSectionRevision = 0;
const scoutMapSyncChannel = !secondScreenMode && typeof BroadcastChannel === "function" ? new BroadcastChannel("ato-map-sync-v1") : null;
// "保存并返回" tells an already-open console to re-read the dashboard section in
// place instead of reloading the whole page (scripts, auth, render) just to apply
// the map snapshot.
const dashboardSyncChannel = !secondScreenMode && typeof BroadcastChannel === "function" ? new BroadcastChannel("ato-dashboard-sync-v1") : null;
let scoutRebuildByCycle = {};
let scoutMapRefreshBusy = false;
let scoutMapRefreshPending = false;
// The profile the in-memory map state belongs to. Saves always target this
// profile, so another page switching the active profile cannot redirect this
// page's edits into a different campaign.
let mapStateProfileId = "default";
let mapStateLoadedFromServer = false;
let mapSaveConflict = false;
// Last state confirmed by the server, used as the merge base when the server
// rejects a save because someone else wrote the section first.
let mapStateBaseline = cloneValue(state);
let pendingAdversarySpawnCandidates = new Set();
let editingNoteTileId = "";
let tileClickTimer = 0;
let undoStack = [];
let pendingMapUndo = null;
const maxUndoSteps = 40;
let shouldFocusArgoAfterRender = true;
let focusArgoAttempts = 0;
let argoFocusGeneration = 0;
let secondScreenManualScroll = false;
// C4 STORY 2B 云端追逐：牌堆本体仍然存在主控台的 C4 线索里（主控台只读展示），
// 但组牌堆／展示／选牌／云船移动都在地图页做，所以这里缓存一份主控台数据。
const CLOUD_CHASE_GROUP_ID = "c4-20";
const cloudChaseUi = {
  deck: null,
  dashboardCycle: null,
  loaded: false,
  notice: "",
  tone: "ok",
  busy: false,
  preview: { code: "", side: "front" },
};

function isPlainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function cloneValue(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function deepEqualValue(left, right) {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => deepEqualValue(item, right[index]));
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = Object.keys(left);
    if (leftKeys.length !== Object.keys(right).length) return false;
    return leftKeys.every((key) => Object.hasOwn(right, key) && deepEqualValue(left[key], right[key]));
  }
  return false;
}

// Three-way merge used when the server already changed a section we are saving.
// The local edit wins where the other writer left the value alone, the server
// value wins where this page left it alone, and values both sides changed
// differently are reported instead of being overwritten silently.
function mergeValues(base, local, remote, conflicts, path) {
  if (deepEqualValue(local, base)) return cloneValue(remote);
  if (deepEqualValue(remote, base)) return cloneValue(local);
  if (deepEqualValue(local, remote)) return cloneValue(local);
  if (isPlainObject(local) && isPlainObject(remote)) {
    const baseObject = isPlainObject(base) ? base : {};
    const merged = {};
    const keys = new Set([...Object.keys(baseObject), ...Object.keys(local), ...Object.keys(remote)]);
    keys.forEach((key) => {
      merged[key] = mergeValues(baseObject[key], local[key], remote[key], conflicts, `${path}.${key}`);
    });
    Object.keys(merged).forEach((key) => {
      if (merged[key] === undefined) delete merged[key];
    });
    return merged;
  }
  conflicts.push(path);
  return cloneValue(local);
}

function mergeMapStates(base, local, remote) {
  const conflicts = [];
  const merged = mergeValues(isPlainObject(base) ? base : {}, local, remote, conflicts, "state");
  // The tile buckets can merge cleanly while two writers independently move
  // the same unique marker. Detect the whole-location conflict before
  // normalization would silently choose one of the resulting placements.
  for (const cycleId of Object.keys(merged?.cycles || {})) {
    const baseMarkers = base?.cycles?.[cycleId]?.tokens?.markers;
    const localMarkers = local?.cycles?.[cycleId]?.tokens?.markers;
    const remoteMarkers = remote?.cycles?.[cycleId]?.tokens?.markers;
    if (deepEqualValue(baseMarkers, localMarkers) || deepEqualValue(baseMarkers, remoteMarkers)
      || deepEqualValue(localMarkers, remoteMarkers)) continue;
    for (const { id, unique } of tokenAssets) {
      if (!unique) continue;
      const baseTile = findMapMarkerTile(baseMarkers, id);
      const localTile = findMapMarkerTile(localMarkers, id);
      const remoteTile = findMapMarkerTile(remoteMarkers, id);
      if (baseTile !== localTile && baseTile !== remoteTile && localTile !== remoteTile) {
        conflicts.push("state.cycles." + cycleId + ".tokens.markers." + id);
      }
    }
  }
  return { merged, conflicts };
}

function noteMapMergeConflict(conflicts) {
  console.warn("地图存档冲突：以下内容被其他页面同时改动，本页未覆盖服务端版本", conflicts);
}

function captureMapUndoState() {
  return {
    state: cloneValue(state),
    pendingAdversarySpawnCandidates: [...pendingAdversarySpawnCandidates],
  };
}

function pushUndo() {
  pendingMapUndo = captureMapUndoState();
}

function finishMapUndo() {
  if (!pendingMapUndo) return null;
  const before = pendingMapUndo;
  pendingMapUndo = null;
  const after = captureMapUndoState();
  if (deepEqualValue(before, after)) return null;
  const snapshot = { before, after };
  undoStack.push(snapshot);
  if (undoStack.length > maxUndoSteps) undoStack.shift();
  renderUndoControl();
  return snapshot;
}

// A unique marker is one location even though the save stores it per tile.
// Undoing an old move must not recreate that marker beside its newer location.
function findMapMarkerTile(markers, id) {
  return Object.keys(markers || {}).find((tile) => markers[tile]?.[id]);
}

function preserveMovedUniqueMarkers(after, current, restored) {
  for (const { id, unique } of tokenAssets) {
    if (!unique) continue;
    const currentTile = findMapMarkerTile(current, id);
    if (currentTile === findMapMarkerTile(after, id)) continue;
    for (const [tile, markers] of Object.entries(restored)) {
      if (tile === currentTile || !markers[id]) continue;
      delete markers[id];
      if (!Object.keys(markers).length) delete restored[tile];
    }
  }
}

function reverseMapUndo(before, after, current, path = []) {
  if (deepEqualValue(before, after)) return cloneValue(current);
  if (deepEqualValue(after, current)) return cloneValue(before);
  const tileTokenPath = path[0] === "cycles" && path[2] === "tokens";
  if (tileTokenPath && path[3] === "edgeMarkers" && path.length === 6 && Array.isArray(current)) {
    const oldDirections = before || [];
    const changedDirections = after || [];
    const restored = current.filter((direction) => oldDirections.includes(direction) || !changedDirections.includes(direction));
    restored.push(...oldDirections.filter((direction) => !changedDirections.includes(direction) && !restored.includes(direction)));
    return restored.length ? restored : undefined;
  }
  if (isPlainObject(current) && (before === undefined || isPlainObject(before)) && (after === undefined || isPlainObject(after))) {
    // Sparse tile records can be inserted or removed by either writer. Reverse
    // their changed keys so a sibling added to the same tile survives.
    const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {}), ...Object.keys(current)]);
    const entries = [...keys].map((key) => [key, reverseMapUndo(before?.[key], after?.[key], current[key], [...path, key])]);
    const restored = Object.fromEntries(entries.filter(([, value]) => value !== undefined));
    if (tileTokenPath && path[3] === "markers" && path.length === 4) preserveMovedUniqueMarkers(after, current, restored);
    return Object.keys(restored).length || before !== undefined ? restored : undefined;
  }
  // Current and recorded values differ at this field. Keep the newer edit.
  return cloneValue(current);
}

function undoLastChange() {
  const snapshot = undoStack.pop();
  if (!snapshot) return;
  snapshot.undone = true;
  const restored = reverseMapUndo(snapshot.before.state, snapshot.after.state, state);
  const candidates = reverseMapUndo(snapshot.before.pendingAdversarySpawnCandidates,
    snapshot.after.pendingAdversarySpawnCandidates, [...pendingAdversarySpawnCandidates]);
  pendingAdversarySpawnCandidates = new Set(candidates);
  if (!deepEqualValue(state, restored)) {
    state = restored;
    saveState();
  }
  render();
}

function renderUndoControl() {
  if (elements.undoButton) elements.undoButton.disabled = undoStack.length === 0;
}

function defaultCycleState() {
  return {
    currentTile: "",
    latestRevealedTile: "",
    explored: {},
    exploredDays: {},
    previewRevealed: {},
    tileNotes: {},
    tileVariants: {},
    titanXTrackPosition: null,
    cloudChase: {
      version: 1,
      deckId: "",
      placements: {},
      consumedCodes: [],
      resolved: [],
    },
    tokens: {
      AG: "",
      AD: "",
      hsCount: 0,
      markers: {},
      edgeMarkers: {},
    },
  };
}

function createDefaultState() {
  const requestedCycle = new URLSearchParams(window.location.search).get("cycle");
  const activeCycleId = cycleIds.includes(requestedCycle) ? requestedCycle : cycleIds[0] || "c1";
  return {
    activeCycleId,
    showBack: false,
    hideUnknown: true,
    showAdjacency: false,
    showGrid: false,
    mapZoom: 100,
    selectedToken: "AG",
    selectedEdgeDirection: "up",
    query: "",
    cycles: Object.fromEntries(cycleIds.map((id) => [id, defaultCycleState()])),
  };
}

function loadState() {
  return createDefaultState();
}

function normalizeState(saved) {
  const defaults = createDefaultState();
  if (!isPlainObject(saved)) return defaults;
  const cycles = { ...defaults.cycles };
  cycleIds.forEach((id) => {
    cycles[id] = {
      ...defaultCycleState(),
      ...(saved.cycles?.[id] || {}),
      explored: isPlainObject(saved.cycles?.[id]?.explored)
        ? saved.cycles[id].explored
        : {},
      exploredDays: isPlainObject(saved.cycles?.[id]?.exploredDays)
        ? saved.cycles[id].exploredDays
        : {},
      previewRevealed: isPlainObject(saved.cycles?.[id]?.previewRevealed)
        ? saved.cycles[id].previewRevealed
        : {},
      explorationEntries: isPlainObject(saved.cycles?.[id]?.explorationEntries)
        ? saved.cycles[id].explorationEntries
        : {},
      tileNotes: isPlainObject(saved.cycles?.[id]?.tileNotes)
        ? saved.cycles[id].tileNotes
        : {},
      tileVariants: isPlainObject(saved.cycles?.[id]?.tileVariants)
        ? saved.cycles[id].tileVariants
        : {},
      titanXTrackPosition: normalizeTitanXTrackPosition(
        saved.cycles?.[id]?.titanXTrackPosition,
        id === "c5" && Boolean(saved.cycles?.[id]?.tokens?.AD),
      ),
      cloudChase: globalThis.ATO_C4_CLOUD_CHASE?.normalizeState(saved.cycles?.[id]?.cloudChase)
        || defaultCycleState().cloudChase,
      tokens: normalizeTokens(saved.cycles?.[id]),
    };
  });

  const requestedCycle = new URLSearchParams(window.location.search).get("cycle");
  const activeCycleId = cycleIds.includes(requestedCycle)
    ? requestedCycle
    : (cycleIds.includes(saved.activeCycleId) ? saved.activeCycleId : defaults.activeCycleId);

  // Match the ship location and marker that renderControls/renderTokenPalette
  // display, so their legacy-data repairs cannot look like concurrent edits.
  const cycleState = cycles[activeCycleId];
  const argo = argoTileId(cycleState);
  const validArgo = mapData.cycles.find((cycle) => cycle.id === activeCycleId)?.tiles.some((tile) => tile.id === argo);
  cycleState.currentTile = validArgo ? argo : "";
  cycleState.tokens.AG = cycleState.currentTile;

  return {
    ...defaults,
    ...saved,
    activeCycleId,
    cycles,
    showBack: Boolean(saved.showBack),
    hideUnknown: saved.hideUnknown == null ? defaults.hideUnknown : Boolean(saved.hideUnknown),
    showAdjacency: Boolean(saved.showAdjacency),
    showGrid: Boolean(saved.showGrid),
    mapZoom: normalizeMapZoom(saved.mapZoom),
    selectedToken: tokenAvailableInCycle(tokenAssetById[saved.selectedToken], activeCycleId) ? saved.selectedToken : "AG",
    selectedEdgeDirection: edgeDirections.includes(saved.selectedEdgeDirection)
      ? saved.selectedEdgeDirection
      : "up",
    query: saved.query || "",
  };
}

function normalizeTitanXTrackPosition(value, hasLegacyAdversary = false) {
  if (value === undefined && hasLegacyAdversary) return 7;
  if (value === null || value === undefined || value === "") return null;
  const position = Number(value);
  return Number.isInteger(position) && position >= 1 && position <= 7 ? position : null;
}

function normalizeTokens(cycleState = {}) {
  const tokens = cycleState.tokens || {};
  const markers = normalizeMarkers(tokens.markers);
  const edgeMarkers = normalizeEdgeMarkers(tokens.edgeMarkers);
  const scoutPlaced = Object.values(markers).some((tileMarkers) => tileMarkers?.hs);
  const hsCount = Math.max(0, Math.floor(Number(tokens.hsCount ?? cycleState.hsCount ?? (scoutPlaced ? 1 : 0))));
  return {
    AG: tokens.AG || cycleState.currentTile || "",
    AD: tokens.AD || "",
    hsCount: Math.max(hsCount, scoutPlaced ? 1 : 0),
    markers,
    edgeMarkers,
  };
}

function normalizeEdgeMarkers(edgeMarkers = {}) {
  if (!isPlainObject(edgeMarkers)) return {};
  const normalized = {};
  Object.entries(edgeMarkers).forEach(([tileId, tileMarkers]) => {
    if (!isPlainObject(tileMarkers)) return;
    Object.entries(tileMarkers).forEach(([tokenId, savedDirections]) => {
      const token = tokenAssetById[tokenId];
      if (!token?.edge) return;
      const directions = [...new Set(
        (Array.isArray(savedDirections) ? savedDirections : [savedDirections])
          .filter((direction) => edgeDirections.includes(direction)),
      )];
      if (!directions.length) return;
      normalized[tileId] ||= {};
      normalized[tileId][tokenId] = directions;
    });
  });
  return normalized;
}

function normalizeMarkers(markers = {}) {
  if (!isPlainObject(markers)) return {};
  const normalized = {};
  const uniqueKept = new Set();
  Object.entries(markers).forEach(([tileId, tileMarkers]) => {
    if (!isPlainObject(tileMarkers)) return;
    Object.entries(tileMarkers).forEach(([tokenId, enabled]) => {
      if (!enabled || !tokenAssetById[tokenId]) return;
      if (tokenAssetById[tokenId].unique) {
        if (uniqueKept.has(tokenId)) return;
        uniqueKept.add(tokenId);
      }
      normalized[tileId] ||= {};
      normalized[tileId][tokenId] = true;
    });
  });
  return normalized;
}

function normalizeMapZoom(value) {
  const zoom = Math.round(Number(value) / 10) * 10;
  if (!Number.isFinite(zoom)) return 100;
  return Math.max(50, Math.min(410, zoom));
}

function tileFaceId(cycleId, tileId, cycleState = activeCycleState()) {
  if (cycleId !== "c5" || !tileId) return "";
  return cycleState.tileVariants?.[tileId] === "alternate" ? "B" : "A";
}

function tileTagEntry(cycleId, tileId, cycleState = activeCycleState()) {
  const baseEntry = mapTagData.tiles?.[`${cycleId}:${tileId}`] || null;
  const face = tileFaceId(cycleId, tileId, cycleState);
  if (!face) return baseEntry;
  const faceEntry = mapTagData.tiles?.[`${cycleId}:${tileId}:${face}`] || null;
  if (!faceEntry) return baseEntry;
  return {
    ...(baseEntry || {}),
    ...faceEntry,
    factions: Array.isArray(faceEntry.factions) ? faceEntry.factions : (baseEntry?.factions || []),
    factionUpdatedAt: faceEntry.factionUpdatedAt || baseEntry?.factionUpdatedAt || "",
  };
}

function tileTagIds(cycleId, tileId) {
  const entry = tileTagEntry(cycleId, tileId);
  return Array.isArray(entry?.tags) ? entry.tags : [];
}

function tileTagLabels(cycleId, tileId) {
  const definitions = Object.fromEntries((mapTagData.tagDefinitions || []).map((tag) => [tag.id, tag.label || tag.id]));
  return tileTagIds(cycleId, tileId).map((tagId) => definitions[tagId] || tagId);
}

const factionLabelsByCycle = {
  c1: {
    minoians: "米诺斯人",
    labyrinthians: "迷宫徒",
    hornsworn: "角誓者",
    none: "无",
  },
  c2: {
    helots: "希洛人",
    cyclopes: "独眼巨人",
    symmachy: "邦联同盟",
    none: "无",
  },
  c3: {
    sunheirs: "太阳后裔",
    delphians: "德尔菲人",
    twilightWatch: "暮光守望",
    none: "无",
  },
  c4: {
    wasters: "Wasters",
    aristotelians: "Aristotelians",
    cloudThieves: "Cloud Thieves",
    none: "无",
  },
  c5: {
    followersOfArete: "Followers of Areté",
    cycladeanProtectorate: "Cycladean Protectorate",
    outcastVanguard: "Outcast Vanguard",
    none: "无",
  },
};

function tileFactions(cycleId, tileId) {
  const entry = tileTagEntry(cycleId, tileId);
  return Array.isArray(entry?.factions) ? entry.factions : [];
}

function tileFactionLabels(cycleId, tileId) {
  const labels = factionLabelsByCycle[cycleId] || {};
  return tileFactions(cycleId, tileId).map((factionId) => labels[factionId] || factionId);
}

function tileHasTag(cycleId, tileId, tagId) {
  return tileTagIds(cycleId, tileId).includes(tagId);
}

// 离开这一格时要不要把「最后到访的城市」标记移过来：带 city 标签是必要条件，
// 但 `lastCityExcludedTileIds` 里的格子是例外（例如 c1 的 027）。
function isLastVisitedCityTile(cycleId, tileId) {
  if (!tileHasTag(cycleId, tileId, "city")) return false;
  if (cycleId === "c5" && tileFaceId(cycleId, tileId) === "A") return false;
  return !(lastCityExcludedTileIds[cycleId] || []).includes(tileId);
}

function removeMarkerEverywhere(cycleState, tokenId) {
  Object.keys(cycleState.tokens.markers || {}).forEach((tileId) => {
    if (!cycleState.tokens.markers[tileId]) return;
    delete cycleState.tokens.markers[tileId][tokenId];
    if (!Object.keys(cycleState.tokens.markers[tileId]).length) delete cycleState.tokens.markers[tileId];
  });
}

function moveMarkerToTile(cycleState, tokenId, tileId) {
  if (!tileId || !tokenAssetById[tokenId]) return;
  cycleState.tokens.markers ||= {};
  removeMarkerEverywhere(cycleState, tokenId);
  cycleState.tokens.markers[tileId] ||= {};
  cycleState.tokens.markers[tileId][tokenId] = true;
}

function edgeMarkerPlacements(cycleState, tokenId) {
  const placements = [];
  for (const [tileId, tileMarkers] of Object.entries(cycleState.tokens.edgeMarkers || {})) {
    const directions = Array.isArray(tileMarkers?.[tokenId]) ? tileMarkers[tokenId] : [tileMarkers?.[tokenId]];
    directions.forEach((direction) => {
      if (edgeDirections.includes(direction)) placements.push({ tileId, direction });
    });
  }
  return placements;
}

function scoutPlacedTileId(cycleState = activeCycleState()) {
  return Object.keys(cycleState.tokens.markers || {}).find((tileId) => {
    return Boolean(cycleState.tokens.markers?.[tileId]?.hs);
  }) || "";
}

function tilePreviewRevealLabels(tileId, cycleState = activeCycleState()) {
  const markers = cycleState.tokens.markers?.[tileId] || {};
  return [
    cycleState.previewRevealed?.[tileId] ? "已揭示" : "",
    markers.hs ? "侦察船侦察" : "",
    markers.ENGIN ? "引擎 token 揭示" : "",
    markers.night_nymph ? "黑夜宁芙 token 揭示" : "",
  ].filter(Boolean);
}

function tilePreviewRevealedByMarker(tileId, cycleState = activeCycleState()) {
  return tilePreviewRevealLabels(tileId, cycleState).length > 0;
}

function recallScout() {
  clearPendingAdversarySpawn();
  const cycleState = activeCycleState();
  if (!scoutPlacedTileId(cycleState)) return;
  pushUndo();
  removeMarkerEverywhere(cycleState, "hs");
  saveState();
  render();
}

function produceScout() {
  clearPendingAdversarySpawn();
  const cycleState = activeCycleState();
  if (cycleState.tokens.hsCount > 0 || scoutRebuildByCycle[state.activeCycleId]) return;
  pushUndo();
  cycleState.tokens.hsCount = Math.max(0, Math.floor(Number(cycleState.tokens.hsCount || 0))) + 1;
  saveState();
  render();
}

function destroyScout() {
  clearPendingAdversarySpawn();
  const cycleState = activeCycleState();
  if (cycleState.tokens.hsCount <= 0) return;
  pushUndo();
  removeMarkerEverywhere(cycleState, "hs");
  cycleState.tokens.hsCount = Math.max(0, cycleState.tokens.hsCount - 1);
  saveState();
  render();
}

function markTileRevealed(cycleState, tileId) {
  if (!tileId || cycleState.explored[tileId]) return false;
  const wasRevealed = Boolean(cycleState.previewRevealed?.[tileId]);
  cycleState.previewRevealed ||= {};
  cycleState.previewRevealed[tileId] = true;
  if (wasRevealed) return false;
  const resolved = globalThis.ATO_C4_CLOUD_CHASE?.resolveTile(cycleState, tileId);
  if (typeof noteCloudChaseResolved === "function") noteCloudChaseResolved(resolved, tileId);
  cycleState.latestRevealedTile = tileId;
  // Remember the day this face was revealed. The face only becomes explored
  // when the day ends (`进入下一天` marks the tile under Argo explored), so the
  // story-step technology reminders wait until then.
  const rawDay = (typeof campaignDays === "object" && campaignDays ? campaignDays : {})[state.activeCycleId];
  if (String(rawDay ?? "").trim() !== "") {
    cycleState.exploredDays ||= {};
    if (cycleState.exploredDays[tileId] === undefined) cycleState.exploredDays[tileId] = rawDay;
  }
  if (state.activeCycleId === "c3") {
    if (!cycleState.explorationEntries || Array.isArray(cycleState.explorationEntries)) cycleState.explorationEntries = {};
    cycleState.explorationEntries[tileId] = true;
  }
  return true;
}

function markTileExplored(cycleState, tileId) {
  if (!tileId) return false;
  const wasExplored = Boolean(cycleState.explored[tileId]);
  const resolved = globalThis.ATO_C4_CLOUD_CHASE?.resolveTile(cycleState, tileId);
  if (typeof noteCloudChaseResolved === "function") noteCloudChaseResolved(resolved, tileId);
  cycleState.explored[tileId] = true;
  if (cycleState.previewRevealed) delete cycleState.previewRevealed[tileId];
  if (!wasExplored) {
    cycleState.latestRevealedTile = tileId;
  }
  if (!wasExplored && state.activeCycleId === "c3") {
    if (!cycleState.explorationEntries || Array.isArray(cycleState.explorationEntries)) cycleState.explorationEntries = {};
    cycleState.explorationEntries[tileId] = true;
  }
  return !wasExplored;
}

function inheritCycleFiveTileFace(cycleState, destinationId) {
  if (state.activeCycleId !== "c5" || !destinationId
      || cycleState.explored[destinationId] || cycleState.previewRevealed?.[destinationId]) return;
  const sourceId = argoTileId(cycleState);
  if (!sourceId || sourceId === destinationId) return;
  cycleState.tileVariants ||= {};
  if (cycleState.tileVariants[sourceId] === "alternate") {
    cycleState.tileVariants[destinationId] = "alternate";
  } else {
    delete cycleState.tileVariants[destinationId];
  }
}

function syncDepartedLandmarkMarkers(cycleState, nextTileId) {
  const departedTileId = cycleState.currentTile;
  if (!departedTileId || departedTileId === nextTileId) return;
  if (isLastVisitedCityTile(state.activeCycleId, departedTileId)) {
    moveMarkerToTile(cycleState, "last_city", departedTileId);
  }
  if (state.activeCycleId === "c5" && tileHasTag("c5", departedTileId, "city") && tileFaceId("c5", departedTileId, cycleState) === "A") {
    moveMarkerToTile(cycleState, "c5_last_visited_underwater_city", departedTileId);
  }
  if (
    state.activeCycleId === "c4"
    && tileHasTag(state.activeCycleId, departedTileId, "oasis")
  ) {
    moveMarkerToTile(cycleState, "last_oasis", departedTileId);
  }
  if (
    state.activeCycleId === "c5"
    && tileHasTag(state.activeCycleId, departedTileId, "silver_ruin")
  ) {
    moveMarkerToTile(cycleState, "last_silver_ruin", departedTileId);
  }
}

function saveState() {
  const undo = finishMapUndo();
  if (!secondScreenMode) queueCampaignSave();
  return undo;
}

let secondScreenMapModeBusy = false;
let secondScreenMapModeRefresh = 0;

async function refreshSecondScreenMapModeToggle() {
  if (secondScreenMode || secondScreenMapModeBusy || !elements.secondScreenMapModeToggle) return;
  const refresh = ++secondScreenMapModeRefresh;
  let payload = null;
  try {
    const response = await fetch(`${campaignStorageUrl}?action=second-screen-status`, { cache: "no-store" });
    payload = await response.json();
    if (!response.ok || !payload?.ok) payload = null;
  } catch {}
  if (refresh !== secondScreenMapModeRefresh || secondScreenMapModeBusy) return;
  const enabled = Boolean(payload?.enabled);
  elements.secondScreenMapModeToggle.checked = enabled && payload.displayMode === "map";
  elements.secondScreenMapModeToggle.disabled = !enabled;
  elements.secondScreenMapModeLabel.classList.toggle("disabled", !enabled);
  elements.secondScreenMapModeLabel.title = enabled
    ? "勾选后第二屏显示地图，取消勾选后第二屏暂时不显示内容"
    : "请先在主控制台开启第二屏幕";
}

async function toggleSecondScreenMapMode() {
  if (secondScreenMode || secondScreenMapModeBusy) return;
  secondScreenMapModeBusy = true;
  ++secondScreenMapModeRefresh;
  elements.secondScreenMapModeToggle.disabled = true;
  try {
    const response = await fetch(`${campaignStorageUrl}?action=second-screen-mode`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: elements.secondScreenMapModeToggle.checked ? "map" : "blank" }),
    });
    const payload = await response.json();
    if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
  } catch (error) {
    window.alert(`第二屏幕显示设置失败：${String(error.message || error)}`);
  } finally {
    secondScreenMapModeBusy = false;
    await refreshSecondScreenMapModeToggle();
  }
}

function delay(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function setCampaignSaveStatus(message, status = "saved") {
  if (campaignSession.changed) { message = "登录账号已切换，已停止保存，请刷新页面"; status = "conflict"; }
  else if (mapSaveConflict) { message = "保存冲突，已暂停保存，请刷新地图页确认"; status = "conflict"; }
  if (!elements.campaignSaveStatus) return;
  elements.campaignSaveStatus.textContent = message;
  elements.campaignSaveStatus.dataset.state = status;
}

function pickServerMapState(mapSection, profileId) {
  if (!mapSection) return null;
  const userState = mapSection.users ? mapSection.users?.[profileId] : mapSection;
  return isPlainObject(userState) ? normalizeState(userState) : null;
}

// Adopt the server map state without dropping edits made before or while it was
// loading. The in-memory state keeps belonging to the profile it was loaded for,
// so a profile switch in another page can never redirect these edits elsewhere.
function applyServerMapState(mapSection, activeProfileId, hasLocalEdits) {
  const targetProfileId = mapStateLoadedFromServer ? mapStateProfileId : activeProfileId;
  const picked = pickServerMapState(mapSection, targetProfileId);
  // 服务器没有这个档案的桶时：首次加载当然从空地图开始；但重连时把屏幕上已经显示
  // 的地图清空是重构时引入的行为回归（旧代码只在 userState 为真时才覆盖 state），
  // 所以这里沿用内存里的状态。
  const serverState = picked || (mapStateLoadedFromServer ? cloneValue(state) : normalizeState({}));
  if (hasLocalEdits) {
    const result = mergeMapStates(mapStateBaseline, state, serverState);
    if (result.conflicts.length) {
      mapSaveConflict = true;
      noteMapMergeConflict(result.conflicts);
      setCampaignSaveStatus("保存冲突：请刷新地图页确认，当前修改尚未提交", "conflict");
      return { switched: targetProfileId !== activeProfileId, conflict: true };
    }
    state = normalizeState(result.merged);
  } else {
    state = serverState;
  }
  mapStateProfileId = targetProfileId;
  mapStateBaseline = cloneValue(serverState);
  mapStateLoadedFromServer = true;
  focusArgoAfterNextRender();
  render();
  return { switched: targetProfileId !== activeProfileId };
}

async function loadCampaignMapSectionState(profileId) {
  const response = await fetch(`${campaignStorageUrl}?section=map`, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = campaignSession.accept(await response.json());
  if (!payload?.ok) throw new Error(payload?.error || "读取地图存档失败");
  return { state: pickServerMapState(payload.state, profileId) || normalizeState({}), revision: Number(payload.revision || 0) };
}

function updateScoutRebuildStatus(campaign) {
  const profileId = mapStateLoadedFromServer ? mapStateProfileId : campaignUserId;
  const cycles = campaign.sections?.dashboard?.profiles?.[profileId]?.cycles || {};
  // The story-step technology reminders need the dashboard day: a face
  // revealed today is not "explored" for those rules until the next day.
  campaignDays = Object.fromEntries(Object.entries(cycles).flatMap(([cycleId, cycle]) => {
    const day = cycle?.state?.day;
    return String(day ?? "").trim() !== "" ? [[cycleId, day]] : [];
  }));
  scoutRebuildByCycle = Object.fromEntries(Object.entries(cycles).flatMap(([cycleId, cycle]) => {
    const event = Object.values(cycle.state?.techAutomation?.events || {}).find(event => event
      && event.techKey?.split("@@")[0] === "canal reconnaissance" && event.actionId === "rebuild" && event.status !== "completed");
    return event ? [[cycleId, event]] : [];
  }));
  renderScoutControls();
}

function syncCloudChaseFromDashboard(campaign) {
  const rules = globalThis.ATO_C4_CLOUD_CHASE;
  if (!rules) return false;
  const profileId = mapStateLoadedFromServer ? mapStateProfileId : campaignUserId;
  const dashboardState = campaign?.sections?.dashboard?.profiles?.[profileId]
    ?.cycles?.c4?.state;
  const dashboardClues = dashboardState?.clues;
  // The control panel lives on this page now, so keep the dashboard copy of the
  // deck around for rendering and for the next write.
  cloudChaseUi.loaded = isPlainObject(dashboardState);
  cloudChaseUi.dashboardCycle = isPlainObject(dashboardState) ? dashboardState : null;
  cloudChaseUi.deck = isPlainObject(dashboardClues?.decks?.[rules.GROUP_ID])
    ? cloneValue(dashboardClues.decks[rules.GROUP_ID])
    : null;
  const cycle = mapData.cycles.find((item) => item.id === "c4");
  const cycleState = state.cycles?.c4;
  if (!cycle || !cycleState || !isPlainObject(dashboardClues)) return false;

  const deck = dashboardClues.decks?.[rules.GROUP_ID];
  cycleState.cloudChase = rules.normalizeState(cycleState.cloudChase);
  if (!deck) {
    // The dashboard is authoritative when it has a C4 clue state. A rebuilt or
    // dissolved chase deck must not leave old cards floating on the map.
    if (!cycleState.cloudChase.deckId) return false;
    const hadMapState = Boolean(
      Object.keys(cycleState.cloudChase.placements || {}).length
      || cycleState.cloudChase.consumedCodes?.length
      || cycleState.cloudChase.resolved?.length
      || rules.shipTileId(cycleState),
    );
    Object.entries(cycleState.tokens?.markers || {}).forEach(([tileId, markers]) => {
      if (!markers?.c4_cloud_ship) return;
      delete markers.c4_cloud_ship;
      if (!Object.keys(markers).length) delete cycleState.tokens.markers[tileId];
    });
    cycleState.cloudChase = rules.normalizeState({});
    return hadMapState;
  }

  return rules.syncDeck(cycle, cycleState, deck).changed;
}

// ---------------------------------------------------------------------------
// C4 STORY 2B 云端追逐：地图页控制器
//
// 规则（故事书 0093 / 2B 牌面）：
//   1. 10 张 CLOUD CHASE 牌洗混成云端追逐卡组，云船放在阿尔戈号所在板块。
//   2. 每回合展示 2 张，选 1 张，另一张洗回卡组。
//   3. 云船沿选中牌风玫瑰的方向前进，停在下一块未探索板块上；该方向走不通
//      就先改走反方向，再改为最近的未探索板块。
//   4. 卡面若写「第 N 张及以后可以再执行一次」「经过放着追牌的板块可以再执行」
//      就继续按同一张牌再走（最多到牌面写的次数）。
//   5. 选中的牌留在落点板块上（不入手）；板块揭开时移除，并在勘探步骤结算卡面。
//   6. 卡组耗尽 → 见 0094（埃米尔的目的地）。
// ---------------------------------------------------------------------------

function cloudChaseRules() {
  return globalThis.ATO_C4_CLOUD_CHASE || null;
}

function cloudChaseGroupId() {
  return cloudChaseRules()?.GROUP_ID || CLOUD_CHASE_GROUP_ID;
}

function cloudChaseClueGroup() {
  const groups = window.ATO_CLUE_DATA?.groups;
  return (Array.isArray(groups) ? groups : []).find((group) => group.id === cloudChaseGroupId()) || null;
}

function cloudChaseTileLabel(tileId) {
  const id = String(tileId || "");
  if (!id) return "";
  return (activeCycle().tiles || []).find((tile) => tile.id === id)?.label || id;
}

function cloudChaseImagePath(front) {
  return String(front || "").replace(/^\.\//, "../");
}

function cloudChaseCardFront(code) {
  return cloudChaseImagePath(cloudChaseClueCard(code)?.front);
}

function cloudChaseCardBack(code) {
  return cloudChaseImagePath(cloudChaseClueCard(code)?.back);
}

// 卡面默认中文：复用主控台那套线索卡本地化（canvas 重绘原文），拿不到就退回英文原图。
const cloudChaseFaceCache = new Map();
const cloudChaseFaceReady = new Map();
let cloudChaseFaceTranslations;

function cloudChaseChineseFaces() {
  const api = window.ATOClueCardLocalization;
  if (typeof api?.useChinese === "function") return api.useChinese();
  try {
    return window.localStorage.getItem("ato-clue-card-translation-v1") !== "0";
  } catch {
    return true;
  }
}

function loadCloudChaseFaceTranslations() {
  cloudChaseFaceTranslations ??= fetch(new URL("../assets/clues/clue-card-translations.json", document.baseURI), { cache: "force-cache" })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);
  return cloudChaseFaceTranslations;
}

function cloudChaseLocalizedFace(code) {
  if (!code) return Promise.resolve("");
  if (!cloudChaseFaceCache.has(code)) {
    cloudChaseFaceCache.set(code, (async () => {
      const api = window.ATOClueCardLocalization;
      const front = cloudChaseCardFront(code);
      if (!api?.renderFace || !front || !cloudChaseChineseFaces()) return "";
      const payload = await loadCloudChaseFaceTranslations();
      const entry = payload?.cards?.[code];
      if (!entry) return "";
      if ((payload.externalTranslationCodes || []).includes(code)) return "";
      try {
        const painted = await api.renderFace(front, entry);
        if (typeof painted !== "string" || !painted.startsWith("data:image")) return "";
        cloudChaseFaceReady.set(code, painted);
        return painted;
      } catch {
        return "";
      }
    })());
  }
  return cloudChaseFaceCache.get(code);
}

// 已经渲染过的卡面直接同步用上，避免每次重绘闪一下英文原图。
function cloudChaseFaceOf(code) {
  return cloudChaseFaceReady.get(code) || cloudChaseCardFront(code);
}

async function fillCloudChaseFace(image) {
  const code = image?.dataset?.chaseFace;
  if (!code) return;
  const localized = await cloudChaseLocalizedFace(code);
  if (!localized || !image.isConnected || image.dataset.chaseFace !== code) return;
  image.src = localized;
}

function upgradeCloudChaseFaces(rootEl) {
  const images = rootEl?.querySelectorAll ? [...rootEl.querySelectorAll("img[data-chase-face]")] : [];
  for (const image of images) void fillCloudChaseFace(image);
}

function shuffleCodes(codes) {
  const list = [...codes];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// 故事卡是否停在 2B。主控台的牌堆只在 2B 那一格开放，这里读同一份故事进度。
function cloudChaseStageState() {
  const rules = cloudChaseRules();
  if (!rules) return { ready: false, reason: "云端追逐规则没有加载，请刷新页面" };
  if (!cloudChaseUi.loaded) return { ready: false, reason: "还没读到主控台存档" };
  const group = cloudChaseClueGroup();
  const gateLabel = String(group?.gateStep || "2B");
  const steps = window.ATO_STORY_DOOM_DATA?.cycles?.c4?.storySteps || [];
  if (!steps.length) return { ready: true, reason: "" };
  const targetIndex = steps.findIndex((step) => step.label === gateLabel);
  if (targetIndex < 0) return { ready: true, reason: "" };
  const position = Math.max(0, Math.floor(Number(cloudChaseUi.dashboardCycle?.cardTracks?.story?.position) || 0));
  if (!position) return { ready: false, reason: "主控台的故事卡还没有开始" };
  if (position - 1 < targetIndex) return { ready: false, reason: `推进到故事 ${gateLabel} 后才能组建卡组` };
  if (position - 1 > targetIndex) return { ready: false, reason: `故事 ${gateLabel} 已经过去，云端追逐卡组不能再抽牌` };
  return { ready: true, reason: "" };
}

function cloudChaseRepeatHint(code, playIndex) {
  const entry = cloudChaseRules()?.CARD_REPEATS?.[String(code || "").toUpperCase()];
  if (!entry) return "";
  if (entry.over) return `越过追牌可再执行（最多 ${entry.max} 次）`;
  return playIndex >= Number(entry.from)
    ? `第 ${playIndex} 张：卡面可再执行（最多 ${entry.max} 次）`
    : `第 ${playIndex} 张：还没到第 ${entry.from} 张，不重复`;
}

function setCloudChaseNotice(tone, text) {
  cloudChaseUi.tone = ["warn", "error"].includes(tone) ? tone : "ok";
  cloudChaseUi.notice = String(text || "");
  renderCloudChasePanel();
}

function cloudChasePositionLabel() {
  const ship = cloudChaseRules()?.shipTileId(activeCycleState()) || "";
  return ship ? cloudChaseTileLabel(ship) : "未放置";
}

// 主控台线索里的牌堆才是唯一真身：每次都重新读一遍再改，写回时带上版本号，
// 冲突就带着服务端最新版本重来一次。
async function saveCloudChaseDeck(mutate) {
  const profileId = mapStateLoadedFromServer ? mapStateProfileId : campaignUserId;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let archive;
    try {
      archive = await loadCampaignDashboardArchive();
    } catch (error) {
      return { ok: false, error: `读取主控台存档失败：${String(error?.message || error)}` };
    }
    if (!isPlainObject(archive) || !isPlainObject(archive.profiles)) {
      return { ok: false, error: "主控台还没有存档，请先打开主控台进入 Cycle IV。" };
    }
    const profile = archive.profiles[profileId];
    if (!isPlainObject(profile)) {
      return { ok: false, error: "当前地图档案在主控台里不存在，请刷新页面后重试。" };
    }
    if (!isPlainObject(profile.cycles)) profile.cycles = {};
    if (!isPlainObject(profile.cycles.c4)) profile.cycles.c4 = { id: "c4", state: {} };
    if (!isPlainObject(profile.cycles.c4.state)) profile.cycles.c4.state = {};
    const cycleState = profile.cycles.c4.state;
    if (!isPlainObject(cycleState.clues)) cycleState.clues = { acquired: [], decks: {}, randoms: {} };
    if (!isPlainObject(cycleState.clues.decks)) cycleState.clues.decks = {};
    const decks = cycleState.clues.decks;
    const outcome = mutate(decks, cycleState) || {};
    if (outcome.error) return { ok: false, error: outcome.error };
    try {
      await saveCampaignDashboardArchive(archive);
    } catch (error) {
      if (error?.code !== "SAVE_CONFLICT") {
        return { ok: false, error: `写入主控台存档失败：${String(error?.message || error)}` };
      }
      dashboardSectionRevision = error.revision || dashboardSectionRevision;
      continue;
    }
    cloudChaseUi.loaded = true;
    cloudChaseUi.dashboardCycle = cycleState;
    cloudChaseUi.deck = isPlainObject(decks[cloudChaseGroupId()])
      ? cloneValue(decks[cloudChaseGroupId()])
      : null;
    // 主控台的线索面板只读显示这份牌堆；让已经打开的主控台就地重读一次。
    dashboardSyncChannel?.postMessage({ revision: dashboardSectionRevision, source: "map-cloud-chase" });
    return { ok: true, deck: cloudChaseUi.deck, outcome };
  }
  return { ok: false, error: "主控台存档持续冲突，请稍后再试。" };
}

async function buildCloudChaseDeck() {
  const rules = cloudChaseRules();
  if (!rules || cloudChaseUi.busy) return;
  if (cloudChaseUi.deck) {
    setCloudChaseNotice("warn", "云端追逐卡组已经存在；要重开请先解散。");
    return;
  }
  const stage = cloudChaseStageState();
  if (!stage.ready) {
    setCloudChaseNotice("warn", stage.reason);
    return;
  }
  const group = cloudChaseClueGroup();
  const owned = new Set((cloudChaseUi.dashboardCycle?.clues?.acquired || []).map((entry) => entry.code));
  const codes = shuffleCodes((group?.codes || []).filter((code) => !owned.has(code)));
  if (!codes.length) {
    setCloudChaseNotice("warn", "找不到可用的云端追逐卡（可能都已获得）。");
    return;
  }
  const mapDeckId = `c4-cloud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const deck = {
    codes,
    pending: [],
    drawn: [],
    removed: [],
    aside: [],
    params: {},
    builtAt: "2B",
    mapDeckId,
    mapStartedAt: new Date().toISOString(),
  };
  cloudChaseUi.busy = true;
  try {
    const result = await saveCloudChaseDeck((decks) => {
      decks[cloudChaseGroupId()] = cloneValue(deck);
      return { deck };
    });
    if (!result.ok) {
      setCloudChaseNotice("error", result.error);
      return;
    }
    const cycleState = activeCycleState();
    pushUndo();
    cycleState.cloudChase = { version: 1, deckId: mapDeckId, placements: {}, consumedCodes: [], resolved: [] };
    const argo = argoTileId(cycleState);
    if (argo) rules.moveShip(cycleState, argo);
    saveState();
    render();
    setCloudChaseNotice(argo ? "ok" : "warn", argo
      ? `已组成云端追逐卡组（${codes.length} 张），云船放在 ${cloudChaseTileLabel(argo)}`
      : `已组成云端追逐卡组（${codes.length} 张）；地图上还没有阿尔戈号位置，先把阿尔戈号放到板块上再移动云船。`);
    expandCloudChasePanel();
  } finally {
    cloudChaseUi.busy = false;
    renderCloudChasePanel();
  }
}

async function drawCloudChaseCards() {
  const rules = cloudChaseRules();
  const deck = cloudChaseUi.deck;
  if (!rules || cloudChaseUi.busy) return;
  if (!deck) {
    setCloudChaseNotice("warn", "先按规则组建云端追逐卡组。");
    return;
  }
  const stage = cloudChaseStageState();
  if (!stage.ready) {
    setCloudChaseNotice("warn", stage.reason);
    return;
  }
  if (deck.pending?.length) {
    setCloudChaseNotice("warn", `先在本轮展示的 ${deck.pending.length} 张里选 1 张。`);
    return;
  }
  if (!deck.codes?.length) {
    setCloudChaseNotice("warn", "云端追逐卡组已经抽完：按故事书 0094 结算埃米尔的目的地。");
    return;
  }
  const reveal = Math.min(2, deck.codes.length);
  cloudChaseUi.busy = true;
  try {
    const result = await saveCloudChaseDeck((decks) => {
      const live = decks[cloudChaseGroupId()];
      const pending = live.codes.slice(0, reveal);
      live.pending = pending;
      live.codes = live.codes.slice(pending.length);
      return { deck: live };
    });
    if (!result.ok) {
      setCloudChaseNotice("error", result.error);
      return;
    }
    setCloudChaseNotice("ok", `展示 ${result.deck.pending.length} 张：选 1 张，其余洗回卡组。`);
    expandCloudChasePanel();
  } finally {
    cloudChaseUi.busy = false;
    renderCloudChasePanel();
  }
}

async function shuffleCloudChaseDeck() {
  if (cloudChaseUi.busy) return;
  const deck = cloudChaseUi.deck;
  if (!deck) return;
  cloudChaseUi.busy = true;
  try {
    const result = await saveCloudChaseDeck((decks) => {
      const live = decks[cloudChaseGroupId()];
      live.codes = shuffleCodes(live.codes || []);
      return { deck: live };
    });
    if (!result.ok) {
      setCloudChaseNotice("error", result.error);
      return;
    }
    setCloudChaseNotice("ok", `卡组已重新洗混（${result.deck.codes.length} 张）。`);
  } finally {
    cloudChaseUi.busy = false;
    renderCloudChasePanel();
  }
}

async function dissolveCloudChaseDeck() {
  if (cloudChaseUi.busy) return;
  if (!cloudChaseUi.deck) return;
  if (!window.confirm("解散云端追逐卡组？板块上的追牌和云船会一起清掉。")) return;
  cloudChaseUi.busy = true;
  try {
    const result = await saveCloudChaseDeck((decks) => {
      delete decks[cloudChaseGroupId()];
      return {};
    });
    if (!result.ok) {
      setCloudChaseNotice("error", result.error);
      return;
    }
    const cycleState = activeCycleState();
    pushUndo();
    Object.entries(cycleState.tokens?.markers || {}).forEach(([tileId, markers]) => {
      if (!markers?.c4_cloud_ship) return;
      delete markers.c4_cloud_ship;
      if (!Object.keys(markers).length) delete cycleState.tokens.markers[tileId];
    });
    cycleState.cloudChase = { version: 1, deckId: "", placements: {}, consumedCodes: [], resolved: [] };
    saveState();
    render();
    setCloudChaseNotice("ok", "云端追逐卡组已解散。");
  } finally {
    cloudChaseUi.busy = false;
    renderCloudChasePanel();
  }
}

function cloudChaseMoveText(move) {
  const rules = cloudChaseRules();
  if (!move?.tileId) return "";
  const label = rules?.directionLabel(move.direction) || "";
  const path = (move.path || []).map((tileId) => cloudChaseTileLabel(tileId));
  const via = path.length > 1 ? `（途经 ${path.slice(0, -1).join("、")}）` : "";
  const fallback = move.fallback === "reverse"
    ? "，该方向走不通改走反方向"
    : move.fallback === "nearest"
      ? "，两个方向都走不通，改到最近的未探索板块"
      : "";
  return `云船${label}到 ${cloudChaseTileLabel(move.tileId)}${via}${fallback}`;
}

async function pickCloudChaseCard(code) {
  const rules = cloudChaseRules();
  const deck = cloudChaseUi.deck;
  if (!rules || cloudChaseUi.busy) return;
  if (!deck || !Array.isArray(deck.pending) || !deck.pending.includes(code)) return;
  const stage = cloudChaseStageState();
  if (!stage.ready) {
    setCloudChaseNotice("warn", stage.reason);
    return;
  }
  const cycle = activeCycle();
  const cycleState = activeCycleState();
  cycleState.cloudChase = rules.normalizeState(cycleState.cloudChase);
  if (!rules.shipTileId(cycleState) && !argoTileId(cycleState)) {
    setCloudChaseNotice("warn", "地图上还没有阿尔戈号位置：云船要从阿尔戈号所在板块出发，先把阿尔戈号放到板块上。");
    return;
  }
  const playIndex = (deck.archived?.length || 0) + 1;
  const printedDirection = rules.directionForCard(code);
  const otherCodes = deck.pending.filter((item) => item !== code);
  const preview = rules.chooseMove(cycle, cycleState, printedDirection);

  cloudChaseUi.busy = true;
  try {
    const result = await saveCloudChaseDeck((decks) => {
      const live = decks[cloudChaseGroupId()];
      live.pending = [];
      live.archived = [...(live.archived || []), code];
      live.codes = shuffleCodes([...(live.codes || []), ...otherCodes]);
      live.lastPick = {
        code,
        at: new Date().toISOString(),
        playIndex,
        direction: printedDirection,
      };
      return { deck: live };
    });
    if (!result.ok) {
      setCloudChaseNotice("error", result.error);
      return;
    }
    if (!preview.tileId) {
      render();
      setCloudChaseNotice("warn", `${code} 已留在卡组记录里，但地图上已经没有可落牌的未探索板块；请按 0094 收尾。`);
      return;
    }
    pushUndo();
    const placed = rules.placeCard(cycle, cycleState, code, { playIndex });
    saveState();
    render();
    if (!placed.placement) {
      setCloudChaseNotice("warn", `${code} 没能落牌，请检查地图状态后重试。`);
      return;
    }
    const repeatText = placed.placement.repeats
      ? `；按卡面重复 ${placed.placement.repeats} 次，最终停在 ${cloudChaseTileLabel(placed.placement.tileId)}`
      : "";
    setCloudChaseNotice("ok", [
      `选中 ${code}（第 ${playIndex} 张）`,
      cloudChaseMoveText(placed.steps?.[0] || placed.move),
      repeatText.replace(/^；/, ""),
      otherCodes.length ? `另 ${otherCodes.length} 张已洗回卡组` : "",
    ].filter(Boolean).join("；"));
  } finally {
    cloudChaseUi.busy = false;
    renderCloudChasePanel();
  }
}

function cloudChaseBoardEntries(cycleState) {
  const rules = cloudChaseRules();
  if (!rules) return [];
  return Object.values(rules.normalizeState(cycleState.cloudChase).placements)
    .map((placement) => ({
      ...placement,
      playIndex: Number(placement.playIndex) || 0,
      repeats: Number(placement.repeats) || 0,
    }))
    .sort((a, b) => a.playIndex - b.playIndex || a.code.localeCompare(b.code));
}

function cloudChaseResolvedEntries(cycleState) {
  const rules = cloudChaseRules();
  if (!rules) return [];
  return [...rules.normalizeState(cycleState.cloudChase).resolved].reverse().slice(0, 4);
}

// 板块揭开时移除追牌，并把卡面奖惩提示出来（在勘探步骤结算）。
function noteCloudChaseResolved(result, tileId) {
  if (!result?.changed || !result.codes?.length) return;
  const code = result.codes[result.codes.length - 1];
  const card = cloudChaseClueCard(code);
  const effect = card?.effect?.text || card?.resolution || "";
  const extra = result.codes.length > 1 ? `（同板块另有 ${result.codes.slice(0, -1).join("、")}）` : "";
  setCloudChaseNotice("warn", [
    `板块 ${cloudChaseTileLabel(tileId)} 揭开：移除云端追逐 ${code}${extra}`,
    effect ? `勘探步骤结算：${effect}` : "请在勘探步骤结算卡面奖惩",
  ].filter(Boolean).join("；"));
}

function openCloudChasePreview(code, side = "front") {
  const dialog = elements.cloudChasePreviewDialog;
  const card = cloudChaseClueCard(code);
  if (!dialog || !card) return;
  cloudChaseUi.preview = { code, side: side === "back" ? "back" : "front" };
  if (elements.cloudChasePreviewImage) {
    const image = elements.cloudChasePreviewImage;
    const isBack = cloudChaseUi.preview.side === "back";
    image.src = isBack ? cloudChaseCardBack(code) : cloudChaseFaceOf(code);
    image.alt = `${code} ${isBack ? "卡背" : "卡面"}`;
    if (isBack) {
      delete image.dataset.chaseFace;
    } else {
      image.dataset.chaseFace = code;
      void fillCloudChaseFace(image);
    }
  }
  if (elements.cloudChasePreviewTitle) {
    elements.cloudChasePreviewTitle.textContent = `${code} · ${card.name?.cn || card.backLabel || "云端追逐"}`;
  }
  if (elements.cloudChasePreviewText) {
    const dir = cloudChaseRules()?.directionLabel(code) || "";
    const arrow = cloudChaseRules()?.directionArrow(code) || "";
    elements.cloudChasePreviewText.textContent = [
      dir ? `风玫瑰：${arrow} ${dir}` : "",
      card.effect?.text || card.resolution || "",
    ].filter(Boolean).join("\n");
  }
  if (elements.cloudChasePreviewFlip) {
    elements.cloudChasePreviewFlip.textContent = cloudChaseUi.preview.side === "back" ? "翻到正面" : "翻到背面";
  }
  if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
}

function cloudChaseStatusText(deck, boardCount = 0) {
  if (!cloudChaseUi.loaded) return "读取主控台存档中…";
  if (!deck) return "未组卡组";
  const pending = deck.pending?.length || 0;
  const left = deck.codes?.length || 0;
  return `牌堆 ${left} · 展示 ${pending} · 板块上 ${boardCount}`;
}

function renderCloudChasePanel() {
  const panel = elements.cloudChasePanel;
  const body = elements.cloudChaseBody;
  if (!panel || !body) return;
  const rules = cloudChaseRules();
  const active = state.activeCycleId === "c4" && Boolean(rules) && !secondScreenMode;
  panel.hidden = !active;
  if (!active) return;

  const deck = cloudChaseUi.deck;
  const cycleState = activeCycleState();
  const stage = cloudChaseStageState();
  const playIndex = (deck?.archived?.length || 0) + 1;
  const pending = Array.isArray(deck?.pending) ? deck.pending : [];
  const boardEntries = cloudChaseBoardEntries(cycleState);
  const resolvedEntries = cloudChaseResolvedEntries(cycleState);
  if (elements.cloudChaseStatus) elements.cloudChaseStatus.textContent = cloudChaseStatusText(deck, boardEntries.length);

  const parts = [];
  if (!cloudChaseUi.loaded) {
    parts.push('<p class="chase-hint">正在读取主控台里的 C4 线索状态…</p>');
  } else if (!stage.ready) {
    parts.push(`<p class="chase-hint is-warn">${escapeHtml(stage.reason)}</p>`);
  }

  parts.push(`<p class="chase-hint">每回合展示 2 张选 1 张；选中的牌留在落点板块上（不入手），板块揭开时移除并结算卡面。云船现在在 <b>${escapeHtml(cloudChasePositionLabel())}</b>。</p>`);

  if (pending.length) {
    parts.push(`<div class="chase-pending">
      <span class="chase-pending-label">本轮展示（第 ${playIndex} 张）：选 1 张</span>
      <div class="chase-pending-cards">${pending.map((code) => {
        const front = cloudChaseFaceOf(code);
        const dir = rules.directionLabel(code);
        const label = `${code} ${cloudChaseClueCard(code)?.name?.cn || code}（${dir}）`;
        return `<button type="button" class="chase-card" data-cloud-chase-pick="${escapeHtml(code)}" title="选 ${escapeHtml(label)}" aria-label="选 ${escapeHtml(label)}">
          ${front ? `<img src="${escapeHtml(front)}" alt="${escapeHtml(label)}" data-chase-face="${escapeHtml(code)}">` : ""}
        </button>`;
      }).join("")}</div>
      <span class="chase-pending-note">${escapeHtml(cloudChaseRepeatHint(pending[0], playIndex))}</span>
    </div>`);
  }

  const drawDisabled = !deck || !deck.codes?.length || pending.length || !stage.ready || cloudChaseUi.busy;
  parts.push(`<div class="chase-actions">
    ${deck ? "" : `<button type="button" data-cloud-chase-action="build"${!stage.ready || cloudChaseUi.busy ? " disabled" : ""}>按规则组卡组（10 张）</button>`}
    ${deck ? `<button type="button" data-cloud-chase-action="draw"${drawDisabled ? " disabled" : ""}>展示 2 张</button>` : ""}
    ${deck && (deck.codes?.length || 0) > 1 ? `<button type="button" class="secondary" data-cloud-chase-action="shuffle"${cloudChaseUi.busy ? " disabled" : ""}>洗混</button>` : ""}
    ${deck ? `<button type="button" class="secondary danger" data-cloud-chase-action="dissolve"${cloudChaseUi.busy ? " disabled" : ""}>解散</button>` : ""}
  </div>`);

  if (deck && !deck.codes?.length && !pending.length) {
    parts.push('<p class="chase-hint is-warn">卡组已经抽完：按故事书 0094 结算埃米尔的目的地（悬空花园）。</p>');
  }

  if (boardEntries.length) {
    parts.push(`<details class="chase-board" open>
      <summary>板块上的追牌 · ${boardEntries.length}</summary>
      <ul>${boardEntries.map((placement) => {
        const repeat = placement.repeats ? ` · 重复 ${placement.repeats} 次` : "";
        const fallback = placement.fallback === "reverse" ? "（改走反向）" : placement.fallback === "nearest" ? "（改走最近未探索）" : "";
        return `<li>
          <button type="button" class="chase-link" data-cloud-chase-preview="${escapeHtml(placement.code)}">${escapeHtml(placement.code)}</button>
          <span>板块 ${escapeHtml(cloudChaseTileLabel(placement.tileId))}</span>
          <span class="chase-muted">${escapeHtml(rules.directionArrow(placement.direction))} ${escapeHtml(rules.directionLabel(placement.direction))}${escapeHtml(repeat)}${escapeHtml(fallback)}</span>
          <button type="button" class="secondary chase-locate" data-cloud-chase-locate="${escapeHtml(placement.tileId)}">定位</button>
        </li>`;
      }).join("")}</ul>
    </details>`);
  }

  if (resolvedEntries.length) {
    parts.push(`<details class="chase-board">
      <summary>最近揭开并移除 · ${resolvedEntries.length}</summary>
      <ul>${resolvedEntries.map((entry) => `<li>
        <button type="button" class="chase-link" data-cloud-chase-preview="${escapeHtml(entry.code)}">${escapeHtml(entry.code)}</button>
        <span>板块 ${escapeHtml(cloudChaseTileLabel(entry.tileId))} 揭开</span>
        <span class="chase-muted">已移除</span>
      </li>`).join("")}</ul>
    </details>`);
  }

  if (cloudChaseUi.notice) {
    parts.push(`<p class="chase-notice" data-tone="${escapeHtml(cloudChaseUi.tone)}">${escapeHtml(cloudChaseUi.notice)}</p>`);
  }

  body.innerHTML = parts.join("");
  upgradeCloudChaseFaces(body);
}

function focusCloudChaseTile(tileId) {
  const card = [...elements.tileGrid.querySelectorAll(".tile-card[data-id]")]
    .find((item) => item.dataset.id === tileId);
  if (!card) return;
  scrollToMapTile(tileId);
  card.classList.add("chase-target");
  window.setTimeout(() => card.classList.remove("chase-target"), 1600);
}

// 组卡组 / 展示牌之后需要立刻看到卡面：自动把浮动面板展开。
function expandCloudChasePanel() {
  const panel = elements.cloudChasePanel;
  if (!panel || panel.hidden) return;
  panel.open = true;
}

// 右下角浮动控制器：窄屏默认收成一枚状态胶囊，记住玩家自己的选择。
function initCloudChasePanelFold() {
  const panel = elements.cloudChasePanel;
  if (!panel) return;
  let stored = null;
  try {
    stored = window.localStorage.getItem("ato-cloud-chase-panel");
  } catch {}
  panel.open = stored === null ? window.innerWidth >= 900 : stored === "1";
  window.setTimeout(() => {
    panel.addEventListener("toggle", () => {
      try {
        window.localStorage.setItem("ato-cloud-chase-panel", panel.open ? "1" : "0");
      } catch {}
    });
  }, 0);
  // 浮动面板悬在地图上方：Esc 直接收起来，别让它挡住战场。
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !panel.open) return;
    event.stopPropagation();
    panel.open = false;
  });
}

async function refreshMapAfterTechnology() {
  if (secondScreenMode || !mapStateLoadedFromServer || campaignSession.changed || mapSaveConflict || !campaignStorageAvailable || campaignReconnectInFlight) return;
  if (scoutMapRefreshBusy) { scoutMapRefreshPending = true; return; }
  scoutMapRefreshBusy = true;
  try {
    do {
      scoutMapRefreshPending = false;
      if (campaignSaveTimer || campaignSaveInFlight || campaignSaveQueuedBeforeReady || !deepEqualValue(state, mapStateBaseline)) {
        if (!await flushCampaignMapSave()) return;
      }
      await loadCampaignMapSection();
    } while (scoutMapRefreshPending);
  } finally { scoutMapRefreshBusy = false; }
}

async function loadCampaignMapSection() {
  if (secondScreenMode) {
    await loadSecondScreenMapState();
    window.setInterval(loadSecondScreenMapState, 1500);
    return;
  }
  try {
    const response = await fetch(campaignStorageUrl, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = campaignSession.accept(await response.json());
    if (!payload.ok) throw new Error(payload.error || "读取失败");
    campaignStorageAvailable = true;
    campaignReconnectDelay = 2000;
    const flushQueuedSave = campaignSaveQueuedBeforeReady;
    campaignSaveQueuedBeforeReady = false;
    const campaign = payload.campaign || {};
    const dashboard = campaign.sections?.dashboard;
    campaignUserId = dashboard?.activeProfileId || "default";
    const incomingMapRevision = campaign.sectionRevisions?.map || 0;
    // A map save may finish while this read is in flight. Never replace that
    // newer saved map with the older read response.
    if (mapStateLoadedFromServer && incomingMapRevision < mapSectionRevision) {
      updateScoutRebuildStatus(campaign);
      return;
    }
    mapSectionRevision = incomingMapRevision;
    dashboardSectionRevision = campaign.sectionRevisions?.dashboard || 0;
    const hasLocalEdits = flushQueuedSave || (mapStateLoadedFromServer && !deepEqualValue(state, mapStateBaseline));
    const applied = applyServerMapState(campaign.sections?.map, campaignUserId, hasLocalEdits);
    updateScoutRebuildStatus(campaign);
    if (applied.conflict) return;
    const cloudChaseChanged = typeof syncCloudChaseFromDashboard === "function"
      && syncCloudChaseFromDashboard(campaign);
    if (cloudChaseChanged) render();
    else if (typeof renderCloudChasePanel === "function") renderCloudChasePanel();
    if (hasLocalEdits || cloudChaseChanged) queueCampaignSave();
    else if (applied.switched) setCampaignSaveStatus("主控台已切换到其他档案，本页仍保存原档案", "saved");
    else setCampaignSaveStatus("已同步", "saved");
  } catch (error) {
    campaignStorageAvailable = false;
    setCampaignSaveStatus("存档离线，等待重连", "offline");
    console.warn(error);
    scheduleReconnectAttempt();
  }
}

function scheduleReconnectAttempt() {
  if (campaignSession.changed || mapSaveConflict) return;
  if (campaignReconnectTimer || campaignReconnectInFlight || campaignStorageAvailable) return;
  const wait = campaignReconnectDelay;
  campaignReconnectDelay = Math.min(30000, campaignReconnectDelay * 2);
  campaignReconnectTimer = setTimeout(() => {
    campaignReconnectTimer = null;
    void probeCampaignReconnect();
  }, wait);
}

// Reconnect without replacing in-memory edits. If nothing changed while the
// server was unavailable, the latest server state can safely be loaded.
async function probeCampaignReconnect() {
  if (campaignSession.changed || mapSaveConflict) return;
  if (campaignStorageAvailable || campaignReconnectInFlight) return;
  campaignReconnectInFlight = true;
  try {
    const response = await fetch(campaignStorageUrl, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = campaignSession.accept(await response.json());
    if (!payload.ok) throw new Error(payload.error || "读取失败");
    const campaign = payload.campaign || {};
    const dashboard = campaign.sections?.dashboard;
    campaignUserId = dashboard?.activeProfileId || campaignUserId;
    mapSectionRevision = campaign.sectionRevisions?.map || 0;
    dashboardSectionRevision = campaign.sectionRevisions?.dashboard || 0;
    const hadQueued = campaignSaveQueuedBeforeReady;
    const applied = applyServerMapState(campaign.sections?.map, campaignUserId, hadQueued);
    updateScoutRebuildStatus(campaign);
    campaignStorageAvailable = true;
    campaignReconnectDelay = 2000;
    campaignSaveQueuedBeforeReady = false;
    if (applied.conflict) return;
    const reconnectedChase = typeof syncCloudChaseFromDashboard === "function"
      && syncCloudChaseFromDashboard(campaign);
    if (reconnectedChase) render();
    else if (typeof renderCloudChasePanel === "function") renderCloudChasePanel();
    if (hadQueued) queueCampaignSave();
    else if (applied.switched) setCampaignSaveStatus("主控台已切换到其他档案，本页仍保存原档案", "saved");
    else setCampaignSaveStatus("已重新连接", "saved");
  } catch (error) {
    console.warn(error);
    setCampaignSaveStatus("存档离线，等待重连", "offline");
  } finally {
    campaignReconnectInFlight = false;
    if (!campaignStorageAvailable) scheduleReconnectAttempt();
  }
}

function reconnectCampaignNow() {
  if (campaignStorageAvailable || campaignReconnectInFlight) return;
  clearTimeout(campaignReconnectTimer);
  campaignReconnectTimer = null;
  campaignReconnectDelay = 2000;
  void probeCampaignReconnect();
}

function queueCampaignSave() {
  if (campaignSession.changed || mapSaveConflict) {
    setCampaignSaveStatus("保存已暂停，请刷新页面确认当前存档", "conflict");
    return;
  }
  if (!campaignStorageAvailable) {
    campaignSaveQueuedBeforeReady = true;
    setCampaignSaveStatus("有修改待同步", "offline");
    scheduleReconnectAttempt();
    return;
  }
  clearTimeout(campaignSaveTimer);
  setCampaignSaveStatus("等待保存", "saving");
  campaignSaveTimer = setTimeout(() => void saveCampaignMapSection(), 260);
}

async function saveCampaignMapSection() {
  if (campaignSession.changed || mapSaveConflict) return false;
  if (!campaignStorageAvailable) {
    campaignSaveQueuedBeforeReady = true;
    setCampaignSaveStatus("有修改待同步", "offline");
    scheduleReconnectAttempt();
    return false;
  }
  if (campaignSaveInFlight) {
    campaignSavePending = true;
    return false;
  }
  campaignSaveInFlight = true;
  let conflictRetries = 0;
  try {
    do {
      campaignSavePending = false;
      setCampaignSaveStatus("正在保存", "saving");
      const stateBeingSaved = cloneValue(state);
      const response = await fetch(campaignStorageUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section: "map",
          userId: mapStateProfileId,
          state: stateBeingSaved,
          expectedRevision: mapSectionRevision,
          expectedAccountId: campaignSession.accountId,
        }),
      });
      const payload = campaignSession.accept(await response.json().catch(() => null));
      if (response.status === 409 && payload?.revision != null) {
        // Another page (e.g. the dashboard map commands) saved the map section
        // meanwhile. Re-read it and re-apply only this page's edits instead of
        // resubmitting the stale state, which would drop their changes.
        conflictRetries += 1;
        if (conflictRetries >= 5) throw new Error("地图存档持续冲突，请稍后重试。");
        const remote = await loadCampaignMapSectionState(mapStateProfileId);
        const remoteState = remote.state;
        const merged = mergeMapStates(mapStateBaseline, state, remoteState);
        if (merged.conflicts.length) {
          mapSaveConflict = true;
          campaignSavePending = false;
          campaignSaveQueuedBeforeReady = false;
          noteMapMergeConflict(merged.conflicts);
          setCampaignSaveStatus("保存冲突：其他页面改动了相同内容，未覆盖，请刷新地图页确认", "conflict");
          return false;
        }
        state = normalizeState(merged.merged);
        // 重试要用服务器当前版本号。正常情况下这次 GET 就带着它；若某个代理/旧版
        // 接口没返回 revision，宁可退回 409 响应体里的版本号，也不要变成 0。
        mapSectionRevision = Math.max(Number(remote.revision || 0), Number(payload.revision || 0));
        mapStateBaseline = cloneValue(remoteState);
        campaignSavePending = true;
        continue;
      }
      if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
      mapSectionRevision = payload.revision || mapSectionRevision;
      mapStateBaseline = stateBeingSaved;
      conflictRetries = 0;
    } while (campaignSavePending);
    campaignSaveQueuedBeforeReady = false;
    campaignReconnectDelay = 2000;
    setCampaignSaveStatus("已保存", "saved");
    scoutMapSyncChannel?.postMessage({ revision: mapSectionRevision, source: "map", profileId: mapStateProfileId });
    return true;
  } catch (error) {
    campaignStorageAvailable = false;
    campaignSaveQueuedBeforeReady = true;
    setCampaignSaveStatus("保存失败，等待重试", "offline");
    console.warn(error);
    scheduleReconnectAttempt();
    return false;
  } finally {
    campaignSaveInFlight = false;
  }
}

async function flushCampaignMapSave() {
  if (campaignSession.changed || mapSaveConflict) return false;
  if (!campaignStorageAvailable) {
    campaignSaveQueuedBeforeReady = true;
    setCampaignSaveStatus("有修改待同步", "offline");
    scheduleReconnectAttempt();
    return false;
  }
  clearTimeout(campaignSaveTimer);
  campaignSaveTimer = null;
  if (campaignSaveInFlight) {
    campaignSavePending = true;
    while (campaignSaveInFlight) await delay(40);
    return campaignStorageAvailable && !campaignSaveQueuedBeforeReady && !mapSaveConflict && !campaignSession.changed;
  }
  return saveCampaignMapSection();
}

async function loadCampaignDashboardArchive() {
  const response = await fetch(campaignDashboardUrl, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = campaignSession.accept(await response.json());
  if (!payload?.ok) throw new Error(payload?.error || "读取主控台存档失败");
  // A failed read must never be reported as "no archive yet": the caller would
  // build a default archive and replace every stored profile with it.
  if (payload.exists && payload.state) return payload.state;
  return null;
}

async function saveCampaignDashboardArchive(archive) {
  const response = await fetch(campaignDashboardUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      section: "dashboard",
      state: archive,
      expectedRevision: dashboardSectionRevision,
      expectedAccountId: campaignSession.accountId,
    }),
  });
  const payload = campaignSession.accept(await response.json().catch(() => null));
  if (response.status === 409 && payload?.revision) {
    const conflict = new Error(payload?.error || "SAVE_CONFLICT");
    conflict.code = "SAVE_CONFLICT";
    conflict.revision = payload.revision;
    throw conflict;
  }
  if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
  dashboardSectionRevision = payload.revision || dashboardSectionRevision;
}

async function buildDashboardArchive(snapshot, targetProfileId = mapStateProfileId) {
  let archive = await loadCampaignDashboardArchive();
  if (!isPlainObject(archive) || !isPlainObject(archive.profiles)) {
    archive = {
      activeProfileId: "default",
      profiles: {
        default: {
          id: "default",
          name: "默认用户",
          activeCycleId: snapshot.cycleId,
          cycles: {},
        },
      },
    };
  }
  // The snapshot belongs to the profile this map was loaded for, not to whatever
  // profile the dashboard happens to have active now.
  const profile = archive.profiles?.[targetProfileId];
  if (!profile) throw new Error("原地图档案已不存在，请刷新页面后重试。");
  if (profile) {
    archive.activeProfileId ||= profile.id;
    profile.activeCycleId = snapshot.cycleId;
    if (!isPlainObject(profile.cycles)) profile.cycles = {};
    profile.cycles[snapshot.cycleId] ||= { id: snapshot.cycleId, state: {} };
    const dashboardState = isPlainObject(profile.cycles[snapshot.cycleId].state) ? profile.cycles[snapshot.cycleId].state : {};
    const note = mapSnapshotNote(snapshot);
    profile.cycles[snapshot.cycleId].state = {
      ...dashboardState,
      location: snapshot.currentTileLabel || dashboardState.location || "",
      mapSnapshot: snapshot,
      mapCurrentTileTags: snapshot.currentTileTags,
      mapCurrentTileTagLabels: snapshot.currentTileTagLabels,
      mapCurrentTileFactions: snapshot.currentTileFactions,
      mapCurrentTileFactionLabels: snapshot.currentTileFactionLabels,
      mapLatestRevealedTileTags: snapshot.latestRevealedTileTags,
      mapLatestRevealedTileTagLabels: snapshot.latestRevealedTileTagLabels,
      mapCurrentTileHasLastCityMarker: snapshot.currentTileHasLastCityMarker,
      mapCurrentTileHasLastOasisMarker: snapshot.currentTileHasLastOasisMarker,
      mapCurrentTileHasLastSilverRuinMarker: snapshot.currentTileHasLastSilverRuinMarker,
      mapCurrentTileIsLatestRevealed: snapshot.currentTileIsLatestRevealed,
      notes: dashboardState.notes ? `${dashboardState.notes}\n${note}` : note,
    };
  }
  return archive;
}

function activeCycle() {
  return mapData.cycles.find((cycle) => cycle.id === state.activeCycleId) || mapData.cycles[0];
}

function activeCycleState() {
  if (!state.cycles[state.activeCycleId]) state.cycles[state.activeCycleId] = defaultCycleState();
  state.cycles[state.activeCycleId].tokens = normalizeTokens(state.cycles[state.activeCycleId]);
  if (!isPlainObject(state.cycles[state.activeCycleId].tileNotes)) {
    state.cycles[state.activeCycleId].tileNotes = {};
  }
  if (!isPlainObject(state.cycles[state.activeCycleId].tileVariants)) {
    state.cycles[state.activeCycleId].tileVariants = {};
  }
  return state.cycles[state.activeCycleId];
}

function argoTileId(cycleState = activeCycleState()) {
  return cycleState.currentTile || cycleState.tokens?.AG || "";
}

function tokenAvailableInCycle(token, cycleId = state.activeCycleId) {
  return Boolean(token) && (
    !Array.isArray(token.cycles)
    || token.cycles.length === 0
    || token.cycles.includes(cycleId)
  );
}

let secondScreenFingerprint = "";
let secondScreenLoadInFlight = false;

async function loadSecondScreenMapState() {
  if (secondScreenLoadInFlight) return;
  secondScreenLoadInFlight = true;
  try {
    const response = await fetch(`${campaignStorageUrl}?action=second-screen`, { cache: "no-store" });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.ok) {
      window.parent.postMessage({ type: "ato-second-screen-auth-required" }, window.location.origin);
      return;
    }
    const screen = payload.screen || {};
    const mapDisplayScale = screen.displayScales?.map || screen.displayScale || 100;
    const fingerprint = JSON.stringify([screen.cycleId, screen.mapRevision, screen.dashboardRevision, mapDisplayScale, screen.map, screen.mapDisplay]);
    if (fingerprint === secondScreenFingerprint) return;
    const focusMap = !secondScreenFingerprint || state.activeCycleId !== screen.cycleId;
    secondScreenFingerprint = fingerprint;
    state = normalizeState({
      ...screen.mapDisplay,
      activeCycleId: screen.cycleId,
      mapZoom: mapDisplayScale,
      cycles: { [screen.cycleId]: screen.map || {} },
    });
    if (focusMap) focusArgoAfterNextRender(6);
    render();
    window.parent.postMessage({
      type: "ato-second-screen-updated",
      profileName: screen.profileName || "阿尔戈号",
      cycleId: screen.cycleId,
      day: screen.day,
      updatedAt: screen.updatedAt,
    }, window.location.origin);
  } catch (error) {
    console.warn(error);
  } finally {
    secondScreenLoadInFlight = false;
  }
}

function renderTokenPalette() {
  const fragment = document.createDocumentFragment();
  elements.tokenPalette.innerHTML = "";
  if (!tokenAvailableInCycle(tokenAssetById[state.selectedToken])) {
    state.selectedToken = "AG";
  }

  const renderTokenButton = (token) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = token.id === "mark_explored"
      ? `secondary mark-explored-button${state.selectedToken === token.id ? " active" : ""}`
      : `token-tool${state.selectedToken === token.id ? " active" : ""}`;
    button.setAttribute("aria-pressed", String(state.selectedToken === token.id));
    button.title = token.label;
    button.innerHTML = token.path
      ? `<img src="${escapeHtml(token.path)}" alt="${escapeHtml(token.label)}">`
      : `<span>${escapeHtml(token.label)}</span>`;
    button.addEventListener("click", () => {
      clearPendingAdversarySpawn();
      if (token.id === "mark_explored" && state.selectedToken !== token.id) {
        window.alert("此功能用于补标已探索的板块，正常游戏流程不需要使用。选中后双击板块，即可翻面并标记为已探索。");
      }
      state.selectedToken = token.id;
      saveState();
      render();
    });
    return button;
  };

  tokenAssets.filter((token) => token.id !== "mark_explored" && !token.group && tokenAvailableInCycle(token)).forEach((token) => {
    fragment.appendChild(renderTokenButton(token));
  });

  tokenMenuGroups.forEach((group) => {
    const groupTokens = tokenAssets.filter((token) => token.group === group.id && tokenAvailableInCycle(token));
    if (!groupTokens.length) return;

    const details = document.createElement("details");
    details.className = "token-menu";
    details.open = groupTokens.some((token) => token.id === state.selectedToken);

    const summary = document.createElement("summary");
    summary.className = `token-tool token-menu-trigger${details.open ? " active" : ""}`;
    summary.title = group.label;
    summary.innerHTML = `<span>${escapeHtml(group.shortLabel || group.label)}</span>`;
    details.appendChild(summary);

    const menu = document.createElement("div");
    menu.className = "token-submenu";
    (group.actions || []).forEach((action) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "token-tool token-action-tool";
      button.title = "自动放置后日奥德赛补给";
      button.innerHTML = `<span>${escapeHtml(action.label)}</span>`;
      button.addEventListener("click", () => {
        if (action.id === "odyssey_supplies") autoPlaceOdysseySupplies();
      });
      menu.appendChild(button);
    });
    groupTokens.forEach((token) => {
      menu.appendChild(renderTokenButton(token));
    });
    details.appendChild(menu);
    fragment.appendChild(details);
  });

  fragment.appendChild(renderTokenButton(tokenAssetById.mark_explored));
  elements.tokenPalette.appendChild(fragment);

  const selectedToken = tokenAssetById[state.selectedToken];
  const showEdgeDirections = state.activeCycleId === "c4" && Boolean(selectedToken?.edge);
  elements.edgeDirectionControl.hidden = !showEdgeDirections;
  elements.edgeDirectionButtons.forEach((button) => {
    const active = button.dataset.edgeDirection === state.selectedEdgeDirection;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

// Keep the address bar in step with the cycle this page is showing. Module
// links carry ?cycle=..., and the router compares that with the tab's URL to
// choose between "focus + sync in place" and "navigate (reload)".
function syncCycleUrl(cycleId) {
  if (!cycleId) return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get("cycle") === cycleId) return;
    url.searchParams.set("cycle", cycleId);
    window.history.replaceState(null, "", url);
  } catch {}
}

function renderCycleTabs() {
  syncCycleUrl(state.activeCycleId);
  const fragment = document.createDocumentFragment();
  elements.cycleTabs.innerHTML = "";

  mapData.cycles.forEach((cycle) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = cycle.id === state.activeCycleId ? "active" : "";
    button.setAttribute("aria-pressed", String(cycle.id === state.activeCycleId));
    button.textContent = cycle.label;
    button.addEventListener("click", () => {
      clearPendingAdversarySpawn();
      state.activeCycleId = cycle.id;
      syncCycleUrl(cycle.id);
      saveState();
      focusArgoAfterNextRender();
      render();
    });
    fragment.appendChild(button);
  });

  elements.cycleTabs.appendChild(fragment);
}

function renderControls() {
  const cycle = activeCycle();
  const cycleState = activeCycleState();
  const effectiveArgoTileId = argoTileId(cycleState);
  const currentTileExists = cycle.tiles.some((tile) => tile.id === effectiveArgoTileId);

  if (currentTileExists) {
    cycleState.currentTile = effectiveArgoTileId;
    cycleState.tokens.AG = effectiveArgoTileId;
  } else {
    cycleState.currentTile = "";
    cycleState.tokens.AG = "";
  }

  elements.currentTileSelect.innerHTML = '<option value="">未设置当前位置</option>';
  cycle.tiles.forEach((tile) => {
    const option = document.createElement("option");
    option.value = tile.id;
    option.textContent = tile.label;
    elements.currentTileSelect.appendChild(option);
  });

  elements.currentTileSelect.value = cycleState.currentTile;
  elements.searchInput.value = state.query;
  elements.revealTileButton.hidden = state.activeCycleId === "c5";
  elements.revealUnderwaterTileButton.hidden = state.activeCycleId !== "c5";
  elements.revealSurfaceTileButton.hidden = state.activeCycleId !== "c5";
  elements.mapZoomInput.value = String(state.mapZoom);
  elements.mapZoomValue.textContent = `${state.mapZoom}%`;
  elements.showBackToggle.checked = state.showBack;
  if (elements.hideUnknownToggle) elements.hideUnknownToggle.checked = state.hideUnknown;
  elements.showAdjacencyToggle.checked = state.showAdjacency;
  if (elements.showGridToggle) elements.showGridToggle.checked = state.showGrid;
  if (elements.markCurrentButton) elements.markCurrentButton.disabled = !cycleState.currentTile;
  renderScoutControls(cycleState);
  renderTitanXTrack(cycleState);
}

function renderTitanXTrack(cycleState) {
  const isCycleFive = state.activeCycleId === "c5";
  elements.titanXTrack.hidden = !isCycleFive;
  elements.adMoveButton.textContent = isCycleFive ? "推进" : "移动";
  elements.adMoveButton.title = isCycleFive ? "激活探索指示物：泰坦 X 追踪指示物向左移动一格" : "";
  if (!isCycleFive) {
    elements.adMoveButton.disabled = false;
    return;
  }

  const position = cycleState.titanXTrackPosition;
  elements.adMoveButton.disabled = position == null || position <= 1;
  elements.titanXRetreatButton.disabled = position == null || position >= 7;
  elements.titanXTrackStatus.textContent = position == null ? "未生成" : `位置 ${position}`;
  elements.titanXTrackSpaces.replaceChildren();
  for (let space = 1; space <= 7; space += 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `titan-x-track-space${space === position ? " active" : ""}${space === 3 || space === 6 ? " trigger" : ""}`;
    button.textContent = String(space);
    button.title = space === 3 || space === 6 ? `经过 ${space} 时放置泰坦 X 航行模型` : `追踪轨 ${space}`;
    button.setAttribute("aria-label", `泰坦 X 追踪轨 ${space}${space === position ? "，当前位置" : ""}`);
    button.setAttribute("aria-pressed", String(space === position));
    button.disabled = position == null;
    button.addEventListener("click", () => setTitanXTrackPosition(space));
    elements.titanXTrackSpaces.appendChild(button);
  }
}

function renderScoutControls(cycleState = activeCycleState()) {
  const scoutTileId = scoutPlacedTileId(cycleState);
  const rebuild = scoutRebuildByCycle[state.activeCycleId];
  elements.scoutCount.textContent = `${cycleState.tokens.hsCount}${rebuild ? ` · 重建中，D${rebuild.dueDay} 到期` : ""}`;
  elements.hsProduceButton.disabled = cycleState.tokens.hsCount > 0 || Boolean(rebuild);
  elements.hsRecallButton.disabled = !scoutTileId;
  elements.hsDestroyButton.disabled = cycleState.tokens.hsCount <= 0;
}

function renderSummary(filteredCount) {
  const cycle = activeCycle();
  const cycleState = activeCycleState();
  const exploredCount = cycle.tiles.filter((tile) => cycleState.explored[tile.id]).length;
  const current = cycle.tiles.find((tile) => tile.id === cycleState.currentTile);
  const sandstorms = edgeMarkerPlacements(cycleState, "sandstorm");

  elements.cycleTitle.textContent = cycle.label;
  elements.cycleMeta.textContent = [
    `${cycle.tiles.length} 块地图`,
    `已探索 ${exploredCount}`,
    current ? `当前位置 ${current.label}` : "未设置当前位置",
    cycle.id === "c5" && cycleState.titanXTrackPosition != null
      ? `泰坦 X 追踪轨 ${cycleState.titanXTrackPosition}${cycleState.tokens.AD ? ` / 航行模型 ${cycleState.tokens.AD}` : ""}`
      : (cycleState.tokens.AD ? `仇敌 ${cycleState.tokens.AD}` : "仇敌未在地图上"),
    `侦察船 ${cycleState.tokens.hsCount}${scoutPlacedTileId(cycleState) ? " / 已派出" : ""}`,
    sandstorms.length
      ? `沙尘暴 ${sandstorms.map(({ tileId, direction }) => `${tileId} ${edgeDirectionLabels[direction]}`).join("、")}`
      : "",
    filteredCount !== cycle.tiles.length ? `当前显示 ${filteredCount}` : "",
  ].filter(Boolean).join(" / ");
}

function renderTiles() {
  const cycle = activeCycle();
  const cycleState = activeCycleState();
  const query = state.query.trim().toLowerCase();
  const effectiveArgoTileId = argoTileId(cycleState);
  const layout = displayLayout(cycle);
  const tileWidth = layout.tileWidth;
  const mapWidth = layout.width;
  const mapHeight = layout.height;
  elements.tileGrid.className = `tile-grid cycle-${cycle.id}`;
  elements.tileGrid.style.setProperty("--map-ratio", `${mapWidth} / ${mapHeight}`);
  elements.tileGrid.style.setProperty("--map-zoom", `${state.mapZoom}%`);
  elements.tileGrid.style.setProperty("--map-cols", String(mapWidth));
  elements.tileGrid.style.setProperty("--map-rows", String(mapHeight));
  const visibleUnknownTileIds = state.hideUnknown ? visibleTileIdsForUnknownFilter(cycle, cycleState) : null;

  const tiles = cycle.tiles.filter((tile) => {
    if (query && tileMatchesQuery(tile, query)) return true;
    const isSpawnCandidate = pendingAdversarySpawnCandidates.has(tile.id);
    const isAdversaryTile = cycleState.tokens.AD === tile.id;
    const isArgoTile = tile.id === effectiveArgoTileId;
    const hasCloudChaseCard = Boolean(globalThis.ATO_C4_CLOUD_CHASE?.placementForTile(cycleState, tile.id));
    const hasNote = Boolean((cycleState.tileNotes?.[tile.id] || "").trim());
    const previewRevealed = tilePreviewRevealedByMarker(tile.id, cycleState);
    const matchesUnknownFilter = !visibleUnknownTileIds || visibleUnknownTileIds.has(tile.id)
      || isSpawnCandidate || isArgoTile || isAdversaryTile || hasCloudChaseCard || hasNote || previewRevealed;
    return (!query || isSpawnCandidate || isArgoTile || isAdversaryTile)
      && matchesUnknownFilter;
  });

  elements.tileGrid.innerHTML = "";
  if (!tiles.length) {
    elements.tileGrid.innerHTML = '<div class="empty">没有符合条件的地图板块。</div>';
    renderSummary(0);
    return;
  }

  const fragment = document.createDocumentFragment();
  if (state.showGrid) {
    const gridOverlay = document.createElement("div");
    gridOverlay.className = "map-grid-overlay";
    gridOverlay.setAttribute("aria-hidden", "true");
    fragment.appendChild(gridOverlay);
  }
  tiles.forEach((tile) => {
    const explored = Boolean(cycleState.explored[tile.id]);
    const previewRevealed = tilePreviewRevealedByMarker(tile.id, cycleState);
    const revealedUnexplored = !explored && previewRevealed;
    const previewRevealLabels = tilePreviewRevealLabels(tile.id, cycleState);
    const current = effectiveArgoTileId === tile.id;
    const tileTokens = getTileTokens(tile.id, cycleState);
    const tileEdgeTokens = getTileEdgeTokens(tile.id, cycleState);
    const cloudChaseCard = globalThis.ATO_C4_CLOUD_CHASE?.placementForTile(cycleState, tile.id) || null;
    const isSpawnCandidate = pendingAdversarySpawnCandidates.has(tile.id);
    const hasNote = Boolean((cycleState.tileNotes?.[tile.id] || "").trim());
    const article = document.createElement("article");
    article.className = `tile-card${current ? " current" : ""}${explored ? " explored" : ""}${revealedUnexplored ? " revealed-unexplored" : ""}${hasNote ? " has-note" : ""}${cloudChaseCard ? " has-cloud-chase-card" : ""}${isSpawnCandidate ? " ad-spawn-candidate" : ""}${state.showAdjacency ? " show-adjacency" : ""}`;
    article.dataset.id = tile.id;
    const position = layout.position(tile);
    article.style.left = `${((position.x || 0) / mapWidth) * 100}%`;
    article.style.top = `${((position.y || 0) / mapHeight) * 100}%`;
    article.style.width = `${(tileWidth / mapWidth) * 100}%`;
    article.title = tileTooltip(tile, current, explored, hasNote, previewRevealLabels, cloudChaseCard);

    const assets = tileAssets(tile, cycleState);
    const c5Covered = cycle.id === "c5"
      && (state.showBack || (!explored && !previewRevealed));
    // Unrevealed C5 cards follow Argo's depth, regardless of a destination's
    // remembered face. Revealed cards continue to use their own saved face.
    const c5CoverSource = cycleState.tileVariants?.[effectiveArgoTileId] === "alternate"
      ? tile.back : tile.front;
    const imageSrc = (!state.showBack && (explored || previewRevealed)) || !assets.back ? assets.front : assets.back;
    const imageMarkup = c5Covered
      ? window.ATO_MAP_ARTWORK?.coverMarkup(c5CoverSource, tile.label)
        || `<span class="tile-back-fallback" role="img" aria-label="未揭示地图 ${escapeHtml(tile.label)}">${escapeHtml(tile.label)}</span>`
      : window.ATO_MAP_ARTWORK
        ? window.ATO_MAP_ARTWORK.markup(imageSrc, tile.label)
        : `<img src="${escapeHtml(imageSrc)}" alt="${escapeHtml(tile.label)}">`;
    article.innerHTML = `
      <div class="tile-image">
        ${imageMarkup}
      </div>
      ${revealedUnexplored ? '<span class="tile-unexplored-marker" title="未探索" aria-label="未探索"></span>' : ""}
      ${renderVariantToggle(tile, cycleState, !c5Covered)}
      ${renderTileNoteMarker(hasNote)}
      ${renderTileTokens(tileTokens)}
      ${typeof renderCloudChaseMarker === "function" ? renderCloudChaseMarker(cloudChaseCard) : ""}
      ${renderTileEdgeTokens(tileEdgeTokens)}
      ${renderAdjacencyLabels(tile)}
    `;
    fragment.appendChild(article);
  });

  elements.tileGrid.appendChild(fragment);
  upgradeCloudChaseFaces(elements.tileGrid);
  renderSummary(tiles.length);
}

function displayLayout(cycle) {
  return window.ATO_NEMESIS_PATH.displayLayout(cycle);
}

function tileAssets(tile, cycleState = activeCycleState()) {
  if (state.activeCycleId === "c5" && cycleState.tileVariants?.[tile.id] === "alternate" && tile.back) {
    return {
      ...tile,
      front: tile.back,
      back: tile.front,
    };
  }
  const alternate = state.activeCycleId === "c1" && cycleState.tileVariants?.[tile.id] === "alternate"
    ? c1AlternateTileAssets[tile.id]
    : null;
  return alternate || tile;
}

function effectiveTile(tile, cycleState = activeCycleState()) {
  return window.ATO_NEMESIS_PATH.effectiveTile(activeCycle(), cycleState, tile);
}

function tileConnectsTo(tile, targetId) {
  return ["left", "right", "up", "down"].some((direction) => tile.neighbors?.[direction] === targetId)
    || Object.values(tile.exits || {}).includes(targetId);
}

function renderVariantToggle(tile, cycleState = activeCycleState(), faceVisible = true) {
  const isC1Variant = state.activeCycleId === "c1" && Boolean(c1AlternateTileAssets[tile.id]);
  const isC5DoubleSided = state.activeCycleId === "c5" && Boolean(tile.back);
  if ((!isC1Variant && !isC5DoubleSided) || (isC5DoubleSided && !faceVisible)) return "";
  const alternate = cycleState.tileVariants?.[tile.id] === "alternate";
  if (isC5DoubleSided) {
    const targetSide = alternate ? "A" : "B";
    const currentSide = alternate ? "B" : "A";
    const action = alternate ? "下潜" : "上浮";
    const currentIcon = alternate ? "./images/c5-face-a.png" : "./images/c5-face-b.png";
    return `<button class="tile-variant-toggle c5-face-toggle${alternate ? " active" : ""}" type="button" data-variant-tile="${escapeHtml(tile.id)}" title="${action}（切换到 ${targetSide} 面）" aria-label="当前 ${currentSide} 面，${action}，切换到 ${targetSide} 面"><img src="${currentIcon}?v=c5-approved-320-20261017" alt="" aria-hidden="true"></button>`;
  }
  return `<button class="tile-variant-toggle${alternate ? " active" : ""}" type="button" data-variant-tile="${escapeHtml(tile.id)}" title="${alternate ? "切换为标准版" : "切换为替代版"}" aria-label="${alternate ? "切换为标准版" : "切换为替代版"}">替</button>`;
}

function toggleTileVariant(tileId) {
  const tile = activeCycle().tiles.find((item) => item.id === tileId);
  const canToggleC1 = state.activeCycleId === "c1" && Boolean(c1AlternateTileAssets[tileId]);
  const canToggleC5 = state.activeCycleId === "c5" && Boolean(tile?.back);
  if (!canToggleC1 && !canToggleC5) return;
  const cycleState = activeCycleState();
  pushUndo();
  cycleState.tileVariants ||= {};
  if (cycleState.tileVariants[tileId] === "alternate") {
    delete cycleState.tileVariants[tileId];
  } else {
    cycleState.tileVariants[tileId] = "alternate";
  }
  saveState();
  renderTiles();
}

function cloudChaseClueCard(code) {
  return (window.ATO_CLUE_DATA?.cards || []).find((card) => card.code === code) || null;
}

function cloudChaseMarkerDescription(placement) {
  if (!placement) return "";
  const printed = globalThis.ATO_C4_CLOUD_CHASE?.directionLabel(placement.printedDirection) || "";
  const moved = globalThis.ATO_C4_CLOUD_CHASE?.directionLabel(placement.direction) || "";
  const fallback = placement.fallback === "reverse"
    ? "，按规则改走反向"
    : placement.fallback === "nearest"
      ? "，按规则改走最近未探索板块"
      : "";
  return `云端追逐 ${placement.code}：牌面${printed}，云船${moved}${fallback}`;
}

function renderCloudChaseMarker(placement) {
  if (!placement) return "";
  const code = String(placement.code || "");
  const title = `${cloudChaseMarkerDescription(placement)}；点击放大查看卡面`;
  const image = cloudChaseFaceOf(code);
  return `<div class="tile-cloud-chase" data-cloud-chase-card="${escapeHtml(code)}" role="button" tabindex="0" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">
    ${image ? `<img src="${escapeHtml(image)}" alt="" data-chase-face="${escapeHtml(code)}">` : ""}
  </div>`;
}

function tileTooltip(tile, current, explored, hasNote = false, previewRevealLabels = [], cloudChaseCard = null) {
  tile = effectiveTile(tile);
  const neighbors = tile.neighbors || {};
  const exitLabels = Object.entries(tile.exits || {}).map(([exit, target]) => `${exit} ${target}`);
  return [
    tile.label,
    current ? "当前位置" : "",
    explored ? "已探索" : previewRevealLabels.length ? "未探索" : "",
    !explored ? previewRevealLabels.join(" / ") : "",
    hasNote ? "有地图笔记" : "",
    cloudChaseMarkerDescription(cloudChaseCard),
    `上 ${neighbors.up || "-"}`,
    `下 ${neighbors.down || "-"}`,
    `左 ${neighbors.left || "-"}`,
    `右 ${neighbors.right || "-"}`,
    ...exitLabels,
  ].filter(Boolean).join(" / ");
}

function renderAdjacencyLabels(tile) {
  if (!state.showAdjacency) return "";
  tile = effectiveTile(tile);
  const exits = tile.exits || {};
  const neighbors = tile.neighbors || {};
  const standard = [
    ["TOP_MIDDLE", "top", "T", neighbors.up],
    ["RIGHT_MIDDLE", "right", "R", neighbors.right],
    ["BOTTOM_MIDDLE", "bottom", "B", neighbors.down],
    ["LEFT_MIDDLE", "left", "L", neighbors.left],
  ];
  const badges = standard
    .map(([exit, position, shortLabel, neighborTarget]) => {
      const target = exits[exit] || neighborTarget || "";
      if (!target) return "";
      const mismatch = exits[exit] && neighborTarget && exits[exit] !== neighborTarget;
      return `<span class="adjacency-badge adjacency-${position}${mismatch ? " mismatch" : ""}">${escapeHtml(shortLabel)}:${escapeHtml(target)}</span>`;
    })
    .filter(Boolean);

  const special = Object.entries(exits)
    .filter(([exit]) => !["TOP_MIDDLE", "RIGHT_MIDDLE", "BOTTOM_MIDDLE", "LEFT_MIDDLE"].includes(exit))
    .map(([exit, target]) => `<span class="adjacency-badge adjacency-special">${escapeHtml(exit)}:${escapeHtml(target)}</span>`);

  if (!badges.length && !special.length) return "";
  return `<div class="adjacency-labels" aria-hidden="true">${badges.join("")}${special.join("")}</div>`;
}
function renderTileNoteMarker(hasNote) {
  return hasNote ? '<span class="tile-note-marker" aria-label="有地图笔记"></span>' : "";
}

function getTileTokens(tileId, cycleState) {
  const tokens = [];
  if (cycleState.tokens?.AG === tileId || cycleState.currentTile === tileId) tokens.push("AG");
  if (cycleState.tokens?.AD === tileId) tokens.push("AD");
  const markers = cycleState.tokens?.markers?.[tileId] || {};
  Object.keys(markers).forEach((tokenId) => {
    if (markers[tokenId] && tokenAssetById[tokenId]) tokens.push(tokenId);
  });
  return [...new Set(tokens)];
}

function renderTileTokens(tokenIds) {
  if (!tokenIds.length) return "";
  const icons = tokenIds.map((tokenId) => {
    const token = tokenAssetById[tokenId];
    if (!token?.path) return "";
    return `<img class="map-token token-${escapeHtml(tokenId.toLowerCase())}${token.square ? " token-square" : ""}" src="${escapeHtml(token.path)}" alt="${escapeHtml(token.label)}">`;
  }).join("");
  return `<div class="tile-tokens">${icons}</div>`;
}

function getTileEdgeTokens(tileId, cycleState) {
  const markers = cycleState.tokens?.edgeMarkers?.[tileId] || {};
  return Object.entries(markers).flatMap(([tokenId, savedDirections]) => {
    if (!tokenAssetById[tokenId]?.edge) return [];
    const directions = Array.isArray(savedDirections) ? savedDirections : [savedDirections];
    return directions
      .filter((direction) => edgeDirections.includes(direction))
      .map((direction) => ({ tokenId, direction }));
  });
}

function renderTileEdgeTokens(edgeTokens) {
  if (!edgeTokens.length) return "";
  const icons = edgeTokens.map(({ tokenId, direction }) => {
    const token = tokenAssetById[tokenId];
    if (!token?.path) return "";
    const label = `${token.label}（${edgeDirectionLabels[direction]}）`;
    return `<img class="map-edge-token edge-${escapeHtml(direction)}" src="${escapeHtml(token.path)}" alt="${escapeHtml(label)}" title="${escapeHtml(label)}">`;
  }).join("");
  return `<div class="tile-edge-tokens">${icons}</div>`;
}

function render() {
  document.body.dataset.cycle = state.activeCycleId;
  renderCycleTabs();
  window.ATO_CYCLE_SYMBOLS?.prependModuleLogo(document.querySelector("#mapTitle"), "map", "../");
  renderTokenPalette();
  renderControls();
  renderUndoControl();
  renderCloudChasePanel();
  renderTiles();
  focusArgoIfNeeded();
}

function focusArgoAfterNextRender(attempts = 8) {
  shouldFocusArgoAfterRender = true;
  focusArgoAttempts = Math.max(focusArgoAttempts, attempts);
}

function focusArgoIfNeeded() {
  if (!shouldFocusArgoAfterRender) return;
  shouldFocusArgoAfterRender = false;
  scheduleArgoFocus();
}

function scheduleArgoFocus() {
  const generation = argoFocusGeneration;
  const focus = () => scrollArgoIntoView(generation);
  window.requestAnimationFrame(focus);
  [80, 180, 360, 720, 1200].forEach((delay) => {
    window.setTimeout(focus, delay);
  });
}

function scrollArgoIntoView(generation) {
  if (generation !== argoFocusGeneration) return;
  if (secondScreenMode && secondScreenManualScroll) return;
  const targetTileId = argoTileId();
  const currentTile = elements.tileGrid.querySelector(".tile-card.current")
    || [...elements.tileGrid.querySelectorAll(".tile-card[data-id]")].find((tile) => tile.dataset.id === targetTileId);
  if (!currentTile) {
    retryFocusArgo();
    return;
  }
  centerMapViewportOnArgo(currentTile);

  const tileRect = currentTile.getBoundingClientRect();
  const stickyRect = document.querySelector(".sticky-actions")?.getBoundingClientRect();
  const stickyHeight = Math.max(0, stickyRect?.height || 0);
  const availableTop = stickyHeight;
  const availableHeight = Math.max(160, window.innerHeight - stickyHeight);
  const targetCenterY = availableTop + (availableHeight / 2);
  const tileCenterY = tileRect.top + (tileRect.height / 2);
  const scrollingElement = document.scrollingElement || document.documentElement;
  const nextScrollTop = scrollingElement.scrollTop + tileCenterY - targetCenterY;

  scrollingElement.scrollTo({
    top: Math.max(0, nextScrollTop),
    left: 0,
    behavior: "auto",
  });

  const settledRect = currentTile.getBoundingClientRect();
  if (settledRect.bottom <= stickyHeight || settledRect.top >= window.innerHeight) retryFocusArgo();
}

function centerMapViewportOnArgo(tile = null) {
  if (secondScreenMode && secondScreenManualScroll) return;
  const viewport = elements.tileGridViewport;
  if (!viewport) return;
  const targetTileId = argoTileId();
  const currentTile = tile
    || elements.tileGrid.querySelector(".tile-card.current")
    || [...elements.tileGrid.querySelectorAll(".tile-card[data-id]")].find((item) => item.dataset.id === targetTileId);
  if (!currentTile) return;

  const viewportRect = viewport.getBoundingClientRect();
  const tileRect = currentTile.getBoundingClientRect();
  const targetLeft = viewport.scrollLeft
    + tileRect.left - viewportRect.left
    + (tileRect.width / 2)
    - (viewport.clientWidth / 2);
  const targetTop = viewport.scrollTop
    + tileRect.top - viewportRect.top
    + (tileRect.height / 2)
    - (viewport.clientHeight / 2);

  viewport.scrollTo({
    left: Math.max(0, targetLeft),
    top: Math.max(0, targetTop),
    behavior: "auto",
  });
}

function retryFocusArgo() {
  if (focusArgoAttempts <= 0) return;
  focusArgoAttempts -= 1;
  const generation = argoFocusGeneration;
  window.setTimeout(() => scrollArgoIntoView(generation), 80);
}

function setCurrentTile(tileId, reveal = true, recordUndo = true) {
  clearPendingAdversarySpawn();
  const cycleState = activeCycleState();
  if (recordUndo) pushUndo();
  if (reveal) inheritCycleFiveTileFace(cycleState, tileId);
  syncDepartedLandmarkMarkers(cycleState, tileId);
  cycleState.currentTile = tileId;
  cycleState.tokens.AG = tileId;
  if (tileId && reveal) markTileRevealed(cycleState, tileId);
  if (tileId && cycleState.tokens.AD === tileId) {
    triggerAdversaryBattle();
    return;
  }
  saveState();
  focusArgoAfterNextRender();
  render();
}

function placeToken(tileId) {
  clearPendingAdversarySpawn();
  const tokenId = state.selectedToken || "AG";

  const cycleState = activeCycleState();

  if (tokenId === "mark_explored") {
    pushUndo();
    const resolved = globalThis.ATO_C4_CLOUD_CHASE?.resolveTile(cycleState, tileId);
    if (typeof noteCloudChaseResolved === "function") noteCloudChaseResolved(resolved, tileId);
    cycleState.explored[tileId] = true;
    if (cycleState.previewRevealed) delete cycleState.previewRevealed[tileId];
    if (cycleState.exploredDays) delete cycleState.exploredDays[tileId];
    if (cycleState.explorationEntries) delete cycleState.explorationEntries[tileId];
    if (cycleState.latestRevealedTile === tileId) cycleState.latestRevealedTile = "";
    state.showBack = false;
  } else if (tokenId === "AG") {
    pushUndo();
    inheritCycleFiveTileFace(cycleState, tileId);
    syncDepartedLandmarkMarkers(cycleState, tileId);
    cycleState.currentTile = tileId;
    cycleState.tokens.AG = tileId;
    markTileRevealed(cycleState, tileId);
    if (tileId && cycleState.tokens.AD === tileId) {
      triggerAdversaryBattle();
      return;
    }
  } else if (tokenId === "AD") {
    pushUndo();
    cycleState.tokens.AD = cycleState.tokens.AD === tileId ? "" : tileId;
    // 手动把仇敌模型放到地图上，等于本循环的宿敌已经登场；探索卡的追踪标记从此才结算。
    if (cycleState.tokens.AD) cycleState.adversaryIntroduced = true;
    if (cycleState.tokens.AD && cycleState.tokens.AD === cycleState.currentTile) {
      triggerAdversaryBattle();
      return;
    }
  } else if (tokenId === "hs") {
    if (cycleState.tokens.hsCount <= 0) {
      window.alert("没有可用的侦察船。请先生产侦察船。");
      return;
    }
    pushUndo();
    if (scoutPlacedTileId(cycleState) === tileId) {
      removeMarkerEverywhere(cycleState, "hs");
    } else {
      moveMarkerToTile(cycleState, "hs", tileId);
    }
  } else if (tokenAssetById[tokenId]?.edge) {
    const direction = edgeDirections.includes(state.selectedEdgeDirection)
      ? state.selectedEdgeDirection
      : "up";
    pushUndo();
    cycleState.tokens.edgeMarkers[tileId] ||= {};
    const directions = cycleState.tokens.edgeMarkers[tileId][tokenId] || [];
    if (directions.includes(direction)) {
      cycleState.tokens.edgeMarkers[tileId][tokenId] = directions.filter((item) => item !== direction);
      if (!cycleState.tokens.edgeMarkers[tileId][tokenId].length) {
        delete cycleState.tokens.edgeMarkers[tileId][tokenId];
      }
      if (!Object.keys(cycleState.tokens.edgeMarkers[tileId]).length) {
        delete cycleState.tokens.edgeMarkers[tileId];
      }
    } else {
      cycleState.tokens.edgeMarkers[tileId][tokenId] = [...directions, direction];
    }
  } else {
    pushUndo();
    const alreadyPlacedHere = Boolean(cycleState.tokens.markers[tileId]?.[tokenId]);
    if (tokenAssetById[tokenId]?.unique && !alreadyPlacedHere) {
      removeMarkerEverywhere(cycleState, tokenId);
    }
    cycleState.tokens.markers[tileId] ||= {};
    cycleState.tokens.markers[tileId][tokenId] = !alreadyPlacedHere;
    if (!cycleState.tokens.markers[tileId][tokenId]) delete cycleState.tokens.markers[tileId][tokenId];
    if (!Object.keys(cycleState.tokens.markers[tileId]).length) delete cycleState.tokens.markers[tileId];
  }

  saveState();
  if (tokenId === "AG") focusArgoAfterNextRender();
  render();
}

function tileById(tileId) {
  return activeCycle().tiles.find((tile) => tile.id === tileId);
}

function openTileNote(tileId) {
  const tile = tileById(tileId);
  const cycleState = activeCycleState();
  editingNoteTileId = tileId;
  elements.tileNoteTitle.textContent = tile ? `地图笔记：${tile.label}` : `地图笔记：${tileId}`;
  elements.tileNoteInput.value = cycleState.tileNotes?.[tileId] || "";
  elements.deleteNoteButton.disabled = !elements.tileNoteInput.value.trim();

  if (typeof elements.tileNoteDialog.showModal === "function") {
    elements.tileNoteDialog.showModal();
  } else {
    elements.tileNoteDialog.setAttribute("open", "");
  }
  elements.tileNoteInput.focus();
}

function closeTileNote() {
  editingNoteTileId = "";
  elements.tileNoteDialog.close();
}

function saveTileNote() {
  if (!editingNoteTileId) return;
  const cycleState = activeCycleState();
  const note = elements.tileNoteInput.value.trim();
  const previousNote = (cycleState.tileNotes?.[editingNoteTileId] || "").trim();
  if (note === previousNote) {
    closeTileNote();
    return;
  }
  pushUndo();
  cycleState.tileNotes ||= {};
  if (note) {
    cycleState.tileNotes[editingNoteTileId] = note;
  } else {
    delete cycleState.tileNotes[editingNoteTileId];
  }
  saveState();
  closeTileNote();
  renderTiles();
}

function deleteTileNote() {
  if (!editingNoteTileId) return;
  const cycleState = activeCycleState();
  if (!cycleState.tileNotes?.[editingNoteTileId]) return;
  pushUndo();
  if (cycleState.tileNotes) delete cycleState.tileNotes[editingNoteTileId];
  saveState();
  closeTileNote();
  renderTiles();
}

function toggleExplored(tileId) {
  clearPendingAdversarySpawn();
  const cycleState = activeCycleState();
  pushUndo();
  if (cycleState.explored[tileId]) {
    delete cycleState.explored[tileId];
    if (cycleState.exploredDays) delete cycleState.exploredDays[tileId];
    if (cycleState.latestRevealedTile === tileId) cycleState.latestRevealedTile = "";
  } else {
    markTileExplored(cycleState, tileId);
  }
  saveState();
  render();
}

function markCurrentExplored() {
  clearPendingAdversarySpawn();
  const cycleState = activeCycleState();
  if (!cycleState.currentTile) return;
  pushUndo();
  markTileExplored(cycleState, cycleState.currentTile);
  saveState();
  render();
}

function tileMatchesQuery(tile, query) {
  return [tile.id, tile.label, tile.source].some((value) => String(value || "").toLowerCase().includes(query));
}

function scrollToMapTile(tileId) {
  const tile = [...elements.tileGrid.querySelectorAll(".tile-card[data-id]")]
    .find((element) => element.dataset.id === tileId);
  if (!tile) return;
  // Discard pending Argo focus callbacks so they cannot scroll away from the lookup result.
  shouldFocusArgoAfterRender = false;
  focusArgoAttempts = 0;
  argoFocusGeneration += 1;
  tile.scrollIntoView({ block: "center", inline: "center" });
}

function searchTilesById() {
  state.query = elements.searchInput.value;
  saveState();
  renderTiles();
  const query = state.query.trim().toLowerCase();
  if (!query) return;
  const tiles = activeCycle().tiles;
  const match = tiles.find((tile) => tile.id.toLowerCase() === query)
    || tiles.find((tile) => tileMatchesQuery(tile, query));
  if (match) scrollToMapTile(match.id);
}

function clearSearchWhenInputEmpty() {
  if (elements.searchInput.value.trim() || !state.query) return;
  state.query = "";
  saveState();
  renderTiles();
}

function revealTilePreviewById(face) {
  clearPendingAdversarySpawn();
  const tileId = String(elements.searchInput.value || "").trim().toUpperCase();
  if (!tileId) {
    window.alert("请输入要揭示的板块 ID。");
    return;
  }
  const tile = activeCycle().tiles.find((item) => item.id.toUpperCase() === tileId);
  if (!tile) {
    window.alert(`当前 Cycle 没有板块 ${tileId}。`);
    return;
  }
  const cycleState = activeCycleState();
  if (cycleState.explored[tile.id]) {
    window.alert(`${tile.label} 已探索。`);
  } else {
    pushUndo();
    cycleState.previewRevealed ||= {};
    if (state.activeCycleId === "c5" && (face === "underwater" || face === "surface")) {
      cycleState.tileVariants ||= {};
      if (face === "surface") cycleState.tileVariants[tile.id] = "alternate";
      else delete cycleState.tileVariants[tile.id];
    }
    cycleState.previewRevealed[tile.id] = true;
    // 云端追逐：追牌跟着板块一起揭开，必须先移除再提示结算卡面。
    const resolved = globalThis.ATO_C4_CLOUD_CHASE?.resolveTile(cycleState, tile.id);
    if (typeof noteCloudChaseResolved === "function") noteCloudChaseResolved(resolved, tile.id);
  }
  state.query = "";
  elements.searchInput.value = "";
  saveState();
  render();
  scrollToMapTile(tile.id);
}

function clearCycleExplored() {
  clearPendingAdversarySpawn();
  const cycle = activeCycle();
  if (!window.confirm(`清空 ${cycle.label} 的已探索标记和当前位置吗？`)) return;
  pushUndo();
  state.cycles[state.activeCycleId] = defaultCycleState();
  saveState();
  render();
}

function autoPlaceOdysseySupplies() {
  clearPendingAdversarySpawn();
  const cycle = activeCycle();
  const cycleState = activeCycleState();
  const argoId = argoTileId(cycleState);
  const argoTile = cycle.tiles.find((tile) => tile.id === argoId);
  if (!argoTile) {
    window.alert("请先设置 AG/当前位置，再自动放置后日奥德赛补给。");
    return;
  }

  const existingSupplyCount = Object.values(cycleState.tokens.markers || {}).reduce((count, markers) => {
    return count + odysseySupplyTokenIds.filter((tokenId) => markers?.[tokenId]).length;
  }, 0);
  if (existingSupplyCount && !window.confirm(`当前地图已有 ${existingSupplyCount} 枚后日奥德赛补给。要清除并重新放置吗？`)) return;

  const layout = displayLayout(cycle);
  const argoPosition = layout.position(argoTile);
  const candidates = cycle.tiles
    .filter((tile) => cycleState.explored[tile.id]
      && adventureTileTagIds.some((tagId) => tileHasTag(cycle.id, tile.id, tagId)))
    .map((tile) => {
      const position = layout.position(tile);
      return {
        tile,
        distance: Math.abs(Number(position.x || 0) - Number(argoPosition.x || 0))
          + Math.abs(Number(position.y || 0) - Number(argoPosition.y || 0)),
      };
    })
    .sort((a, b) => a.distance - b.distance || a.tile.id.localeCompare(b.tile.id));

  if (!candidates.length) {
    window.alert("当前 Cycle 没有已翻开且已标记冒险图标的板块。");
    return;
  }

  const pool = shuffled(odysseySupplyPool);
  const placements = Math.min(pool.length, candidates.length);
  if (placements < pool.length && !window.confirm(`只找到 ${placements} 个冒险图标，少于 ${pool.length} 枚补给。要继续放置可用数量吗？`)) return;

  pushUndo();
  removeOdysseySupplyMarkers(cycleState);
  for (let index = 0; index < placements; index += 1) {
    const tokenId = pool[index];
    const tileId = candidates[index].tile.id;
    cycleState.tokens.markers[tileId] ||= {};
    cycleState.tokens.markers[tileId][tokenId] = true;
  }
  saveState();
  render();
}

function removeOdysseySupplyMarkers(cycleState) {
  Object.keys(cycleState.tokens.markers || {}).forEach((tileId) => {
    const markers = cycleState.tokens.markers[tileId];
    odysseySupplyTokenIds.forEach((tokenId) => delete markers[tokenId]);
    if (!Object.keys(markers).length) delete cycleState.tokens.markers[tileId];
  });
}

function shuffled(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function moveAdversary() {
  clearPendingAdversarySpawn();
  if (state.activeCycleId === "c5") {
    const position = activeCycleState().titanXTrackPosition;
    if (position != null) setTitanXTrackPosition(position - 1);
    return;
  }
  const cycleState = activeCycleState();
  const startId = cycleState.tokens.AD;
  const targetId = cycleState.currentTile;
  if (!startId || !targetId) return;

  if (startId === targetId) {
    triggerAdversaryBattle(true);
    return;
  }

  const path = shortestPlacedPath(startId, targetId);
  if (path.length >= 2) {
    pushUndo();
    cycleState.tokens.AD = path[1];
  }

  if (cycleState.tokens.AD === targetId) {
    triggerAdversaryBattle();
    return;
  }
  saveState();
  render();
}

function spawnAdversary() {
  clearPendingAdversarySpawn();
  const cycleState = activeCycleState();
  if (state.activeCycleId === "c5") {
    pushUndo();
    cycleState.titanXTrackPosition = 7;
    cycleState.tokens.AD = "";
    cycleState.adversaryIntroduced = true;
    saveState();
    render();
    return;
  }
  const targetId = cycleState.currentTile;
  if (!targetId) {
    window.alert("请先设置 AG/当前位置。");
    return;
  }
  const exact = window.ATO_NEMESIS_PATH.spawnCandidates(activeCycle(), cycleState);
  if (!exact.length) {
    window.alert("没有距离阿尔戈号正好 4 格的已揭示地图板块。");
    return;
  }

  if (exact.length === 1) {
    placeAdversary(exact[0].id);
    return;
  }

  pendingAdversarySpawnCandidates = new Set(exact.map((tile) => tile.id));
  saveState();
  renderTiles();
  window.alert("有多个符合条件的板块，请点击高亮板块生成仇敌。");
}

function titanXAdjacentTileCandidates(cycleState) {
  const argoId = argoTileId(cycleState);
  const argoTile = activeCycle().tiles.find((tile) => tile.id === argoId);
  if (!argoTile) return [];
  const effectiveArgoTile = effectiveTile(argoTile, cycleState);
  const adjacent = activeCycle().tiles.filter((tile) => {
    if (tile.id === argoId) return false;
    const effectiveCandidate = effectiveTile(tile, cycleState);
    return Object.values(effectiveArgoTile.neighbors || {}).includes(tile.id)
      || Object.values(effectiveCandidate.neighbors || {}).includes(argoId);
  });
  const unexplored = adjacent.filter((tile) => !cycleState.explored[tile.id]);
  return unexplored.length ? unexplored : adjacent.filter((tile) => cycleState.explored[tile.id]);
}

function setTitanXTrackPosition(nextPosition) {
  if (state.activeCycleId !== "c5") return;
  const cycleState = activeCycleState();
  const previous = cycleState.titanXTrackPosition;
  if (previous == null || !Number.isInteger(nextPosition) || nextPosition < 1 || nextPosition > 7 || nextPosition === previous) return;

  pushUndo();
  cycleState.titanXTrackPosition = nextPosition;
  const crossed = [6, 3].filter((space) => previous > space && nextPosition <= space);
  const placements = [];
  crossed.forEach((space) => {
    const candidates = titanXAdjacentTileCandidates(cycleState);
    if (!candidates.length) {
      placements.push(`经过 ${space}：无法确定阿尔戈号的相邻板块，请手动放置泰坦 X 航行模型。`);
      return;
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    cycleState.tokens.AD = chosen.id;
    placements.push(`经过 ${space}：泰坦 X 航行模型放到 ${chosen.label}。`);
  });
  saveState();
  render();
  if (placements.length) window.alert(placements.join("\n"));
}

function placeAdversary(tileId) {
  const cycleState = activeCycleState();
  pushUndo();
  cycleState.tokens.AD = tileId;
  cycleState.adversaryIntroduced = true;
  clearPendingAdversarySpawn();
  saveState();
  render();
}

function clearPendingAdversarySpawn() {
  if (pendingAdversarySpawnCandidates.size) {
    pendingAdversarySpawnCandidates = new Set();
  }
}

async function triggerAdversaryBattle(recordUndo = false) {
  const moveUndo = finishMapUndo();
  const cycleId = state.activeCycleId;
  const profileId = mapStateProfileId;
  const encounter = activeCycleState();
  const argoTile = encounter.currentTile;
  const adversaryTile = encounter.tokens.AD;
  let battleUrl;
  try {
    battleUrl = await adversaryBattleUrl(cycleId, profileId);
    if (state.activeCycleId !== cycleId || mapStateProfileId !== profileId) {
      throw new Error("地图档案或循环已切换，请在当前地图重新执行宿敌战斗。");
    }
  } catch (error) {
    // Keep the movement that caused this encounter, so a failed record read
    // does not leave the new AG/AD positions unsaved.
    if (state.activeCycleId === cycleId && mapStateProfileId === profileId) saveState();
    render();
    window.alert(`读取记录表宿敌失败：${error.message || error}`);
    return;
  }
  const cycleState = activeCycleState();
  if (moveUndo?.undone || cycleState.currentTile !== argoTile || cycleState.tokens.AD !== adversaryTile) {
    // The move may have been undone while the battle was loading.
    if (moveUndo) saveState();
    return;
  }
  if (moveUndo && undoStack.at(-1) === moveUndo && deepEqualValue(moveUndo.after, captureMapUndoState())) {
    // Keep the move and removal in one undo when nothing changed while the
    // battle loaded. Otherwise record just the removal from the newer state.
    undoStack.pop();
    pendingMapUndo = moveUndo.before;
  } else if (recordUndo || moveUndo) {
    pushUndo();
  }
  cycleState.tokens.AD = "";
  if (state.activeCycleId === "c5") cycleState.titanXTrackPosition = null;
  const encounterUndo = saveState();
  // Flush the queued save before leaving the page so the adversary removal
  // and current position are persisted (no debounce window loss).
  const saved = await flushCampaignMapSave();
  if (encounterUndo?.undone || state.activeCycleId !== cycleId || mapStateProfileId !== profileId
    || activeCycleState().currentTile !== argoTile || activeCycleState().tokens.AD) return;
  if (!saved) {
    window.alert(campaignSession.changed || mapSaveConflict
      ? "地图尚未保存：登录账号已切换或存档存在冲突，请查看页面保存提示。"
      : "地图尚未保存，已保留当前修改并等待服务恢复。");
    return;
  }

  if (battleUrl) {
    window.alert("仇敌与阿尔戈号同板块：移除仇敌，并打开对应战斗。");
    // Native Android tabs must keep the map open after its save. Browsers and
    // older Android builds retain the existing current-page navigation.
    if (typeof window.ATOAndroid?.openModuleTab === "function") {
      // The map will remain alive in its tab, so show the saved token removal
      // before handing the battle off to another page.
      render();
      const absolute = new URL(battleUrl, window.location.href).href;
      if (window.ATOAndroid.openModuleTab(absolute)) return;
    }
    window.location.href = battleUrl;
    return;
  }
  render();
  window.alert("仇敌与阿尔戈号同板块：移除仇敌，并在当前步骤结束时结算仇敌战斗。");
}

async function adversaryBattleUrl(cycleId = state.activeCycleId, profileId = mapStateProfileId) {
  const response = await fetch(`${campaignStorageUrl}?section=record`, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = campaignSession.accept(await response.json());
  if (!payload?.ok) throw new Error(payload?.error || "读取记录表失败");
  const section = payload.state;
  const record = section?.users ? section.users[profileId] : section;
  const target = window.ATO_NEMESIS_BATTLE.targetFor(cycleId, record, adversaryBattleByCycle);
  if (!target) return "";

  const params = new URLSearchParams();
  params.set("book", target.book);
  params.set("chapter", target.chapter);
  params.set("encounter", target.encounter);
  params.set("entry", target.entry);
  return `../story/index.html?${params.toString()}`;
}

function currentMapSnapshot() {
  const cycle = activeCycle();
  const cycleState = activeCycleState();
  const current = cycle.tiles.find((tile) => tile.id === cycleState.currentTile);
  const adversary = cycle.tiles.find((tile) => tile.id === cycleState.tokens.AD);
  const latestRevealed = cycle.tiles.find((tile) => tile.id === cycleState.latestRevealedTile);
  const lastCityTileId = Object.keys(cycleState.tokens.markers || {}).find((tileId) => {
    return Boolean(cycleState.tokens.markers?.[tileId]?.last_city);
  }) || "";
  const lastCity = cycle.tiles.find((tile) => tile.id === lastCityTileId);
  const lastOasisTileId = Object.keys(cycleState.tokens.markers || {}).find((tileId) => {
    return Boolean(cycleState.tokens.markers?.[tileId]?.last_oasis);
  }) || "";
  const lastOasis = cycle.tiles.find((tile) => tile.id === lastOasisTileId);
  const lastSilverRuinTileId = Object.keys(cycleState.tokens.markers || {}).find((tileId) => {
    return Boolean(cycleState.tokens.markers?.[tileId]?.last_silver_ruin);
  }) || "";
  const lastSilverRuin = cycle.tiles.find((tile) => tile.id === lastSilverRuinTileId);
  const scoutTileId = scoutPlacedTileId(cycleState);
  const scoutTile = cycle.tiles.find((tile) => tile.id === scoutTileId);
  const currentTileTags = tileTagIds(cycle.id, cycleState.currentTile);
  const currentTileTagLabels = tileTagLabels(cycle.id, cycleState.currentTile);
  const currentTileFactions = tileFactions(cycle.id, cycleState.currentTile);
  const currentTileFactionLabels = tileFactionLabels(cycle.id, cycleState.currentTile);
  const latestRevealedTileTags = tileTagIds(cycle.id, cycleState.latestRevealedTile);
  const latestRevealedTileTagLabels = tileTagLabels(cycle.id, cycleState.latestRevealedTile);
  const currentTileFace = tileFaceId(cycle.id, cycleState.currentTile, cycleState);
  const latestRevealedTileFace = tileFaceId(cycle.id, cycleState.latestRevealedTile, cycleState);
  const currentTileHasLastCityMarker = Boolean(
    cycleState.currentTile && cycleState.tokens.markers?.[cycleState.currentTile]?.last_city
  );
  const currentTileHasLastOasisMarker = Boolean(
    cycleState.currentTile && cycleState.tokens.markers?.[cycleState.currentTile]?.last_oasis
  );
  const currentTileHasLastSilverRuinMarker = Boolean(
    cycleState.currentTile && cycleState.tokens.markers?.[cycleState.currentTile]?.last_silver_ruin
  );
  const exploredIds = cycle.tiles
    .filter((tile) => cycleState.explored[tile.id])
    .map((tile) => tile.id);
  // 翻开但还没到“进入下一天”的板块也算已揭示，简报/地图回放用它决定画不画。
  const revealedIds = cycle.tiles
    .filter((tile) => cycleState.explored[tile.id] || cycleState.previewRevealed?.[tile.id])
    .map((tile) => tile.id);
  const tileNotes = Object.entries(cycleState.tileNotes || {})
    .filter(([, note]) => String(note || "").trim())
    .map(([tileId, note]) => {
      const tile = cycle.tiles.find((item) => item.id === tileId);
      return {
        tileId,
        tileLabel: tile?.label || tileId,
        note: String(note).trim(),
      };
    });
  const markerEntries = Object.entries(cycleState.tokens.markers || {})
    .filter(([, markers]) => Object.values(markers || {}).some(Boolean))
    .map(([tileId, markers]) => {
      const activeMarkers = Object.keys(markers).filter((tokenId) => markers[tokenId]);
      return `${tileId}:${activeMarkers.join(",")}`;
    });
  const edgeMarkerEntries = Object.entries(cycleState.tokens.edgeMarkers || {})
    .flatMap(([tileId, markers]) => Object.entries(markers || {}).flatMap(([tokenId, directions]) => {
      return directions.map((direction) => `${tileId}:${tokenId}(${edgeDirectionLabels[direction] || direction})`);
    }));

  return {
    savedAt: new Date().toISOString(),
    cycleId: cycle.id,
    cycleLabel: cycle.label,
    currentTileId: cycleState.currentTile || "",
    currentTileLabel: current?.label || cycleState.currentTile || "",
    currentTileFace,
    adversaryTileId: cycleState.tokens.AD || "",
    adversaryTileLabel: adversary?.label || cycleState.tokens.AD || "",
    titanXTrackPosition: cycle.id === "c5" ? cycleState.titanXTrackPosition : null,
    latestRevealedTileId: cycleState.latestRevealedTile || "",
    latestRevealedTileLabel: latestRevealed?.label || cycleState.latestRevealedTile || "",
    latestRevealedTileFace,
    lastCityTileId,
    lastCityTileLabel: lastCity?.label || lastCityTileId,
    lastOasisTileId,
    lastOasisTileLabel: lastOasis?.label || lastOasisTileId,
    lastSilverRuinTileId,
    lastSilverRuinTileLabel: lastSilverRuin?.label || lastSilverRuinTileId,
    scoutCount: cycleState.tokens.hsCount,
    scoutTileId,
    scoutTileLabel: scoutTile?.label || scoutTileId,
    currentTileTags,
    currentTileTagLabels,
    currentTileFactions,
    currentTileFactionLabels,
    latestRevealedTileTags,
    latestRevealedTileTagLabels,
    currentTileHasLastCityMarker,
    currentTileHasLastOasisMarker,
    currentTileHasLastSilverRuinMarker,
    currentTileIsLatestRevealed: Boolean(cycleState.currentTile && cycleState.currentTile === cycleState.latestRevealedTile),
    cloudChase: globalThis.ATO_C4_CLOUD_CHASE?.snapshot(cycleState) || null,
    exploredCount: exploredIds.length,
    totalTiles: cycle.tiles.length,
    exploredIds,
    revealedIds,
    exploredDays: { ...(cycleState.exploredDays || {}) },
    tileNotes,
    markers: [...markerEntries, ...edgeMarkerEntries],
  };
}

function mapSnapshotNote(snapshot) {
  const noteSummaries = (snapshot.tileNotes || []).map((item) => `${item.tileLabel}：${item.note}`);
  return [
    `[地图同步 ${new Date(snapshot.savedAt).toLocaleString()}]`,
    `${snapshot.cycleLabel}`,
    `阿尔戈号：${snapshot.currentTileLabel || "未设置"}`,
    `仇敌：${snapshot.adversaryTileLabel || "未在地图中"}`,
    `侦察船：${snapshot.scoutCount}${snapshot.scoutTileLabel ? ` / ${snapshot.scoutTileLabel}` : ""}`,
    `已揭示：${snapshot.exploredCount}/${snapshot.totalTiles}`,
    snapshot.lastOasisTileLabel ? `最后到访的绿洲：${snapshot.lastOasisTileLabel}` : "",
    snapshot.lastSilverRuinTileLabel ? `最后到访的白银遗迹：${snapshot.lastSilverRuinTileLabel}` : "",
    snapshot.currentTileTagLabels.length ? `当前标签：${snapshot.currentTileTagLabels.join("、")}` : "当前标签：无",
    snapshot.latestRevealedTileTagLabels.length ? `最新揭示标签：${snapshot.latestRevealedTileTagLabels.join("、")}` : "最新揭示标签：无",
    `当前是否最新揭示：${snapshot.currentTileIsLatestRevealed ? "是" : "否"}`,
    snapshot.markers.length ? `标记：${snapshot.markers.join("；")}` : "",
    snapshot.cloudChase?.placements?.length
      ? `云端追逐：${snapshot.cloudChase.placements.map((placement) =>
        `${placement.code}@${placement.tileId}${placement.direction ? `(${placement.direction})` : ""}`).join("、")}`
      : "",
    snapshot.cloudChase?.latestResolved
      ? `最近揭开并移除：${snapshot.cloudChase.latestResolved.code}@${snapshot.cloudChase.latestResolved.tileId}`
      : "",
    noteSummaries.length ? `地图笔记：${noteSummaries.join("；")}` : "",
  ].filter(Boolean).join(" / ");
}
async function saveAndReturnToDashboard() {
  clearPendingAdversarySpawn();
  saveState();
  const dashboardUrl = new URL("../index.html", window.location.href).href;
  const dashboardModule = window.ATO_PAGE_ROUTER?.moduleFromUrl?.(dashboardUrl) || "dashboard";
  const singlePageMode = window.ATO_PAGE_ROUTER?.isSinglePageMode?.() === true;
  // Only bring the console tab to the front here. openModuleTab() would load
  // the console URL into it, i.e. reload it now with the pre-save state, and
  // the navigation after the save would reload it a second time — two visible
  // refreshes. Focusing has to stay inside the click gesture: a background tab
  // cannot focus itself (Chromium ignores window.focus() from a
  // BroadcastChannel task), so the navigation waits until the save is done.
  // hasOpenModule() also covers a live console tab whose background heartbeat is
  // throttled (hidden tabs update it about once a minute): focusModuleWindow()
  // probes it by name, so returning does not fall back to a full page load.
  const dashboardWindow = !singlePageMode && window.ATO_PAGE_ROUTER?.hasOpenModule?.(dashboardModule)
    ? window.ATO_PAGE_ROUTER.focusModuleWindow?.(dashboardModule)
    : null;
  if (!await flushCampaignMapSave()) {
    window.alert("地图尚未保存，已保留当前修改并等待服务恢复。");
    return;
  }

  const snapshot = currentMapSnapshot();
  try {
    let saved = false;
    for (let attempt = 0; attempt < 2 && !saved; attempt += 1) {
      const archive = await buildDashboardArchive(snapshot);
      try {
        await saveCampaignDashboardArchive(archive);
        saved = true;
      } catch (error) {
        if (error?.code !== "SAVE_CONFLICT") throw error;
        dashboardSectionRevision = error.revision;
      }
    }
    if (!saved) throw new Error("冲突重试后仍未写入成功。");
  } catch (error) {
    window.alert(`地图已保存，但写入主控台记录失败：${String(error.message || error)}`);
    return;
  }

  if (dashboardWindow) {
    try {
      dashboardWindow.focus?.();
      if (dashboardSyncChannel) {
        // The console page is already running. Ask it to read the dashboard
        // section we just wrote and repaint in place: a full navigation would
        // reload scripts, auth and every panel (the "wait before it refreshes"
        // on the way back), while the data change itself is a fraction of that.
        dashboardSyncChannel.postMessage({ revision: dashboardSectionRevision, source: "map-return" });
      } else {
        dashboardWindow.location.href = dashboardUrl;
      }
    } catch {
      window.location.href = dashboardUrl;
    }
  } else if (window.ATO_PAGE_ROUTER?.focusOrNavigate) {
    await window.ATO_PAGE_ROUTER.focusOrNavigate(dashboardUrl);
  } else {
    window.location.href = dashboardUrl;
  }
}

function revealedTiles() {
  const cycleState = activeCycleState();
  return activeCycle().tiles
    .filter((tile) => cycleState.explored[tile.id] || tile.id === cycleState.currentTile)
    .map((tile) => effectiveTile(tile, cycleState));
}

function shortestPlacedPath(startId, targetId, tiles) {
  return window.ATO_NEMESIS_PATH.shortestPath(activeCycle(), activeCycleState(), startId, targetId, tiles);
}

function visibleTileIdsForUnknownFilter(cycle, cycleState) {
  const allTiles = cycle.tiles.map((tile) => effectiveTile(tile, cycleState));
  const tilesById = new Map(allTiles.map((tile) => [tile.id, tile]));
  const visibleIds = new Set();
  const revealedIds = new Set();

  // 开局就在桌上的板块始终显示，但它们还没翻开，不算已揭示，也不向外扩散。
  (alwaysVisibleStartTileIds[cycle.id] || []).forEach((tileId) => {
    if (tilesById.has(tileId)) visibleIds.add(tileId);
  });

  cycle.tiles.forEach((tile) => {
    // 只有已探索或已揭示（手动揭示，或侦察船 / 引擎 / 黑夜宁芙等标记揭示）
    // 的板块才算翻开，从它出发能走到的板块都要跟着显示。
    if (cycleState.explored?.[tile.id] || tilePreviewRevealedByMarker(tile.id, cycleState)) {
      visibleIds.add(tile.id);
      revealedIds.add(tile.id);
    }
    // 云端追逐在背面朝上的地图上移动；保留云船位置，但不揭示该板块。
    if (cycle.id === "c4" && cycleState.tokens?.markers?.[tile.id]?.c4_cloud_ship) {
      visibleIds.add(tile.id);
    }
    if (cycle.id === "c4" && globalThis.ATO_C4_CLOUD_CHASE?.placementForTile(cycleState, tile.id)) {
      visibleIds.add(tile.id);
    }
  });

  // 邻接按“能不能走过去”判断：两块板块之间有方向出口或特殊航路才算，光在
  // 图面上贴着、中间是墙的不算。
  revealedIds.forEach((tileId) => {
    const tile = tilesById.get(tileId);
    if (!tile) return;
    allTiles.forEach((candidate) => {
      if (candidate.id === tileId) return;
      if (tileConnectsTo(tile, candidate.id) || tileConnectsTo(candidate, tileId)) {
        visibleIds.add(candidate.id);
      }
    });
  });
  return visibleIds;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

elements.currentTileSelect.addEventListener("change", () => setCurrentTile(elements.currentTileSelect.value));
elements.searchTileButton.addEventListener("click", searchTilesById);
elements.searchInput.addEventListener("input", clearSearchWhenInputEmpty);
elements.searchInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  searchTilesById();
});
elements.mapZoomInput.addEventListener("input", () => {
  state.mapZoom = normalizeMapZoom(elements.mapZoomInput.value);
  elements.mapZoomValue.textContent = `${state.mapZoom}%`;
  elements.tileGrid.style.setProperty("--map-zoom", `${state.mapZoom}%`);
  window.requestAnimationFrame(() => centerMapViewportOnArgo());
});
elements.mapZoomInput.addEventListener("change", () => {
  state.mapZoom = normalizeMapZoom(elements.mapZoomInput.value);
  saveState();
  renderTiles();
  renderControls();
  window.requestAnimationFrame(() => centerMapViewportOnArgo());
});
elements.showBackToggle.addEventListener("change", () => {
  state.showBack = elements.showBackToggle.checked;
  saveState();
  renderTiles();
});
if (elements.hideUnknownToggle) {
  elements.hideUnknownToggle.addEventListener("change", () => {
    state.hideUnknown = elements.hideUnknownToggle.checked;
    saveState();
    renderTiles();
  });
}
elements.showAdjacencyToggle.addEventListener("change", () => {
  state.showAdjacency = elements.showAdjacencyToggle.checked;
  saveState();
  renderTiles();
});
if (elements.showGridToggle) {
  elements.showGridToggle.addEventListener("change", () => {
    state.showGrid = elements.showGridToggle.checked;
    saveState();
    renderTiles();
  });
}
elements.edgeDirectionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const direction = button.dataset.edgeDirection;
    if (!edgeDirections.includes(direction)) return;
    state.selectedEdgeDirection = direction;
    saveState();
    renderTokenPalette();
  });
});
if (elements.markCurrentButton) elements.markCurrentButton.addEventListener("click", markCurrentExplored);
elements.clearCycleButton.addEventListener("click", clearCycleExplored);
elements.hsProduceButton.addEventListener("click", produceScout);
elements.hsRecallButton.addEventListener("click", recallScout);
elements.hsDestroyButton.addEventListener("click", destroyScout);
elements.adSpawnButton.addEventListener("click", spawnAdversary);
elements.adMoveButton.addEventListener("click", moveAdversary);
elements.titanXRetreatButton.addEventListener("click", () => {
  const position = activeCycleState().titanXTrackPosition;
  if (position != null) setTitanXTrackPosition(position + 1);
});
if (elements.revealTileButton) elements.revealTileButton.addEventListener("click", revealTilePreviewById);
if (elements.revealUnderwaterTileButton) elements.revealUnderwaterTileButton.addEventListener("click", () => revealTilePreviewById("underwater"));
if (elements.revealSurfaceTileButton) elements.revealSurfaceTileButton.addEventListener("click", () => revealTilePreviewById("surface"));
elements.undoButton.addEventListener("click", undoLastChange);
elements.saveReturnButton.addEventListener("click", saveAndReturnToDashboard);
elements.headerSaveReturnButton.addEventListener("click", saveAndReturnToDashboard);
  if (elements.openTagEditorButton) {
    elements.openTagEditorButton.addEventListener("click", async () => {
      saveState();
      if (!await flushCampaignMapSave()) {
        window.alert("地图尚未保存，已保留当前修改并等待服务恢复。");
        return;
      }
      window.location.href = `../tools/tag-editor.html?cycle=${encodeURIComponent(state.activeCycleId)}`;
    });
  }
elements.saveNoteButton.addEventListener("click", saveTileNote);
elements.deleteNoteButton.addEventListener("click", deleteTileNote);
elements.closeNoteButton.addEventListener("click", closeTileNote);
elements.tileNoteDialog.addEventListener("cancel", () => {
  editingNoteTileId = "";
});
if (elements.cloudChaseBody) {
  elements.cloudChaseBody.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-cloud-chase-action]");
    if (actionButton) {
      const action = actionButton.dataset.cloudChaseAction;
      if (action === "build") void buildCloudChaseDeck();
      else if (action === "draw") void drawCloudChaseCards();
      else if (action === "shuffle") void shuffleCloudChaseDeck();
      else if (action === "dissolve") void dissolveCloudChaseDeck();
      return;
    }
    const pickButton = event.target.closest("[data-cloud-chase-pick]");
    if (pickButton) {
      void pickCloudChaseCard(pickButton.dataset.cloudChasePick);
      return;
    }
    const previewButton = event.target.closest("[data-cloud-chase-preview]");
    if (previewButton) {
      openCloudChasePreview(previewButton.dataset.cloudChasePreview);
      return;
    }
    const locateButton = event.target.closest("[data-cloud-chase-locate]");
    if (locateButton) focusCloudChaseTile(locateButton.dataset.cloudChaseLocate);
  });
}
if (elements.cloudChasePreviewClose) {
  elements.cloudChasePreviewClose.addEventListener("click", () => elements.cloudChasePreviewDialog?.close());
}
if (elements.cloudChasePreviewFlip) {
  elements.cloudChasePreviewFlip.addEventListener("click", () => {
    const { code, side } = cloudChaseUi.preview;
    openCloudChasePreview(code, side === "back" ? "front" : "back");
  });
}
// 云端追逐追牌盖在板块中心：点卡面只放大查看，别穿透成「开笔记 / 落子」。
function cloudChaseMarkerFromEvent(event) {
  const target = event.target;
  if (!target || typeof target.closest !== "function") return null;
  const marker = target.closest(".tile-cloud-chase");
  return marker?.dataset?.cloudChaseCard ? marker : null;
}

for (const type of ["click", "dblclick"]) {
  elements.tileGrid.addEventListener(type, (event) => {
    const marker = cloudChaseMarkerFromEvent(event);
    if (!marker) return;
    event.preventDefault();
    event.stopPropagation();
    window.clearTimeout(tileClickTimer);
    if (type === "click") openCloudChasePreview(marker.dataset.cloudChaseCard);
  }, true);
}
elements.tileGrid.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const marker = cloudChaseMarkerFromEvent(event);
  if (!marker) return;
  event.preventDefault();
  openCloudChasePreview(marker.dataset.cloudChaseCard);
});
elements.tileGrid.addEventListener("click", (event) => {
  const variantToggle = event.target.closest("[data-variant-tile]");
  if (variantToggle) {
    window.clearTimeout(tileClickTimer);
    toggleTileVariant(variantToggle.dataset.variantTile);
    return;
  }
  const tile = event.target.closest(".tile-card[data-id]");
  if (!tile) return;
  if (pendingAdversarySpawnCandidates.size) {
    if (pendingAdversarySpawnCandidates.has(tile.dataset.id)) {
      placeAdversary(tile.dataset.id);
      return;
    }
    window.alert("请选择高亮的板块生成仇敌。");
    return;
  }
  window.clearTimeout(tileClickTimer);
  tileClickTimer = window.setTimeout(() => {
    openTileNote(tile.dataset.id);
  }, 220);
});
elements.tileGrid.addEventListener("dblclick", (event) => {
  if (event.target.closest("[data-variant-tile]")) return;
  const tile = event.target.closest(".tile-card[data-id]");
  if (!tile) return;
  window.clearTimeout(tileClickTimer);
  if (pendingAdversarySpawnCandidates.size) {
    if (pendingAdversarySpawnCandidates.has(tile.dataset.id)) {
      placeAdversary(tile.dataset.id);
      return;
    }
    window.alert("请选择高亮的板块生成仇敌。");
    return;
  }
  placeToken(tile.dataset.id);
});

window.addEventListener("load", () => {
  focusArgoAfterNextRender(12);
  scheduleArgoFocus();
});
window.addEventListener("pageshow", () => {
  focusArgoAfterNextRender(12);
  scheduleArgoFocus();
});
window.addEventListener("resize", () => {
  if (!secondScreenMode) return;
  focusArgoAfterNextRender(6);
  scheduleArgoFocus();
});
window.addEventListener("online", reconnectCampaignNow);
window.addEventListener("focus", reconnectCampaignNow);
scoutMapSyncChannel?.addEventListener("message", () => void refreshMapAfterTechnology());
window.addEventListener("focus", () => void refreshMapAfterTechnology());
// Focused from another module (主控台 links / 返回): refresh the map section in
// place instead of reloading the page.
window.addEventListener("ato-module-sync-request", () => void refreshMapAfterTechnology());

if (secondScreenMode && elements.tileGridViewport) {
  const allowManualScroll = () => { secondScreenManualScroll = true; };
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    elements.tileGridViewport.addEventListener(type, allowManualScroll, { passive: true });
  }
  elements.tileGridViewport.tabIndex = 0;
}

window.ATO_MAP_ARTWORK?.bind(elements.tileGrid);
window.ATO_MAP_ARTWORK?.attachControls({
  icons: elements.showArtworkIcons,
  onChange: renderTiles,
});
initCloudChasePanelFold();
render();
loadCampaignMapSection();
if (!secondScreenMode) {
  elements.secondScreenMapModeToggle?.addEventListener("change", toggleSecondScreenMapMode);
  window.addEventListener("focus", refreshSecondScreenMapModeToggle);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshSecondScreenMapModeToggle();
  });
  window.setInterval(() => {
    if (!document.hidden) refreshSecondScreenMapModeToggle();
  }, 1500);
  refreshSecondScreenMapModeToggle();
}
