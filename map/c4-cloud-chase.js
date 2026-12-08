// Shared C4 Story 2B "Cloud Chase" rules for the dashboard and map.
// The map page owns the deck controls; the dashboard only mirrors the result.
(function () {
  "use strict";

  const GROUP_ID = "c4-20";
  const DIRECTIONS = ["up", "right", "down", "left"];
  const OPPOSITE = {
    up: "down",
    right: "left",
    down: "up",
    left: "right",
  };
  const EXIT_KEYS = {
    up: "TOP_MIDDLE",
    right: "RIGHT_MIDDLE",
    down: "BOTTOM_MIDDLE",
    left: "LEFT_MIDDLE",
  };
  const DIRECTION_LABELS = {
    up: "向上",
    right: "向右",
    down: "向下",
    left: "向左",
    random: "随机方向",
  };
  const DIRECTION_ARROWS = {
    up: "↑",
    right: "→",
    down: "↓",
    left: "←",
    random: "✦",
  };

  // Directions are read from the Anemoi Wind Rose printed on each 2B card.
  // DC2101 has no singled-out arm and therefore uses a random direction.
  const CARD_DIRECTIONS = Object.freeze({
    DC2092: "left",
    DC2093: "right",
    DC2094: "up",
    DC2095: "left",
    DC2096: "right",
    DC2097: "up",
    DC2098: "down",
    DC2099: "down",
    DC2100: "right",
    DC2101: "random",
  });

  // "若可能，再执行一次本卡效果" printed on the cards. Two families:
  //   from  —— 打出第 N 张及以后时，可以重复（DC2097 是最后一张，固定 3 次）；
  //   over  —— 本次行进经过放着云端追逐牌的板块时，可以重复。
  // max 是每次打出最多额外执行的次数。
  const CARD_REPEATS = Object.freeze({
    DC2092: { from: 5, max: 1 },
    DC2093: { from: 6, max: 1 },
    DC2094: { from: 7, max: 1 },
    DC2095: { from: 8, max: 2 },
    DC2096: { from: 9, max: 2 },
    DC2097: { from: 10, max: 3 },
    DC2098: { over: true, max: 1 },
    DC2099: { over: true, max: 2 },
    DC2100: { over: true, max: 2 },
    DC2101: { over: true, max: 3 },
  });

  function normalizeCode(value) {
    return String(value || "").trim().toUpperCase();
  }

  function normalizeTileId(value) {
    return String(value || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  }

  function normalizeDirection(value) {
    const direction = String(value || "").toLowerCase();
    return DIRECTIONS.includes(direction) ? direction : "";
  }

  function directionForCard(code) {
    return CARD_DIRECTIONS[normalizeCode(code)] || "";
  }

  function directionLabel(codeOrDirection) {
    const code = normalizeCode(codeOrDirection);
    const direction = directionForCard(code) || String(codeOrDirection || "").toLowerCase();
    return DIRECTION_LABELS[direction] || "";
  }

  function directionArrow(codeOrDirection) {
    const code = normalizeCode(codeOrDirection);
    const direction = directionForCard(code) || String(codeOrDirection || "").toLowerCase();
    return DIRECTION_ARROWS[direction] || "";
  }

  function normalizeState(value = {}) {
    const placements = {};
    Object.entries(value && typeof value === "object" && !Array.isArray(value)
      ? value.placements || {}
      : {}).forEach(([rawCode, rawPlacement]) => {
      const code = normalizeCode(rawCode);
      const tileId = normalizeTileId(rawPlacement?.tileId);
      const direction = normalizeDirection(rawPlacement?.direction);
      if (!CARD_DIRECTIONS[code] || !tileId || !direction) return;
      const playIndex = Math.floor(Number(rawPlacement?.playIndex)) || 0;
      placements[code] = {
        code,
        tileId,
        direction,
        printedDirection: directionForCard(code),
        fallback: ["reverse", "nearest", "diverted"].includes(rawPlacement?.fallback)
          ? rawPlacement.fallback
          : "",
        deckId: String(rawPlacement?.deckId || value?.deckId || ""),
        playIndex: playIndex > 0 ? playIndex : 0,
        repeats: Math.max(0, Math.floor(Number(rawPlacement?.repeats)) || 0),
        crossedCards: Math.max(0, Math.floor(Number(rawPlacement?.crossedCards)) || 0),
      };
    });

    const consumedCodes = [];
    const consumedSeen = new Set();
    (Array.isArray(value?.consumedCodes) ? value.consumedCodes : []).forEach((rawCode) => {
      const code = normalizeCode(rawCode);
      if (!CARD_DIRECTIONS[code] || consumedSeen.has(code)) return;
      consumedSeen.add(code);
      consumedCodes.push(code);
    });

    const resolved = [];
    (Array.isArray(value?.resolved) ? value.resolved : []).slice(-30).forEach((entry) => {
      const code = normalizeCode(entry?.code);
      const tileId = normalizeTileId(entry?.tileId);
      if (!CARD_DIRECTIONS[code] || !tileId) return;
      resolved.push({
        code,
        tileId,
        direction: normalizeDirection(entry?.direction),
        printedDirection: directionForCard(code),
        resolvedAt: String(entry?.resolvedAt || ""),
      });
    });

    return {
      version: 1,
      deckId: String(value?.deckId || ""),
      placements,
      consumedCodes,
      resolved,
    };
  }

  function shipTileId(cycleState) {
    const markers = cycleState?.tokens?.markers || {};
    return Object.keys(markers).find((tileId) => Boolean(markers[tileId]?.c4_cloud_ship)) || "";
  }

  function moveShip(cycleState, tileId) {
    if (!tileId) return false;
    cycleState.tokens ||= {};
    cycleState.tokens.markers ||= {};
    let changed = false;
    Object.entries(cycleState.tokens.markers).forEach(([savedTileId, markers]) => {
      if (!markers?.c4_cloud_ship) return;
      if (savedTileId === tileId) return;
      delete markers.c4_cloud_ship;
      changed = true;
      if (!Object.keys(markers).length) delete cycleState.tokens.markers[savedTileId];
    });
    const markers = cycleState.tokens.markers[tileId] ||= {};
    if (!markers.c4_cloud_ship) {
      markers.c4_cloud_ship = true;
      changed = true;
    }
    return changed;
  }

  function tileById(cycle, tileId) {
    return (cycle?.tiles || []).find((tile) => tile.id === tileId) || null;
  }

  function tileIsUnrevealed(cycleState, tileId) {
    return Boolean(tileId)
      && !cycleState?.explored?.[tileId]
      && !cycleState?.previewRevealed?.[tileId];
  }

  function tileHasCloudChaseCard(cycleState, tileId) {
    return Object.values(cycleState?.cloudChase?.placements || {})
      .some((placement) => placement?.tileId === tileId);
  }

  function stepTileId(cycle, fromTileId, direction) {
    const from = tileById(cycle, fromTileId);
    const targetId = from?.neighbors?.[direction] || "";
    if (!targetId) return "";
    const exitKey = EXIT_KEYS[direction];
    const exits = from?.exits || {};
    // C4's printed grid uses these middle exits for the Cloud Chase wind-rose
    // movement. A neighbouring tile is reachable only when the current map
    // card actually points that way.
    if (exitKey && Object.keys(exits).length && exits[exitKey] !== targetId) return "";
    return targetId;
  }

  // "沿风玫瑰方向移到下一块未探索板块"：沿这个方向一路前进，跳过已探索的
  // 板块（以及已经放着追牌、云船不会再停一次的板块），停在第一块可落牌的
  // 未探索板块上。返回途经的板块编号（最后一个是落牌板块）。
  function trailAlong(cycle, cycleState, fromTileId, direction) {
    if (!fromTileId || !direction) return null;
    const path = [];
    const seen = new Set([fromTileId]);
    let cursor = fromTileId;
    for (let step = 0; step < 64; step += 1) {
      const next = stepTileId(cycle, cursor, direction);
      if (!next || seen.has(next)) return null;
      seen.add(next);
      path.push(next);
      if (tileIsUnrevealed(cycleState, next) && !tileHasCloudChaseCard(cycleState, next)) {
        return path;
      }
      cursor = next;
    }
    return null;
  }

  function nearestUnrevealedTile(cycle, cycleState, fromTileId) {
    const from = tileById(cycle, fromTileId);
    if (!from) return "";
    const fromX = Number(from.nx ?? from.col ?? 0);
    const fromY = Number(from.ny ?? from.row ?? 0);
    return (cycle?.tiles || [])
      .filter((tile) => tile.id !== fromTileId
        && tileIsUnrevealed(cycleState, tile.id)
        && !tileHasCloudChaseCard(cycleState, tile.id))
      .map((tile) => ({
        id: tile.id,
        distance: Math.abs(Number(tile.nx ?? tile.col ?? 0) - fromX)
          + Math.abs(Number(tile.ny ?? tile.row ?? 0) - fromY),
      }))
      .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
      .map((entry) => entry.id)[0] || "";
  }

  function crossedCardTiles(cycleState, path) {
    return (path || []).slice(0, -1).filter((tileId) => tileHasCloudChaseCard(cycleState, tileId));
  }

  function chooseMove(cycle, cycleState, printedDirection, random = Math.random) {
    const fromTileId = shipTileId(cycleState) || normalizeTileId(cycleState?.currentTile || cycleState?.tokens?.AG);
    const randomValue = Number(random());
    const randomIndex = Number.isFinite(randomValue)
      ? Math.min(DIRECTIONS.length - 1, Math.max(0, Math.floor(randomValue * DIRECTIONS.length)))
      : 0;
    const requested = printedDirection === "random"
      ? DIRECTIONS[randomIndex]
      : normalizeDirection(printedDirection);
    if (!fromTileId || !requested) {
      return { fromTileId, requested, direction: "", tileId: "", fallback: "", path: [], crossed: [] };
    }

    const directPath = trailAlong(cycle, cycleState, fromTileId, requested);
    if (directPath) {
      return {
        fromTileId,
        requested,
        direction: requested,
        tileId: directPath[directPath.length - 1],
        fallback: "",
        path: directPath,
        crossed: crossedCardTiles(cycleState, directPath),
      };
    }

    const reverseDirection = OPPOSITE[requested];
    const reversePath = trailAlong(cycle, cycleState, fromTileId, reverseDirection);
    if (reversePath) {
      return {
        fromTileId,
        requested,
        direction: reverseDirection,
        tileId: reversePath[reversePath.length - 1],
        fallback: "reverse",
        path: reversePath,
        crossed: crossedCardTiles(cycleState, reversePath),
      };
    }

    const nearest = nearestUnrevealedTile(cycle, cycleState, fromTileId);
    return {
      fromTileId,
      requested,
      direction: requested,
      tileId: nearest,
      fallback: nearest ? "nearest" : "",
      path: nearest ? [nearest] : [],
      crossed: [],
    };
  }

  // How many extra executions the card still allows after its first move.
  //   overTriggered —— 本次打出已经「经过放着追牌的板块」，之后按牌面写的次数继续重复。
  function repeatBudget(code, playIndex, overTriggered, repeatsDone = 0) {
    const entry = CARD_REPEATS[normalizeCode(code)];
    if (!entry) return 0;
    const left = Math.max(0, (Number(entry.max) || 0) - repeatsDone);
    if (!left) return 0;
    if (entry.over) return overTriggered ? left : 0;
    return playIndex >= (Number(entry.from) || 1) ? left : 0;
  }

  function placeCard(cycle, cycleState, rawCode, options = {}) {
    const code = normalizeCode(rawCode);
    const printedDirection = directionForCard(code);
    if (!printedDirection) {
      return { changed: false, code, reason: "not-cloud-chase" };
    }
    cycleState.cloudChase = normalizeState(cycleState.cloudChase);
    const state = cycleState.cloudChase;
    if (state.consumedCodes.includes(code)) {
      return { changed: false, code, reason: "resolved" };
    }
    if (state.placements[code]) {
      return { changed: false, code, reason: "already-placed", placement: state.placements[code] };
    }

    if (!shipTileId(cycleState)) {
      const startTileId = normalizeTileId(cycleState.currentTile || cycleState.tokens?.AG);
      if (!startTileId) return { changed: false, code, reason: "missing-ship" };
      moveShip(cycleState, startTileId);
    }

    const random = options.random || Math.random;
    const playIndex = Math.max(1, Math.floor(Number(options.playIndex)) || 0);
    const move = chooseMove(cycle, cycleState, printedDirection, random);
    if (!move.tileId) {
      return { changed: true, code, reason: "no-space", move };
    }
    moveShip(cycleState, move.tileId);

    const steps = [move];
    let crossedCards = move.crossed.length;
    let repeats = 0;
    // 一旦某一次行进越过了放着追牌的板块，卡面的「再执行一次」就成立，
    // 之后按牌面写的次数继续走（能走就继续，走不通就停）。
    let overTriggered = move.crossed.length > 0;
    for (;;) {
      const budget = repeatBudget(code, playIndex, overTriggered, repeats);
      if (!budget) break;
      const next = chooseMove(cycle, cycleState, printedDirection, random);
      if (!next.tileId) break;
      moveShip(cycleState, next.tileId);
      steps.push(next);
      crossedCards += next.crossed.length;
      if (next.crossed.length) overTriggered = true;
      repeats += 1;
    }

    const last = steps[steps.length - 1];
    const placement = {
      code,
      tileId: last.tileId,
      direction: last.direction,
      printedDirection,
      fallback: last.fallback,
      deckId: state.deckId,
      playIndex,
      repeats,
      crossedCards,
    };
    state.placements[code] = placement;
    return {
      changed: true,
      code,
      reason: "",
      move,
      steps,
      placement,
    };
  }

  function resolveTile(cycleState, tileId, resolvedAt = new Date().toISOString()) {
    if (!cycleState?.cloudChase) return { changed: false, codes: [] };
    cycleState.cloudChase = normalizeState(cycleState.cloudChase);
    const state = cycleState.cloudChase;
    const codes = Object.entries(state.placements)
      .filter(([, placement]) => placement.tileId === tileId)
      .map(([code]) => code);
    codes.forEach((code) => {
      const placement = state.placements[code];
      delete state.placements[code];
      if (!state.consumedCodes.includes(code)) state.consumedCodes.push(code);
      state.resolved.push({
        code,
        tileId,
        direction: placement?.direction || "",
        printedDirection: directionForCard(code),
        resolvedAt,
      });
    });
    state.resolved = state.resolved.slice(-30);
    return { changed: codes.length > 0, codes };
  }

  function syncDeck(cycle, cycleState, deck, options = {}) {
    const normalized = normalizeState(cycleState.cloudChase);
    const incomingDeckId = String(deck?.mapDeckId || "");
    const firstDeck = Boolean(incomingDeckId && !normalized.deckId);
    let reset = false;
    if (incomingDeckId && normalized.deckId && incomingDeckId !== normalized.deckId) {
      normalized.deckId = incomingDeckId;
      normalized.placements = {};
      normalized.consumedCodes = [];
      normalized.resolved = [];
      reset = true;
    } else if (incomingDeckId) {
      normalized.deckId ||= incomingDeckId;
    }
    cycleState.cloudChase = normalized;

    const startTileId = normalizeTileId(cycleState.currentTile || cycleState.tokens?.AG);
    let changed = reset || firstDeck;
    if ((reset || firstDeck || !shipTileId(cycleState)) && startTileId) {
      changed = moveShip(cycleState, startTileId) || changed;
    }

    const placed = [];
    const unresolved = [];
    (Array.isArray(deck?.archived) ? deck.archived : []).forEach((code, index) => {
      const result = placeCard(cycle, cycleState, code, { ...options, playIndex: index + 1 });
      changed = changed || result.changed;
      if (result.placement) placed.push(result.placement);
      if (result.reason === "no-space" || result.reason === "missing-ship") unresolved.push(result);
    });
    return { changed, placed, unresolved };
  }

  function placementForTile(cycleState, tileId) {
    const state = normalizeState(cycleState?.cloudChase);
    return Object.values(state.placements).find((placement) => placement.tileId === tileId) || null;
  }

  function snapshot(cycleState) {
    const state = normalizeState(cycleState?.cloudChase);
    return {
      deckId: state.deckId,
      shipTileId: shipTileId(cycleState),
      placements: Object.values(state.placements),
      consumedCodes: [...state.consumedCodes],
      latestResolved: state.resolved.at(-1) || null,
    };
  }

  const api = {
    GROUP_ID,
    DIRECTIONS,
    CARD_DIRECTIONS,
    CARD_REPEATS,
    directionForCard,
    directionLabel,
    directionArrow,
    normalizeState,
    shipTileId,
    moveShip,
    chooseMove,
    placeCard,
    resolveTile,
    syncDeck,
    placementForTile,
    snapshot,
  };
  window.ATO_C4_CLOUD_CHASE = api;
  if (typeof globalThis !== "undefined" && globalThis !== window) {
    globalThis.ATO_C4_CLOUD_CHASE = api;
  }
})();
