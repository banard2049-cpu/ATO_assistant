(function (root) {
  "use strict";

  const document = root.document;
  const cards = root.ATO_EXPLORATION_CARD_TRANSLATIONS || {};
  const recordStatIcons = {
    "阿尔戈号命运": "argo-fate",
    "阿尔戈号知识": "argo-knowledge",
    "巴比伦债务": "babelian-debt",
    "凝固时光": "frozen-time",
    "轮回长度": "loop-length",
    "陌生人": "strangers",
    "变节者": "defectors",
    "难民": "refugees",
    "猜忌": "paranoia",
    "悖论": "paradox",
    "人性": "humanity",
    "船员": "crew",
    "船体": "hull",
    "泰坦": "titans",
    "氧气": "oxygen",
  };
  const mapMarkerDir = "./map/images/ui-kit-v1/icons/markers/";
  const heroIconDir = "./hero/assets/";
  const factionIconDir = "./record/assets/ally/";
  const resourceIconDir = "./record/assets/resource-icons/";
  const factionIconVersion = ".png?v=apk-33a166d7c1bd-ally-black-fit1";
  const sludgeIcon = ["./assets/exploration-cards/c5/10313.png", "dark", [154, 229, 57, 35]];
  const otherIcons = {
    "装备": ["./story/assets/mixed-media/images/c4/icon-gear.svg", "dark"],
    "进展指示物": [mapMarkerDir + "progress.png"],
    "灾祸指示物": [mapMarkerDir + "doom.png"],
    "灾祸": [mapMarkerDir + "doom.png"],
    "仇敌图标": ["./map/tokens/adversary.png"],
    "仇敌符号": ["./map/tokens/adversary.png"],
    "仇敌激活": ["./map/tokens/adversary.png"],
    "仇敌追踪标记": ["./map/tokens/adversary.png"],
    "阿尔戈英雄命运": [heroIconDir + "tri_fate.png", "light"],
    "英雄命运": [heroIconDir + "tri_fate.png", "light"],
    "危险": [heroIconDir + "tri_danger.png", "light"],
    "怒气": [heroIconDir + "tri_rage.png", "light"],
    "迷宫徒阵营标记": [factionIconDir + "LABYRINTHIANS" + factionIconVersion, "dark"],
    "太阳后裔标记": [factionIconDir + "SUNHEIRS" + factionIconVersion, "dark"],
    "云贼": [factionIconDir + "CLOUDTHIEVES" + factionIconVersion, "dark"],
    "神浆指示物": sludgeIcon,
    "封锁指示物": sludgeIcon,
  };
  const iconsByCycle = new Map();
  const heroStatSymbols = [
    /(?:阿尔戈)?英雄命运(?:\s*[（(]Ψ[）)])?/u,
    /危险(?:\s*[（(]Λ[）)])?/u,
    /怒气(?:\s*[（(]Ω[）)])?/u,
  ];
  const diplomacyBadges = new Map([
    ["结盟", "Allied"],
    ["友善", "Friendly"],
    ["友善或更佳", "Friendly+"],
    ["中立", "Neutral"],
    ["交恶", "Unfriendly"],
    ["恶劣", "Denounced"],
    ["恶劣或更差", "Denounced-"],
    ["开战", "At War"],
    ["归顺涅墨西斯号", "Aligned with Nemesis"],
  ]);
  const disposalRule = /^(?:改为\s*)?(?:永久移出(?:卡|牌)组|移出(?:卡|牌)组[，,]?\s*直到下一(?:次|场)定时战斗|洗回破坏卡组)[。.]?$/;
  const debtZeroDisposalRule = /^若结算此卡后你的巴比伦债务为\s*0[，,]将此卡永久移出(?:卡|牌)组[。.]?$/;
  const fallbackPrefix = /^(?:若|如果)此(?:技能|能力)(?:未|没有)触发[，,]\s*(?:则)?/;
  const panelId = "exploration-card-translation";
  const previewId = "exploration-card-preview";
  const gap = 10;
  let panel, closeButton, heading, subtitle, content, observer;
  let anchor = null;
  let renderActive;
  let leaveTimer;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function iconsForCycle(cycle) {
    if (iconsByCycle.has(cycle)) return iconsByCycle.get(cycle);
    const icons = { ...otherIcons };
    for (const [term, key] of Object.entries(recordStatIcons)) {
      icons[term] = ["./assets/icons/" + key + ".svg?v=apk-ui-a72da92bdf63", "dark"];
    }
    // The settlement catalog and record sheet use the same resource IDs.
    const resources = root.ATO_EXPLORATION_CARD_RESOURCES?.cycles?.[cycle]?.resources || {};
    for (const [key, entry] of Object.entries(resources)) {
      icons[entry.zh] = [resourceIconDir + key + ".png?v=20261018-apk117-black-white-fit3", "dark"];
    }
    const terms = Object.keys(icons).sort((a, b) => b.length - a.length)
      .map(term => {
        const escaped = term.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
        if (term === "云贼") return escaped + "(?=地图板块)";
        return icons[term][0].startsWith(resourceIconDir) ? escaped + "(?:资源)?" : escaped;
      });
    const lookup = {
      icons,
      pattern: new RegExp([...heroStatSymbols.map(pattern => pattern.source), ...terms].join("|"), "g"),
    };
    iconsByCycle.set(cycle, lookup);
    return lookup;
  }

  function iconParts(text, lookup) {
    const parts = [];
    let end = 0;
    for (const match of text.matchAll(lookup.pattern)) {
      const input = match[0];
      // Only the Armory rules print the helmet. Mnestis-generated Gear is spelled out.
      if (input === "装备" && !text.includes("阿尔戈号武库")) continue;
      const base = input.replace(/\s*[（(][ΨΛΩ][）)]$/, "");
      const name = lookup.icons[base] ? base : base.replace(/资源$/, "");
      const [src, tone, crop] = lookup.icons[name];
      parts.push(text.slice(end, match.index), { input, src, tone, crop, name });
      end = match.index + input.length;
    }
    parts.push(text.slice(end));
    return parts;
  }

  function setIconText(node, text, lookup) {
    for (const part of iconParts(lookup.bossNames?.(text) ?? text, lookup)) {
      if (typeof part === "string") {
        if (!lookup.inline) node.append(part);
        else {
          const chunks = part.split(/((?:[+−-]|×)?\d+(?:–\d+)?\+?)/);
          chunks.forEach((value, index) => {
            if (value) node.append(index % 2 ? element("strong", "exploration-rule-value", value) : value);
          });
        }
        continue;
      }
      const { src, tone, crop, name } = part;
      const label = element("span", "exploration-translation-icon-label");
      const img = element("img", "exploration-translation-icon");
      img.alt = lookup.inline ? "" : name;
      if (tone) img.classList.add("is-" + tone);
      img.addEventListener("load", () => img.classList.add("is-loaded"), { once: true });
      img.addEventListener("error", () => {
        const visible = img.isConnected;
        if (lookup.inline) img.remove();
        else img.replaceWith(name);
        if (visible) position();
      }, { once: true });
      label.append(img);
      if (lookup.inline) label.append(name);
      node.append(label);
      if (crop) {
        const loading = root.ATOExplorationCardOverlay?.loadIcon(src, tone, crop);
        if (loading) loading.then(icon => {
          if (icon) img.src = icon.tile.toDataURL();
          else if (lookup.inline) img.remove();
          else img.replaceWith(name);
        });
        else if (lookup.inline) img.remove();
        else img.replaceWith(name);
      } else img.src = src;
    }
  }

  function ensurePanel() {
    if (panel) return;
    panel = element("aside", "exploration-translation");
    panel.id = panelId;
    panel.hidden = true;
    panel.lang = "zh-Hans";
    panel.setAttribute("data-language-ignore", "");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-labelledby", panelId + "-heading");
    if (typeof panel.showPopover === "function") panel.popover = "manual";

    const header = element("header", "exploration-translation-header");
    const titles = element("div", "exploration-translation-titles");
    heading = element("h3", "exploration-translation-title");
    heading.id = panelId + "-heading";
    subtitle = element("p", "exploration-translation-subtitle");
    subtitle.lang = "en";
    titles.append(heading, subtitle);
    closeButton = element("button", "exploration-translation-close", "×");
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "关闭中文译文");
    closeButton.addEventListener("click", () => close(true));
    header.append(titles, closeButton);
    content = element("div", "exploration-translation-content");
    panel.append(header, content);
    panel.addEventListener("pointerenter", clearLeave);
    panel.addEventListener("pointerleave", scheduleLeave);
    document.body.appendChild(panel);

    observer = new MutationObserver(() => {
      if (anchor && !anchor.isConnected) close();
    });
    const languageObserver = new MutationObserver(records => {
      const wasOfficial = records[0].oldValue === "official";
      const isOfficial = document.documentElement.dataset.atoLanguage === "official";
      if (!renderActive || wasOfficial === isOfficial) return;
      const scrollTop = content.scrollTop;
      renderActive();
      position();
      content.scrollTop = scrollTop;
    });
    languageObserver.observe(document.documentElement, {
      attributes: true, attributeOldValue: true, attributeFilter: ["data-ato-language"],
    });
    root.addEventListener("exploration-card-language-change", () => {
      if (!root.ATOExplorationCardOverlay.useChinese()) close();
    });
    document.addEventListener("toggle", (event) => {
      if (anchor && event.target.tagName === "DETAILS" && !event.target.open && event.target.contains(anchor)) close();
    }, true);
    document.addEventListener("pointerdown", (event) => {
      if (anchor && !anchor.contains(event.target) && !panel.contains(event.target)) close();
    }, true);
    document.addEventListener("keydown", (event) => {
      if (anchor && event.key === "Escape") {
        event.preventDefault();
        close(panel.contains(document.activeElement));
      }
    });
    root.addEventListener("resize", position);
    root.addEventListener("scroll", (event) => {
      if (anchor && (event.target === root || !panel.contains(event.target))) position();
    }, true);
  }

  function thresholdBadge(text) {
    const tracks = text.match(/^若(?:你的)?((?:阿尔戈号命运|巴比伦债务)为\s*\d+\+(?:\s*或\s*难民为\s*\d+\+)?)[，,]/);
    if (tracks) return tracks[1].replaceAll("为", " ");
    const refugees = text.match(/^如果你们有至少\s*(\d+)\s*名难民[，,]/);
    if (refugees) return "难民 " + refugees[1] + "+";
    const paranoia = text.match(/^若你们有\s*(\d+)\s*点或更多猜忌[，,]/);
    return paranoia ? "猜忌 " + paranoia[1] + "+" : "";
  }

  function preSettlementContext(context) {
    if (!context) return context;
    const applied = context.appliedEffects;
    if (!applied || typeof applied !== "object") return context;
    const receipts = Object.values(applied);
    if (!receipts.length) return context;
    const rules = context.conditionRules;
    let stats = context.stats ? { ...context.stats } : null;
    let resources = context.record?.resources ? { ...context.record.resources } : null;
    let statsChanged = false;
    let resourcesChanged = false;
    for (const receipt of receipts) {
      for (const change of receipt?.changes || []) {
        if (change?.type && change.type !== "titan" && Number.isSafeInteger(change.amount) && stats) {
          const current = rules?.recordedNumber(stats[change.type], change.type === "humanity");
          if (current !== null && current !== undefined) {
            stats[change.type] = current - change.amount;
            statsChanged = true;
          }
        }
      }
      for (const change of receipt?.resourceChanges || []) {
        if (change?.storageKey && Number.isSafeInteger(change.amount) && resources) {
          const current = rules?.recordedNumber(resources[change.storageKey]);
          if (current !== null && current !== undefined) {
            resources[change.storageKey] = Math.max(0, current - change.amount);
            resourcesChanged = true;
          }
        }
      }
    }
    if (!statsChanged && !resourcesChanged) return context;
    return {
      ...context,
      ...(statsChanged ? { stats } : {}),
      ...(resourcesChanged ? { record: { ...context.record, resources } } : {}),
    };
  }

  function evaluateCondition(cycle, id, [badge, text], context) {
    const rules = context?.conditionRules;
    if (!rules || context.cycleId !== cycle) return null;
    const resourceRules = context.resourceRules;
    const ruleCard = resourceRules?.getCard(context.dataset, cycle, id);
    const key = cycle + ":" + id;
    if (/^(?:若|如果)此(?:技能|能力)(?:未|没有)触发/.test(text)) return null;
    const diplomacyBadge = diplomacyBadges.get(badge);
    if (diplomacyBadge) {
      const match = [...(ruleCard?.grants || []), ...(ruleCard?.manual || [])]
        .find(({ condition }) => condition?.type === "diplomacy" && condition.badge === diplomacyBadge);
      return match ? resourceRules.conditionMet(match.condition, context) : null;
    }
    if (key === "c2:13635" && !badge) {
      const band = text.match(/^(\d+)(?:–(\d+)|\+)：/);
      if (band) {
        const stock = rules.recordedNumber(context.record?.resources?.["c2-violentAmbrosia"]);
        if (stock === null) return null;
        return stock >= Number(band[1]) && (!band[2] || stock <= Number(band[2]));
      }
    }
    const condition = rules.conditionFromBadge(badge || thresholdBadge(text), cycle);
    if (!condition) return null;
    // These removal clauses follow a successful Paradox effect.
    if (cycle === "c3" && text.startsWith("改为移出卡组")) {
      if (key === "c3:13541") {
        const removal = rules.simpleConditionalEffects(ruleCard, context)[0]?.removal;
        return removal === "remove" ? true : removal ? false : null;
      }
      if (["c3:13536", "c3:13538", "c3:13540"].includes(key)) {
        const triggered = rules.conditionMet(rules.conditionFromBadge("悖论 3+", cycle), context);
        if (triggered !== true) return triggered === false ? false : null;
        const removal = rules.simpleConditionalEffects(ruleCard, context)[0]?.removal;
        return removal === "remove" ? true : removal ? false : null;
      }
    }
    // Check Paradox after the preceding printed effect on these cards.
    if (key === "c3:13535" || key === "c3:13541") {
      const before = rules.recordedNumber(context.stats?.paradox);
      let change = -2;
      if (key === "c3:13541") {
        if (context.mapKnown !== true || !Array.isArray(context.mapFactions)) return null;
        change = context.mapFactions.includes("sunheirs") ? 1 : 0;
      }
      const stats = { ...context.stats, paradox: before === null ? null : Math.max(0, before + change) };
      return rules.conditionMet(condition, { ...context, stats });
    }
    return rules.conditionMet(condition, context);
  }

  function thresholdMatcher(cycle, id, context) {
    return (row) => evaluateCondition(cycle, id, row, context) === true;
  }

  function stripInstead(text) {
    return text.replace(/^改为\s*/, "");
  }

  function stripFallback(text) {
    return text.replace(fallbackPrefix, "");
  }

  // Narrow a drawn card's printed rules to only the effect(s) that will resolve
  // (or whose condition is still undetermined). Merchant exchange tables and
  // disposal/pursuit footers are omitted because the card's trade button and
  // exploration controls handle them directly.
  function resolveActiveRules(cycle, id, card, context) {
    const key = cycle + ":" + id;
    const raw = (card.rules || []).filter(([, text]) => !disposalRule.test(text) && !debtZeroDisposalRule.test(text));
    const isMerchant = raw.some(row => branchType(row) === "exchange");
    const nonExchange = [];
    for (let index = 0; index < raw.length; index++) {
      const row = raw[index];
      const next = raw[index + 1];
      if (branchType(row) === "exchange") continue;
      if (next && branchType(next) === "exchange" && leadsInto(row, next, "exchange")) continue;
      nonExchange.push(row);
    }
    const merchantSummary = ["", "可与商人兑换资源（最多 5 类）。"];

    const ctx = preSettlementContext(context);
    const rules = ctx?.conditionRules;
    const hasContext = Boolean(rules && ctx.cycleId === cycle);
    const metSet = new Set();
    const keepRow = (row, met = false) => {
      if (met) metSet.add(row);
      return row;
    };

    if (!hasContext) {
      return { rows: isMerchant ? [merchantSummary, ...nonExchange] : nonExchange, merchant: isMerchant, isMet: () => false };
    }

    const evalRow = (row) => evaluateCondition(cycle, id, row, ctx);
    const stat = (name, signed = false) => rules.recordedNumber(ctx.stats?.[name], signed);
    const mapKnown = ctx.mapKnown === true && Array.isArray(ctx.mapFactions);

    // Special multi-clause narrative cards with interdependent branches.
    if (key === "c4:9333") {
      const hasRecord = Boolean(ctx.wishReceipt || ctx.record?.cycle || ctx.record?.resources || ctx.record?.explorationPersistentEffects);
      if (!hasRecord) return { rows: nonExchange, merchant: false, isMet: (row) => evalRow(row) === true };
      const wish = ctx.wishReceipt ? ctx.wishReceipt.beforeState : ctx.record?.explorationPersistentEffects?.c4?.stringWish;
      if (Number(wish?.remaining || 0) <= 0) {
        return { rows: nonExchange.slice(0, 2), merchant: false, isMet: () => false };
      }
      const penalty = evalRow(nonExchange[4]);
      const resource = wish.resource;
      const storageKey = resource === "cursedDerelict" ? "c4-cursedDerelict" : "c4-imperialScroll";
      const stock = rules.recordedNumber(ctx.record?.resources?.[storageKey] ?? 0);
      if (penalty !== null && stock !== null && (resource === "cursedDerelict" || resource === "imperialScroll")) {
        const need = resource === "cursedDerelict" ? (penalty ? 5 : 3) : (penalty ? 3 : 2);
        const label = resource === "cursedDerelict" ? "诅咒船骇" : "帝国卷轴";
        if (stock < need) {
          return { rows: [["", "无法失去所需资源，巴比伦债务 +1，并擦除 1 个许愿线标记。"]], merchant: false, isMet: () => false };
        }
        const row = [penalty ? nonExchange[4][0] : "", `失去 ${need} 个${label}，并擦除 1 个许愿线标记。`];
        if (penalty) metSet.add(row);
        return { rows: [row], merchant: false, isMet: (item) => metSet.has(item) };
      }
      return { rows: nonExchange.slice(2), merchant: false, isMet: (row) => evalRow(row) === true };
    }

    // Build a working list of rows after card-specific branch narrowing;
    // any remaining conditional badges are filtered in the general pass below.
    let working = nonExchange;
    if (key === "c1:6400") {
      const strangers = stat("strangers"), crew = stat("crew");
      if (strangers !== null && crew !== null) {
        const groups = Math.floor(strangers / 3);
        const crewLoss = Math.min(crew, groups);
        working = [];
        if (groups > 0) working.push(nonExchange[0]);
        if (crewLoss === 0) working.push(groups === 0 ? ["", "获得 1 名陌生人。"] : nonExchange[1]);
        working.push(nonExchange[2]);
      }
    } else if (key === "c1:6437") {
      if (mapKnown) {
        const onLabyrinth = ctx.mapFactions.includes("labyrinthians");
        const strangers = stat("strangers");
        working = [["", onLabyrinth ? "获得 2 名陌生人。" : "获得 1 名陌生人。"]];
        if (strangers === null || strangers + (onLabyrinth ? 2 : 1) >= 3) working.push(nonExchange[1]);
        working.push(...nonExchange.slice(2));
      }
    } else if (["c2:13630", "c2:13631", "c2:13632", "c2:13633", "c4:9330", "c4:9331"].includes(key)) {
      const fallbackIndex = nonExchange.findIndex(([, text]) => fallbackPrefix.test(text));
      const primary = evalRow(nonExchange[0]);
      if (fallbackIndex > 0 && primary === true) {
        working = nonExchange.filter((_, index) => index !== fallbackIndex);
      } else if (fallbackIndex > 0 && primary === false) {
        working = [["", stripFallback(nonExchange[fallbackIndex][1])], ...nonExchange.slice(fallbackIndex + 1)];
      }
    } else if (key === "c2:13634") {
      const primary = evalRow(nonExchange[0]);
      if (primary === false) working = nonExchange.filter(([badge]) => Boolean(badge));
    } else if (key === "c2:13635") {
      const stock = rules.recordedNumber(ctx.record?.resources?.["c2-violentAmbrosia"]);
      if (stock !== null) {
        const bandRows = stock <= 15 ? [nonExchange[1]] : stock <= 25 ? nonExchange.slice(2, 4) : nonExchange.slice(4, 6);
        working = [...bandRows, nonExchange[6]];
      }
    } else if (key === "c3:13534") {
      const p3 = evalRow(nonExchange[0]);
      if (p3 === true) working = [nonExchange[0], ...nonExchange.slice(2)];
      else if (p3 === false) working = [["", stripFallback(nonExchange[1][1])], ...nonExchange.slice(2)];
    } else if (["c3:13536", "c3:13538", "c3:13540"].includes(key)) {
      const p3 = evalRow(nonExchange[0]);
      if (p3 === true) working = [nonExchange[0]];
      else if (p3 === false) working = [["", stripFallback(nonExchange[1][1])]];
    } else if (key === "c3:13541") {
      const rows = [];
      if (!mapKnown) rows.push(nonExchange[0]);
      else if (ctx.mapFactions.includes("sunheirs")) rows.push(["", "获得+1悖论。"]);
      const p3 = evalRow(nonExchange[1]);
      if (p3 === true) rows.push(nonExchange[1]);
      else if (p3 === false) rows.push(["", stripFallback(nonExchange[2][1])]);
      else rows.push(nonExchange[1], nonExchange[2]);
      working = rows;
    } else if (key === "c4:9329") {
      const debt = stat("babelianDebt");
      const hasResources = Boolean(ctx.record && (ctx.record.resources || ctx.record.cycle));
      if (debt !== null && hasResources) {
        const costs = debt >= 3 ? [5, 3, 2] : [3, 2, 1];
        const stocks = ["c4-cursedDerelict", "c4-imperialScroll", "c4-babylonianContraption"]
          .map(storage => rules.recordedNumber(ctx.record?.resources?.[storage] ?? 0));
        if (stocks.every(value => value !== null)) {
          const canPay = stocks.some((value, index) => value >= costs[index]);
          if (canPay) working = [nonExchange[0], nonExchange[1], nonExchange[3]];
          else working = [["", "无法失去所需资源，获得 1 枚灾祸指示物。"], nonExchange[3]];
        }
      }
    } else if (key === "c4:9332") {
      const atWar = evalRow(nonExchange[3]);
      if (atWar === true) {
        const replaced = [nonExchange[3][0], stripInstead(nonExchange[3][1])];
        metSet.add(replaced);
        working = [nonExchange[0], nonExchange[2], replaced];
      } else if (atWar === false) {
        working = [nonExchange[0], nonExchange[1], nonExchange[2]];
      }
    } else if (key === "c4:9334") {
      if (mapKnown) {
        const onCloud = ctx.mapFactions.includes("cloudThieves");
        const debt = stat("babelianDebt");
        working = [["", onCloud ? "巴比伦债务 +2。" : "巴比伦债务 +1。"]];
        if (debt === null) working.push(nonExchange[1], nonExchange[2]);
        else if (debt + (onCloud ? 2 : 1) >= 3) working.push(nonExchange[1]);
        else working.push(["", stripFallback(nonExchange[2][1])]);
        working.push(...nonExchange.slice(3));
      }
    } else if (key === "c4:9340") {
      const debt = stat("babelianDebt"), crew = stat("crew");
      if (debt !== null && crew !== null) {
        const crewLost = debt >= 3 && crew > 1;
        if (crewLost) working = [nonExchange[0], nonExchange[1], nonExchange[4]];
        else if (debt < 3) working = [nonExchange[1], ["", "巴比伦债务 +1。"], nonExchange[4]];
        else working = [nonExchange[1], nonExchange[2], nonExchange[3], nonExchange[4]];
      }
    } else if (key === "c5:10306") {
      const paranoia = stat("paranoia"), crew = stat("crew");
      if (paranoia !== null) {
        if (paranoia < 3) working = [nonExchange[2]];
        else if (crew !== null && crew > 1) working = [nonExchange[0], nonExchange[2]];
      }
    } else if (key === "c5:10310") {
      const paranoia = stat("paranoia");
      if (paranoia !== null && paranoia < 3) working = [nonExchange[1]];
    } else if (key === "c5:10314") {
      const paranoia = stat("paranoia");
      if (paranoia !== null && paranoia + 1 < 3) working = [nonExchange[0], nonExchange[2]];
    }

    // General pass: narrow diplomacy menus, replacement pairs, and conditional badges.
    const resolved = [];
    let index = 0;
    while (index < working.length) {
      const row = working[index];
      const next = working[index + 1];

      // 1) Base row followed by one or more "[condition] 改为..." replacements.
      if (!row[0] && next && next[0] && next[1].startsWith("改为")) {
        const replacements = [];
        let cursor = index + 1;
        while (cursor < working.length && working[cursor][0] && working[cursor][1].startsWith("改为")) {
          replacements.push({ row: working[cursor], state: evalRow(working[cursor]) });
          cursor++;
        }
        const matched = replacements.filter(item => item.state === true);
        if (matched.length) {
          for (const item of matched) {
            resolved.push(keepRow([item.row[0], stripInstead(item.row[1])], true));
          }
        } else {
          resolved.push(keepRow(row, evalRow(row) === true));
          for (const item of replacements) {
            if (item.state === null) resolved.push(item.row);
          }
        }
        index = cursor;
        continue;
      }

      // 2) Diplomacy menu lead followed by diplomacy branches.
      if (!row[0] && next && diplomacyBadges.has(next[0]) && leadsInto(row, next, "diplomacy")) {
        const branches = [];
        let cursor = index + 1;
        while (cursor < working.length && diplomacyBadges.has(working[cursor][0])) {
          branches.push({ row: working[cursor], state: evalRow(working[cursor]) });
          cursor++;
        }
        const resolvedAll = branches.every(item => item.state !== null);
        if (resolvedAll) {
          for (const item of branches) {
            if (item.state === true) resolved.push(keepRow(item.row, true));
          }
        } else {
          resolved.push(row);
          for (const item of branches) {
            if (item.state !== false) resolved.push(keepRow(item.row, item.state === true));
          }
        }
        index = cursor;
        continue;
      }

      // 3) Standalone row with a condition badge (or pre-marked met replacement).
      if (metSet.has(row)) {
        resolved.push(row);
        index++;
        continue;
      }
      if (row[0]) {
        const state = evalRow(row);
        if (state !== false) resolved.push(keepRow(row, state === true));
        index++;
        continue;
      }

      // 4) Unconditional row.
      resolved.push(keepRow(row, evalRow(row) === true));
      index++;
    }

    return {
      rows: isMerchant ? [merchantSummary, ...resolved] : resolved,
      merchant: isMerchant,
      isMet: (row) => metSet.has(row),
    };
  }

  const shortDiplomacyBadges = new Map([
    ["友善或更佳", "友善+"],
    ["Friendly+", "友善+"],
    ["恶劣或更差", "恶劣−"],
    ["Denounced-", "恶劣−"],
  ]);

  const positiveDiplomacyBadges = new Set(["结盟", "友善", "友善或更佳", "友善+", "Allied", "Friendly", "Friendly+"]);
  const neutralDiplomacyBadges = new Set(["中立", "Neutral"]);
  const negativeDiplomacyBadges = new Set(["交恶", "恶劣", "恶劣或更差", "恶劣−", "开战", "归顺涅墨西斯号", "Unfriendly", "Denounced", "Denounced-", "At War", "Aligned with Nemesis"]);

  function conditionTone(conditionText, effectText = "") {
    const text = String(conditionText || "").trim();
    if (positiveDiplomacyBadges.has(text)) return "positive";
    if (neutralDiplomacyBadges.has(text)) return "neutral";
    if (negativeDiplomacyBadges.has(text)) return "negative";
    const effect = String(effectText || "");
    if (/难民/.test(text) && (/(?:资源|×\d+|阿尔戈号命运\s*[−-]\d+)/.test(effect) || /(?:\+\d+.*(?:迷宫碎片|岩雕|舰材|战械|独眼巨人牙齿))/.test(effect))) {
      return "positive";
    }
    if (/(?:命运|难民|债务|悖论|猜忌)/.test(text)) return "negative";
    return "neutral";
  }

  function buildConditionBadge(conditionText, lookup, met = false, effectText = "") {
    const tone = conditionTone(conditionText, effectText);
    const group = element("span", `exploration-condition-group is-${tone}${met ? " is-met" : ""}`);
    const parts = String(conditionText || "").trim().split(/\s+或\s+/);
    parts.forEach((rawPart, index) => {
      if (index > 0) group.append(element("span", "exploration-condition-or", "或"));
      const part = rawPart.trim();
      const shortLabel = shortDiplomacyBadges.get(part);
      if (shortLabel) {
        const hex = element("span", "exploration-condition-hex", shortLabel);
        hex.title = part;
        group.append(hex);
        return;
      }
      const trackMatch = part.match(/^(.+?)\s*(?:(≥|≤|=)\s*(\d+)|(\d+[+−-]?))$/);
      if (trackMatch) {
        const stat = trackMatch[1].trim();
        const op = trackMatch[2];
        const value = op
          ? trackMatch[3] + (op === "≥" ? "+" : op === "≤" ? "−" : "")
          : trackMatch[4].replace("-", "−");
        const iconEntry = lookup.icons[stat];
        if (iconEntry) {
          const hex = element("span", "exploration-condition-hex is-track");
          hex.title = `${stat} ${value}`;
          const img = element("img", "exploration-condition-hex-icon");
          img.alt = stat;
          img.src = iconEntry[0];
          img.addEventListener("error", () => img.replaceWith(stat), { once: true });
          const sep = element("span", "exploration-condition-hex-sep", "/");
          sep.setAttribute("aria-hidden", "true");
          const val = element("span", "exploration-condition-hex-val", value);
          hex.append(img, sep, val);
          group.append(hex);
          return;
        }
      }
      const hex = element("span", "exploration-condition-hex", part);
      group.append(hex);
    });
    return group;
  }

  function renderConditionBadge(node, text, cycle, met = false, effectText = "") {
    if (!node) return;
    const lookup = lookupWithNames(iconsForCycle(cycle));
    const badge = buildConditionBadge(text, lookup, met, effectText);
    node.replaceChildren(badge);
  }

  function renderRule(row, lookup, thresholdMet) {
    const [condition, text] = row;
    const rule = element("li", "exploration-translation-rule");
    const met = thresholdMet(row);
    rule.classList.toggle("is-threshold-met", met);
    if (condition) {
      rule.append(buildConditionBadge(condition, lookup, met, text));
      rule.classList.add("has-condition");
    }
    const body = element("span", "exploration-translation-rule-text");
    setIconText(body, text, lookup);
    rule.append(body);
    return rule;
  }

  function branchType([condition, text]) {
    if (diplomacyBadges.has(condition)) return "diplomacy";
    if (!condition && text.includes("→")) return "exchange";
    if (condition && text.startsWith("改为")) return "replacement";
    return "";
  }

  function leadsInto([condition, text], next, type) {
    if (condition || !next) return false;
    if (type === "diplomacy" && /外交关系.*结算|结算.*外交关系/.test(text)) return true;
    if (type === "exchange") return /^(?:商人)?(?:贸易|交易)/.test(text);
    return next[0] && next[1].startsWith("改为");
  }

  function renderRules(rows, lookup, thresholdMet) {
    const list = element("ul", "exploration-translation-rules");
    let index = 0;
    while (index < rows.length) {
      const row = rows[index];
      const next = rows[index + 1];
      const type = branchType(row);
      const nextType = next && branchType(next);
      const hasLead = !type && nextType && leadsInto(row, next, nextType);
      const groupType = type || (hasLead ? nextType : "");
      if (!groupType) {
        list.append(renderRule(row, lookup, thresholdMet));
        index++;
        continue;
      }
      const group = element("li", "exploration-translation-rule-group");
      if (hasLead) {
        const lead = element("div", "exploration-translation-rule-lead");
        lead.classList.toggle("is-threshold-met", thresholdMet(row));
        setIconText(lead, row[1], lookup);
        group.append(lead);
        index++;
      }
      const branches = element("ul", "exploration-translation-branches");
      while (index < rows.length && branchType(rows[index]) === groupType) {
        branches.append(renderRule(rows[index], lookup, thresholdMet));
        index++;
      }
      group.append(branches);
      list.append(group);
    }
    return list;
  }

  function currentLanguage() {
    return root.ATO_LANGUAGE?.get() || document.documentElement.dataset.atoLanguage;
  }

  function lookupWithNames(lookup) {
    return { ...lookup, bossNames: root.ATO_THEATRE_TERMS?.bossNameTranslator?.(currentLanguage()) };
  }

  function renderTranslation(target, card, lookup, thresholdMet) {
    // Older transcriptions can include the printed footer among the rule rows.
    let footerStart = card.rules.length;
    while (footerStart > 0 && disposalRule.test(card.rules[footerStart - 1][1])) footerStart--;
    target.replaceChildren(renderRules(card.rules.slice(0, footerStart), lookup, thresholdMet));
    const footer = element("ul", "exploration-translation-footer");
    for (const row of card.rules.slice(footerStart)) footer.append(renderRule(row, lookup, thresholdMet));
    for (const text of card.footers || []) footer.append(renderRule(["", text], lookup, thresholdMet));
    if (footer.childElementCount) {
      target.append(footer);
    }
  }

  function position() {
    if (!anchor) return;
    const bounds = anchor.getBoundingClientRect();
    const viewport = document.documentElement;
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!anchor.isConnected || !bounds.width || bounds.bottom <= 0 || bounds.top >= height) {
      close();
      return;
    }
    const sheet = width < 660;
    panel.classList.toggle("is-sheet", sheet);
    if (sheet) {
      panel.style.left = "";
      panel.style.top = "";
      return;
    }
    const panelWidth = panel.offsetWidth;
    const panelHeight = panel.offsetHeight;
    const right = bounds.right + gap;
    const left = bounds.left - gap - panelWidth;
    const below = bounds.bottom + gap;
    const roomBelow = height - below;
    const side = right + panelWidth <= width - gap ? right : left >= gap ? left : null;
    const x = side ?? bounds.left;
    const y = side !== null ? bounds.top : roomBelow >= panelHeight || roomBelow >= bounds.top ? below : bounds.top - panelHeight - gap;
    panel.style.left = Math.max(gap, Math.min(x, width - panelWidth - gap)) + "px";
    panel.style.top = Math.max(gap, Math.min(y, height - panelHeight - gap)) + "px";
  }

  function clearLeave() {
    root.clearTimeout(leaveTimer);
  }

  function scheduleLeave(event) {
    if (!anchor || anchor.contains(event.relatedTarget) || panel.contains(event.relatedTarget)) return;
    clearLeave();
    leaveTimer = root.setTimeout(close, 160);
  }

  function close(restoreFocus = false) {
    if (!anchor) return;
    clearLeave();
    observer.disconnect();
    const previous = anchor;
    anchor = null;
    renderActive = null;
    if (panel.popover) panel.hidePopover();
    panel.hidden = true;
    if (restoreFocus && previous.isConnected) previous.focus({ preventScroll: true });
  }

  const EXPLORATION_TERM_SCOPE = ".exploration-tools, .exploration-drawn-card, .exploration-card-rules, .exploration-translation, .exploration-card-preview, .exploration-trade-dialog, .step-track-reminder.exploration-card";

  function translateOfficialText(text) {
    if (currentLanguage() !== "official" || !text) return text;
    return root.ATO_LANGUAGE?.translate?.(text, [EXPLORATION_TERM_SCOPE]) ?? text;
  }

  function applyOfficialTerms(node) {
    if (currentLanguage() !== "official" || !node || !root.ATO_LANGUAGE?.translate) return;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const next = root.ATO_LANGUAGE.translate(walker.currentNode.nodeValue, [EXPLORATION_TERM_SCOPE]);
      if (walker.currentNode.nodeValue !== next) walker.currentNode.nodeValue = next;
    }
  }

  function openHover(face, card, lookup, getThresholdMatcher) {
    clearLeave();
    if (anchor !== face) {
      close();
      anchor = face;
      renderActive = () => {
        const names = lookupWithNames(lookup);
        heading.textContent = translateOfficialText(names.bossNames?.(card.zh) ?? card.zh);
        subtitle.textContent = card.code ? card.en + " · " + card.code : card.en;
        renderTranslation(content, card, names, getThresholdMatcher());
        applyOfficialTerms(content);
      };
      renderActive();
      panel.hidden = false;
      if (panel.popover) panel.showPopover();
      content.scrollTop = 0;
      observer.observe(document.body, { subtree: true, childList: true });
    }
    position();
  }

  function showCardPreview(face, cycle, id, card, lookup, getThresholdMatcher, original = false) {
    const previous = document.getElementById(previewId);
    if (previous?.open) return;
    previous?.remove();
    close();
    const overlay = root.ATOExplorationCardOverlay;
    const preview = overlay?.preview(face, cycle, id);
    const source = preview?.source || (face.tagName === "IMG" ? face.src : `./assets/exploration-cards/${cycle}/${id}.png`);
    const chineseName = translateOfficialText(lookup.bossNames?.(card.zh) ?? card.zh);
    const originalName = card.en || chineseName;
    const dialog = element("dialog", "exploration-card-preview");
    dialog.id = previewId;
    dialog.setAttribute("aria-labelledby", previewId + "-heading");
    dialog.setAttribute("data-language-ignore", "");

    let chinese = !original && (overlay?.useChinese() ?? currentLanguage() !== "en");
    const header = element("header", "exploration-card-preview-header");
    const title = element("h3", "exploration-translation-title", chinese ? chineseName : originalName);
    title.id = previewId + "-heading";
    const actions = element("div", "exploration-card-preview-actions");
    const toggleLanguage = element("button", "secondary");
    toggleLanguage.type = "button";
    const dismiss = element("button", "secondary", "关闭");
    dismiss.type = "button";
    dismiss.autofocus = true;
    actions.append(toggleLanguage, dismiss);
    header.append(title, actions);

    const stage = element("div", "exploration-card-preview-stage");
    stage.classList.toggle("is-rotated", Boolean(preview?.rotate));
    const image = element("img", "exploration-card-preview-face");
    image.alt = originalName;
    image.src = source;
    stage.append(image);
    const status = element("p", "exploration-card-preview-status", "正在加载中文卡面…");
    status.setAttribute("role", "status");
    status.hidden = true;
    const fallback = element("div", "exploration-card-preview-fallback");
    fallback.lang = "zh-Hans";
    fallback.hidden = true;
    dialog.append(header, stage, status, fallback);

    let revision = 0;
    async function refresh() {
      if (!dialog.open) return;
      const request = ++revision;
      if (!original) chinese = overlay?.useChinese() ?? chinese;
      title.textContent = chinese ? chineseName : originalName;
      toggleLanguage.textContent = chinese ? "原文" : "译文";
      toggleLanguage.setAttribute("aria-pressed", String(chinese));
      fallback.hidden = true;
      status.hidden = !(chinese && preview);
      const localized = chinese && preview ? await preview.translate() : null;
      if (!dialog.open || request !== revision) return;
      status.hidden = true;
      image.src = localized || source;
      image.alt = localized ? chineseName : originalName;
      if (chinese && !localized) {
        renderTranslation(fallback, card, lookup, getThresholdMatcher());
        applyOfficialTerms(fallback);
        fallback.hidden = false;
      }
    }

    toggleLanguage.addEventListener("click", () => {
      if (overlay && !original) overlay.setChinese(!chinese);
      else {
        chinese = !chinese;
        void refresh();
      }
    });
    dismiss.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });
    root.addEventListener("exploration-card-language-change", refresh);
    dialog.addEventListener("close", () => {
      root.removeEventListener("exploration-card-language-change", refresh);
      dialog.remove();
    }, { once: true });
    document.body.append(dialog);
    face.focus({ preventScroll: true });
    dialog.showModal();
    void refresh();
  }

  // Drawn cards show only the printed effect(s) that will resolve (or whose
  // condition cannot yet be determined). When the settlement block already
  // displays every active effect, pass { body: false } to render only the header
  // so no text is duplicated. Inspecting the scan still shows the full card.
  function renderEffects(target, cycle, id, getContext, options = {}) {
    const card = cards[cycle + ":" + id];
    if (!card?.rules?.length) return false;
    const lookup = { ...lookupWithNames(iconsForCycle(cycle)), inline: true };
    const context = getContext?.(cycle, id);
    const match = () => thresholdMatcher(cycle, id, getContext?.(cycle, id));
    const header = element("header", "exploration-rule-header");
    const name = element("h3", "exploration-rule-title", lookup.bossNames?.(card.zh) ?? card.zh);
    if (card.en) name.setAttribute("data-english-text", card.en);
    header.append(name);
    if (card.code) header.append(element("span", "exploration-rule-code", card.code));
    const preview = element("button", "exploration-show-original", "查看原卡");
    preview.type = "button";
    preview.setAttribute("data-english-text", "View original");
    preview.setAttribute("data-dashboard-readonly-allowed", "");
    preview.setAttribute("aria-haspopup", "dialog");
    preview.addEventListener("click", () => {
      showCardPreview(preview, cycle, id, card, lookupWithNames(iconsForCycle(cycle)), match, true);
    });
    header.append(preview);
    if (options.body === false) {
      target.replaceChildren(header);
      return true;
    }
    const active = resolveActiveRules(cycle, id, card, context);
    if (active.rows.length) {
      const body = element("div", "exploration-rule-body");
      body.lang = "zh-Hans";
      body.replaceChildren(renderRules(active.rows, lookup, active.isMet));
      target.replaceChildren(header, body);
    } else if (!active.merchant) {
      const body = element("div", "exploration-rule-body");
      body.lang = "zh-Hans";
      const empty = element("p", "exploration-rule-empty", "当前无生效效果");
      empty.setAttribute("data-english-text", "No effects apply");
      body.append(empty);
      target.replaceChildren(header, body);
    } else {
      target.replaceChildren(header);
    }
    return true;
  }

  function renderRichText(node, text, cycle) {
    if (!node) return;
    const lookup = { ...lookupWithNames(iconsForCycle(cycle)), inline: true };
    setIconText(node, String(text ?? ""), lookup);
  }

  function bind(face, cycle, id, getContext) {
    root.ATOExplorationCardOverlay?.bind(face, cycle, id);
    const card = cards[cycle + ":" + id];
    if (!card) return;
    const lookup = iconsForCycle(cycle);
    const getThresholdMatcher = () => thresholdMatcher(cycle, id, getContext?.(cycle, id));
    face.classList.add("exploration-translation-trigger");
    face.tabIndex = 0;
    face.setAttribute("role", "button");
    face.setAttribute("aria-label", "查看卡面：" + card.zh);
    face.setAttribute("aria-controls", previewId);
    face.setAttribute("aria-haspopup", "dialog");
    face.setAttribute("data-dashboard-readonly-allowed", "");
    face.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse" || face.classList.contains("has-exploration-localization") || document.getElementById(previewId)?.open) return;
      if (root.ATOExplorationCardOverlay?.useChinese() === false) return;
      ensurePanel();
      openHover(face, card, lookup, getThresholdMatcher);
    });
    face.addEventListener("pointerleave", (event) => {
      if (anchor === face) scheduleLeave(event);
    });
    const open = () => showCardPreview(face, cycle, id, card, lookupWithNames(lookup), getThresholdMatcher);
    face.addEventListener("click", (event) => {
      event.preventDefault();
      open();
    });
    face.addEventListener("keydown", (event) => {
      if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      open();
    });
  }

  root.ATO_EXPLORATION_TRANSLATION_PREVIEW = {
    bind,
    renderEffects,
    renderRichText,
    renderConditionBadge,
    resolveActiveRules: (cycle, id, context) => {
      const card = cards[cycle + ":" + id];
      return card ? resolveActiveRules(cycle, id, card, context) : null;
    },
    iconParts: (text, cycle) => iconParts(text, iconsForCycle(cycle)),
  };
})(window);
