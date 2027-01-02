(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.ATO_EXPLORATION_RESOURCE_RULES = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Exploration cards whose whole effect is "gain resources" can be settled with
  // one click.  The dataset produced by tools/scan_exploration_resource_cards.py
  // already decided which cards those are; this module evaluates the printed
  // condition badges against the live game state and turns a card into a list of
  // resource changes for the record sheet.

  const KIND_RESOURCE_ONLY = "resource-only";
  const KIND_RESOURCE_PLUS = "resource-plus";
  const KIND_NONE = "none";
  const DIPLOMACY_BADGE_ZH = {
    Allied: "结盟",
    Friendly: "友善",
    "Friendly+": "友善或更佳",
    Neutral: "中立",
    Unfriendly: "交恶",
    Denounced: "恶劣",
    "Denounced-": "恶劣或更差",
    "At War": "开战",
    "Aligned with Nemesis": "归顺涅墨西斯号",
  };
  const RARE_NAME_ZH = {
    "Antedeluvian Sirenshell": "上古塞壬壳",
    "Golden Bough": "金枝",
  };

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function getDataset(dataset) {
    return isPlainObject(dataset) ? dataset : (typeof window !== "undefined" ? window.ATO_EXPLORATION_CARD_RESOURCES : null);
  }

  function getCard(dataset, cycleId, cardId) {
    const data = getDataset(dataset);
    if (!isPlainObject(data?.cards)) return null;
    return data.cards[`${cycleId}:${cardId}`] || null;
  }

  function cardsForCycle(dataset, cycleId) {
    const data = getDataset(dataset);
    if (!isPlainObject(data?.cards)) return [];
    return Object.values(data.cards).filter((card) => card?.cycleId === cycleId);
  }

  function kindOf(card) {
    return card?.kind || KIND_NONE;
  }

  function isResourceCard(card) {
    return kindOf(card) === KIND_RESOURCE_ONLY;
  }

  function hasResourceEffect(card) {
    return kindOf(card) !== KIND_NONE && Array.isArray(card?.grants) && card.grants.length > 0;
  }

  // ----------------------------------------------------------------------- //
  // conditions
  // ----------------------------------------------------------------------- //

  function diplomacyItems(context) {
    const items = Array.isArray(context?.diplomacy)
      ? context.diplomacy.filter((item) => item?.bonus !== null && Number.isFinite(Number(item?.bonus)))
      : [];
    if (context?.diplomacyFaction) {
      return items.filter((item) => item.id === context.diplomacyFaction);
    }
    // P23: multiple local factions require one player choice, never an OR of all.
    if (context?.diplomacyFactions?.length > 1) return [];
    return items.length === 1 ? items : [];
  }

  // Returns true (condition holds), false (it does not) or null (the app cannot
  // tell: no faction status recorded, or the card prints a picture badge).
  function conditionMet(condition, context) {
    if (!condition) return true;
    if (condition.type !== "diplomacy") {
      return context?.conditionRules?.conditionMet(condition, context) ?? null;
    }
    const items = diplomacyItems(context);
    if (!items.length) return null;
    const bonus = Number(condition.bonus);
    return items.some((item) => {
      const value = Number(item.bonus);
      if (condition.mode === "atMost") return value <= bonus;
      if (condition.mode === "only") return value === bonus;
      return value >= bonus;
    });
  }

  function rareLabel(name) {
    const key = String(name || "").trim();
    return RARE_NAME_ZH[key] || key;
  }

  let cachedNodeTranslations;
  function translationsMap(translations = null) {
    if (translations) return translations;
    if (typeof globalThis !== "undefined" && globalThis.ATO_EXPLORATION_CARD_TRANSLATIONS) return globalThis.ATO_EXPLORATION_CARD_TRANSLATIONS;
    if (cachedNodeTranslations !== undefined) return cachedNodeTranslations;
    cachedNodeTranslations = null;
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        const fs = require("node:fs");
        const path = require("node:path");
        const vm = require("node:vm");
        const sandbox = { window: {} };
        vm.runInNewContext(fs.readFileSync(path.join(__dirname, "exploration-card-translations-data.js"), "utf8"), sandbox);
        cachedNodeTranslations = sandbox.window.ATO_EXPLORATION_CARD_TRANSLATIONS || null;
      } catch {
        cachedNodeTranslations = null;
      }
    }
    return cachedNodeTranslations;
  }

  function cardDisplayName(dataset, cycleId, cardId, fallback = "", translations = null) {
    const id = String(cardId || "").split(":").pop();
    const key = cycleId && id ? `${cycleId}:${id}` : "";
    const tr = translationsMap(translations);
    const card = key ? getCard(dataset, cycleId, id) : null;
    return tr?.[key]?.zh || card?.titleZh || fallback || id;
  }

  function badgeLabel(badge, context = {}) {
    const raw = String(badge || "").trim();
    if (!raw) return "";
    if (Object.prototype.hasOwnProperty.call(DIPLOMACY_BADGE_ZH, raw)) return DIPLOMACY_BADGE_ZH[raw];
    const conditionRules = context?.conditionRules
      || (typeof globalThis !== "undefined" ? globalThis.ATO_EXPLORATION_CONDITIONS : null);
    const parsed = conditionRules?.conditionFromBadge?.(raw, context?.cycleId);
    if (parsed?.label) return parsed.label;
    if (/ICON\(/i.test(raw)) return "卡面图标条件";
    return raw;
  }

  function conditionLabel(condition, context = {}) {
    if (!condition) return "";
    if (condition.type === "diplomacy") {
      const label = String(condition.label || "").trim();
      if (label) {
        for (const [en, zh] of Object.entries(DIPLOMACY_BADGE_ZH).sort((a, b) => b[0].length - a[0].length)) {
          if (label === en) return zh;
          if (label.startsWith(`${en}（`) || label.startsWith(`${en}(`)) return zh + label.slice(en.length);
        }
        return label;
      }
      return badgeLabel(condition.badge, context) || "条件";
    }
    if (condition.type === "icon") {
      const parsed = badgeLabel(condition.badge, context);
      if (parsed && parsed !== condition.badge) return parsed;
      if (condition.label && !/ICON\(/i.test(condition.label)) return condition.label;
      return "卡面图标条件";
    }
    return condition.label || badgeLabel(condition.badge, context) || "条件";
  }

  function matchingFaction(condition, context) {
    if (!condition || condition.type !== "diplomacy") return null;
    const bonus = Number(condition.bonus);
    return diplomacyItems(context).find((item) => {
      const value = Number(item.bonus);
      if (condition.mode === "atMost") return value <= bonus;
      if (condition.mode === "only") return value === bonus;
      return value >= bonus;
    }) || null;
  }

  // ----------------------------------------------------------------------- //
  // planning
  // ----------------------------------------------------------------------- //

  function grantEntry(grant, condition, context) {
    const faction = matchingFaction(condition, context);
    return {
      resource: grant.resource,
      amount: Number(grant.amount) || 0,
      rareName: grant.rareName || "",
      badge: condition?.badge || "",
      reason: condition
        ? `${conditionLabel(condition, context)}${faction ? `（${faction.label || faction.id} ${formatBonus(faction.bonus)}）` : ""}`
        : "基础收益",
    };
  }

  // 卡面 "Gain 1 A or B resource"：数据里 resource 存的是首选，alternatives 是两个候选
  // （见 tools/scan_exploration_resource_cards.py）。规划时拆成两个可选分支，让玩家选
  // 实际拿到哪一个。
  function alternativesOf(grant) {
    if (!Array.isArray(grant?.alternatives) || grant.alternatives.length < 2) return [];
    return grant.alternatives.filter((item) => item && item.key);
  }

  function formatBonus(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "";
    return number > 0 ? `+${number}` : String(number);
  }

  function resolveActiveGrants(card, activeIndexes, context, selectedKey = "") {
    const grants = Array.isArray(card?.grants) ? card.grants : [];
    const replaced = new Set();
    activeIndexes.forEach((index) => {
      const target = grants[index]?.replaces;
      if (target !== null && target !== undefined) replaced.add(Number(target));
    });
    const result = [];
    activeIndexes.forEach((index) => {
      if (replaced.has(index)) return;
      const grant = grants[index];
      if (!grant || !grant.resource) return;
      const selected = alternativesOf(grant).find(item => item.key === selectedKey);
      result.push(grantEntry(selected ? { ...grant, resource: selected.key } : grant, grant.condition, context));
    });
    return result;
  }

  function manualEntries(card, context, variantBadge) {
    const items = Array.isArray(card?.manual) ? card.manual : [];
    return items
      .map((item) => {
        const state = conditionMet(item.condition || (item.badge ? { type: "icon", badge: item.badge } : null), context);
        return {
          text: item.text || "",
          badge: item.badge || "",
          applies: state === true,
          unknown: state === null,
          condition: item.condition || null,
          active: state === true || (state === null && (!variantBadge || item.badge === variantBadge)),
        };
      })
      .filter((item) => item.text);
  }

  function variantManual(card, context, variantBadge) {
    return manualEntries(card, context, variantBadge).filter((item) => item.active);
  }

  /**
   * Turn a card into a settlement plan.
   *
   * Returns:
   *   status   "empty" | "auto" | "choice"
   *   grants   resource changes for the automatic plan
   *   manual   effects nobody can apply automatically
   *   variants [{ id, label, badge, grants, manual }] when a printed condition
   *            cannot be resolved from the live state
   *   blocked / blockedGrants when the context prohibits gains for this stack
   */
  function planWithoutPileRestrictions(card, context = {}) {
    if (card?.diplomacyFaction) {
      context = { ...context, diplomacyFaction: card.diplomacyFaction };
    }
    const grants = Array.isArray(card?.grants) ? card.grants : [];
    const manual = manualEntries(card, context, null);
    if (!grants.length) {
      return {
        status: "empty",
        grants: [],
        manual: manual.filter((item) => item.active),
        variants: [],
        unresolved: [],
        summary: "",
      };
    }

    const activeIndexes = [];
    const unknownIndexes = [];
    const choiceIndexes = [];
    grants.forEach((grant, index) => {
      const state = conditionMet(grant.condition, context);
      if (state === true) {
        if (alternativesOf(grant).length) choiceIndexes.push(index);
        else activeIndexes.push(index);
      } else if (state === null && grant.condition) unknownIndexes.push(index);
    });

    // 二选一的那条按"选中的候选"算一份完整方案：其它已生效收益照旧，只有这条换成
    // 候选资源。selectedKey 为空表示还没选（基础方案里就不放这条）。
    const activeIndexesFor = (selectedKey) => [
      ...activeIndexes,
      ...choiceIndexes.filter((index) => selectedKey
        && alternativesOf(grants[index]).some((item) => item.key === selectedKey)),
    ];

    const baseGrants = resolveActiveGrants(card, activeIndexes, context);
    if (!unknownIndexes.length && !choiceIndexes.length) {
      return {
        status: "auto",
        grants: baseGrants,
        manual: manual.filter((item) => item.active),
        variants: [],
        unresolved: [],
        summary: summarize(baseGrants, context),
      };
    }

    const variants = [];
    // 二选一时不给"按基础值结算"：那等于替玩家选（或什么都不给），必须让玩家点一个。
    if (baseGrants.length && !choiceIndexes.length) {
      variants.push({
        id: "base",
        label: `按基础值结算${baseGrants.length ? `（${summarize(baseGrants, context)}）` : ""}`,
        badge: "",
        grants: baseGrants,
        manual: variantManual(card, context, ""),
      });
    }
    choiceIndexes.forEach((index) => {
      const grant = grants[index];
      const all = alternativesOf(grant).map((item) => grantName({ resource: item.key }, context));
      alternativesOf(grant).forEach((alternative) => {
        variants.push({
          id: `choice:${index}:${alternative.key}`,
          label: `获得 ${grantName({ resource: alternative.key }, context)}（${all.join(" / ")} 二选一）`,
          badge: grant.condition?.badge || "",
          grants: resolveActiveGrants(card, activeIndexesFor(alternative.key), context, alternative.key),
          manual: variantManual(card, context, grant.condition?.badge || ""),
        });
      });
    });
    unknownIndexes.forEach((index) => {
      const grant = grants[index];
      const extra = grantEntry(grant, grant.condition, context);
      const variantGrants = resolveActiveGrants(card, [...activeIndexes, index], context);
      // A picture badge has no name to print, so fall back to "卡面图标条件"
      // when its icon cannot be resolved to a track threshold.
      const shortLabel = grant.condition?.type === "icon"
        ? (badgeLabel(grant.condition.badge, context) || "卡面图标条件")
        : conditionLabel(grant.condition, context);
      variants.push({
        id: `grant:${index}`,
        label: `若 ${shortLabel}：${summarize([extra], context)}`,
        badge: grant.condition?.badge || "",
        grants: variantGrants,
        manual: variantManual(card, context, grant.condition?.badge || ""),
      });
    });
    // Every mutually exclusive branch of a diplomacy card is a separate option.
    const seen = new Set();
    const uniqueVariants = variants.filter((variant) => {
      const key = variant.grants.map((grant) => `${grant.resource}x${grant.amount}`).join(",");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return {
      status: "choice",
      grants: baseGrants,
      manual: manual.filter((item) => item.active),
      variants: uniqueVariants,
      unresolved: [
        ...unknownIndexes.map((index) => ({
          badge: grants[index].condition?.badge || "",
          label: conditionLabel(grants[index].condition, context),
        })),
        ...choiceIndexes.map((index) => ({
          badge: grants[index].condition?.badge || "",
          label: `${alternativesOf(grants[index]).map((item) => grantName({ resource: item.key }, context)).join(" / ")}：二选一，请选择本次获得的资源`,
        })),
      ],
      summary: summarize(baseGrants, context),
    };
  }

  // A card such as Cycle IV #9326 can prohibit gains for its whole stack.
  // Apply that restriction after resolving replacements and diplomacy, so a
  // conditional branch cannot put a forbidden gain back into the write plan.
  function plan(card, context = {}) {
    const result = planWithoutPileRestrictions(card, context);
    if (context.blockResourceGains !== true) return result;

    const blockedGrants = [];
    const seen = new Set();
    const restrictGrants = (grants) => grants.filter((grant) => {
      if (Number(grant.amount) > 0) {
        const key = JSON.stringify([grant.resource, grant.amount, grant.rareName, grant.badge]);
        if (!seen.has(key)) {
          seen.add(key);
          blockedGrants.push(grant);
        }
        return false;
      }
      // Zero changes also need no settlement button. Resource losses remain.
      return Number(grant.amount) < 0;
    });
    const grants = restrictGrants(result.grants);
    const variants = result.variants.map((variant) => {
      const variantGrants = restrictGrants(variant.grants);
      const label = variant.id === "base"
        ? `按基础值结算（${summarize(variantGrants, context)}）`
        : `${variant.label.split("：")[0]}：${summarize(variantGrants, context)}`;
      return { ...variant, grants: variantGrants, label };
    }).filter((variant) => variant.grants.length);
    const status = result.status === "choice" && !variants.length ? "auto" : result.status;
    return {
      ...result,
      status,
      grants,
      variants,
      blocked: true,
      blockedGrants,
      summary: `本堆禁止获得资源${grants.length ? `；${summarize(grants, context)}` : ""}`,
    };
  }

  function summarize(grants, context) {
    if (!Array.isArray(grants) || !grants.length) return "无资源变化";
    return grants
      .map((grant) => {
        const badge = badgeLabel(grant.badge, context);
        return `${grantName(grant, context)} ×${grant.amount}${badge ? `（${badge}）` : ""}`;
      })
      .join("，");
  }

  // Resource names are shown in the record sheet's own wording (zh) whenever the
  // dataset carries it; the raw key is only a last resort.
  function grantName(grant, context) {
    if (grant.rareName) return rareLabel(grant.rareName);
    const dataset = getDataset(context?.dataset);
    const cycleId = context?.cycleId || "";
    const entry = dataset?.cycles?.[cycleId]?.resources?.[grant.resource];
    if (!entry) return grant.resource;
    return entry.zh || entry.en || grant.resource;
  }

  // ----------------------------------------------------------------------- //
  // writing to the record sheet
  // ----------------------------------------------------------------------- //

  function cycleResources(dataset, cycleId) {
    const data = getDataset(dataset);
    return isPlainObject(data?.cycles?.[cycleId]?.resources) ? data.cycles[cycleId].resources : {};
  }

  function storageKeyFor(dataset, cycleId, resourceKey) {
    const entry = cycleResources(dataset, cycleId)[resourceKey];
    if (entry?.storageKey) return entry.storageKey;
    return resourceKey;
  }

  function resourceLabel(dataset, cycleId, resourceKey) {
    const entry = cycleResources(dataset, cycleId)[resourceKey];
    return entry?.zh || entry?.en || resourceKey;
  }

  // Rare resources are a free-text field on the record sheet, so a second copy
  // is recorded as an appended "×N" instead of a second line.
  function appendRareName(text, name) {
    const lines = String(text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const index = lines.findIndex((line) => line.replace(/\s*×\d+$/, "").trim() === name);
    if (index < 0) {
      lines.push(name);
      return lines.join("\n");
    }
    const current = Number((lines[index].match(/×(\d+)$/) || [])[1] || 1);
    lines[index] = `${name} ×${current + 1}`;
    return lines.join("\n");
  }

  function removeRareName(text, name) {
    const lines = String(text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const index = lines.findIndex((line) => line.replace(/\s*×\d+$/, "").trim() === name);
    if (index < 0) return lines.join("\n");
    const current = Number((lines[index].match(/×(\d+)$/) || [])[1] || 1);
    const next = current - 1;
    if (next <= 0) lines.splice(index, 1);
    else lines[index] = next === 1 ? name : `${name} ×${next}`;
    return lines.join("\n");
  }

  /**
   * Compute the record-sheet changes for a plan without mutating anything.
   * The returned changes are the input of applyChanges()/revertChanges().
   */
  function planChanges(dataset, cycleId, grants) {
    return (Array.isArray(grants) ? grants : []).flatMap((grant) => {
      if (!grant || !grant.resource) return [];
      const storageKey = storageKeyFor(dataset, cycleId, grant.resource);
      const label = resourceLabel(dataset, cycleId, grant.resource);
      if (grant.rareName) {
        return [{
          type: "rare",
          storageKey,
          resource: grant.resource,
          rareName: grant.rareName,
          amount: Math.max(1, Number(grant.amount) || 1),
          label: `${rareLabel(grant.rareName)}（稀有资源）`,
        }];
      }
      return [{
        type: "add",
        storageKey,
        resource: grant.resource,
        amount: Number(grant.amount) || 0,
        label,
      }];
    });
  }

  function applyChanges(resources, changes) {
    const next = isPlainObject(resources) ? { ...resources } : {};
    (Array.isArray(changes) ? changes : []).forEach((change) => {
      if (!change) return;
      if (change.type === "rare") {
        next[change.storageKey] = appendRareName(next[change.storageKey], change.rareName);
        return;
      }
      const current = Number(next[change.storageKey] || 0);
      next[change.storageKey] = Math.max(0, current + change.amount);
    });
    return next;
  }

  function revertChanges(resources, changes) {
    const next = isPlainObject(resources) ? { ...resources } : {};
    [...(Array.isArray(changes) ? changes : [])].reverse().forEach((change) => {
      if (!change) return;
      if (change.type === "rare") {
        next[change.storageKey] = removeRareName(next[change.storageKey], change.rareName);
        return;
      }
      const current = Number(next[change.storageKey] || 0);
      next[change.storageKey] = Math.max(0, current - change.amount);
    });
    return next;
  }

  function describeChanges(changes) {
    return (Array.isArray(changes) ? changes : [])
      .map((change) => {
        if (change.type === "rare") return `${change.label} +1`;
        const sign = change.amount >= 0 ? "+" : "";
        return `${change.label}${sign}${change.amount}`;
      })
      .join("，");
  }

  return {
    KIND_RESOURCE_ONLY,
    KIND_RESOURCE_PLUS,
    KIND_NONE,
    getCard,
    cardsForCycle,
    kindOf,
    isResourceCard,
    hasResourceEffect,
    diplomacyItems,
    conditionMet,
    conditionLabel,
    badgeLabel,
    rareLabel,
    cardDisplayName,
    plan,
    summarize,
    storageKeyFor,
    resourceLabel,
    planChanges,
    applyChanges,
    revertChanges,
    describeChanges,
    appendRareName,
    removeRareName,
    formatBonus,
  };
});
