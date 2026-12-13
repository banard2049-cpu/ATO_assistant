(function () {
  "use strict";

  const base = new URL(".", document.currentScript.src);
  const overlay = document.getElementById("imageZoomOverlay");
  const image = document.getElementById("imageZoomImg");
  const toggle = document.getElementById("imageZoomTranslationToggle");
  const face = document.getElementById("imageZoomTranslationFace");
  const previewImageProperty = "--card-translation-image";
  const paintedClass = "card-translation-painted";
  const storageKey = "aibp-card-translation-v1";
  const cacheLimit = 60;
  // 翻译开关属于浏览偏好：大图、牌堆、第二屏都读同一份，刷新后还在。
  const hasPage = typeof document.querySelectorAll === "function" && Boolean(document.body);
  const fontFamily = '"Microsoft YaHei", "Noto Sans CJK SC", "PingFang SC", sans-serif';
  const flavorFont = 'SimSun, "宋体", "Songti SC", "Noto Serif CJK SC", serif';
  const wordSegmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("zh-Hans", { granularity: "word" }) : null;
  const translatedBoss = /^ps\/(?:MIDASCORE|DEMIDJINN|THE_BABELIAN_LUNACY|DAHAKA|DRAGON_OF_PHOBOS|MEDUKETOS|UR_FLEECE|TITAN_X)\//i;
  const fanPanelBack = /^ps\/([A-Z][A-Z0-9_]+)\/\1_TR_(?:II|IV|V|VI)_001\.jpg$/i;
  const sealedImage = /^ps\/other\/3b6e9d20\/[a-f0-9]+\.bin$/i;
  const storyIcon = (name, cycle = 5) => `../story/assets/mixed-media/images/c${cycle}/icon-${name}.svg`;
  const recordIcon = name => `../assets/icons/${name}.svg`;
  const heroIcon = name => `../hero/assets/tri_${name}.png`;
  const heroSkill = name => `../hero/assets/skill_${name}.png`;
  const mapIcon = name => `../map/images/ui-kit-v1/icons/markers/${name}.svg`;
  const movementIcon = storyIcon("move-action");
  const priorityTarget = [recordIcon("priority-target"), {
    path: "ps/MIDASCORE/MIDASCORE_AI_I_004.jpg", crop: [2387, 6076, 2867, 6419],
  }];
  const priorityLabel = "首要目标";
  const prioritySuffix = "指示物";
  const priorityTokenLabel = priorityLabel + prioritySuffix;
  const priorityInk = "#a42e36";
  const redPriorityText = "\uf8ff";
  const redPriorityTokenText = "\uf8fb";
  const inlineBold = new Map([
    ["\uf8fe", "额外攻击"],
    ["\uf8fd", "挣脱！"],
    ["\uf8fc", "你的回合结束时："],
  ]);
  const panelBold = new Map([
    "始徒轮结束时：", "始徒轮开始时，", "泰坦回合结束时：", "战斗开始时：",
    "额外设置：", "打断连招：", "连招：", "注意：", "攀登：", "失败：", "诸神不回头：",
  ].map((phrase, index) => [String.fromCharCode(0xf880 + index), phrase]));
  // One internal character per glyph keeps it indivisible during wrapping.
  const iconSources = new Map([
    ["危险", heroIcon("danger"), storyIcon("danger"), storyIcon("danger", 4)],
    ["命运", heroIcon("fate"), storyIcon("fate"), storyIcon("fate", 4)],
    ["怒气", heroIcon("rage"), storyIcon("rage"), storyIcon("rage", 4)],
    ["进展", storyIcon("progress"), storyIcon("progress", 4), { path: mapIcon("progress"), tone: "dark" }],
    ["灾祸", storyIcon("doom"), storyIcon("doom", 4), { path: mapIcon("doom"), tone: "dark" }],
    ["阿尔戈号命运", recordIcon("argo-fate"), storyIcon("argo-fate"), storyIcon("argo-fate", 4)],
    ["船员", recordIcon("crew"), storyIcon("crew"), storyIcon("crew", 4)],
    ["船体", recordIcon("hull"), storyIcon("hull"), storyIcon("hull", 4)],
    ["装备", storyIcon("gear"), storyIcon("gear", 4)],
    ["仇敌", { path: "../map/tokens/adversary.png", tone: "dark" }],
    ["宿敌", { path: "../map/tokens/adversary.png", tone: "dark" }],
    ["AT", storyIcon("at-field"), storyIcon("at", 4)],
    ["AT 指示物", storyIcon("at-field"), storyIcon("at", 4)],
    ["移动力", { path: movementIcon, tone: "light" }],
    ["移动行动", { path: movementIcon, tone: "dark" }],
    ["攻击透支指示物", { path: storyIcon("c2-combat-action", 2), tone: "dark" }],
    ["移动透支指示物", { path: movementIcon, tone: "dark" }],
    ["精度指示物", storyIcon("precision", 1)],
    ["命中指示物", storyIcon("c2-to-hit", 2)],
    [priorityTokenLabel, ...priorityTarget],
    ["+" + priorityLabel, ...priorityTarget],
    ["太阳环", { path: "ps/other/3b6e9d20/4f1c6b75.bin", crop: [2131, 8138, 2656, 8513], keepColor: true }],
    ["强度", storyIcon("power"), storyIcon("power", 4)],
    ["迈达斯指示物", { path: "ps/MIDASCORE/MIDASCORE_AI_III_004.jpg", crop: [3360, 8457, 3813, 8781] }],
    ["+智慧", heroSkill("wisdom")],
    ["+勇气", heroSkill("courage")],
    ["+意志", heroSkill("will")],
    ["+蛮力", heroSkill("fury")],
    ["+狡黠", heroSkill("cunning")],
    ["+耐力", heroSkill("endurance")],
  ].map(([label, ...sources], index) => [label, {
    sources, token: String.fromCharCode(0xe000 + index),
    companion: label === priorityTokenLabel ? label : label.startsWith("+") ? label.slice(1) : "",
    color: label === "+" + priorityLabel || label === priorityTokenLabel ? priorityInk : null,
  }]));
  const gearToken = iconSources.get("装备").token;
  const iconTag = /\[([^\[\]\n]+)\]/g;
  const iconCharacter = /([\ue000-\uf8ff])/;
  const inlineIcons = new Map();
  let loading;
  let source = null;
  let sourcePatches = null;
  let localizedSource = null;
  let localizedLanguage;
  let patches = null;
  let paintedSource = null;
  let preferChinese = readPreference();
  const paintedImages = new WeakMap();
  const cardCache = new Map();
  const paintQueue = [];
  let paintFrame = null;
  let scanFrame = null;

  function readPreference() {
    try {
      return window.localStorage?.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  }

  function writePreference(value) {
    try {
      window.localStorage?.setItem(storageKey, value ? "1" : "0");
    } catch {
      // 隐私模式/配额满时只在本次会话里记住。
    }
  }

  function loadCards() {
    loading ??= fetch(new URL("card-translations.json?v=80", base)).then(response => {
      if (!response.ok) throw new Error("Card translations unavailable");
      return response.json();
    }).catch(() => {
      loading = null;
      return null;
    });
    return loading;
  }

  function prepareInlineIcons(cardPatches) {
    if (typeof Image !== "function") return null;
    const pending = new Set();
    const panel = cardPatches[0]?.printPanel;
    const artwork = panel && window.AibpLevelPanels?.prepare(panel);
    if (artwork) pending.add(artwork);
    for (const { text, icons = [] } of cardPatches) {
      const labels = Array.from(text.matchAll(iconTag), match => match[1]);
      labels.push(...icons.map(icon => typeof icon === "string" ? icon : icon?.label));
      for (const label of labels) {
        const definition = iconSources.get(label);
        if (!definition || definition.ready) continue;
        definition.loading ??= loadInlineIcon(definition).then(() => { definition.ready = true; });
        pending.add(definition.loading);
      }
    }
    return pending.size ? Promise.all(pending) : null;
  }

  async function loadInlineIcon({ sources, token, companion, color }) {
    for (const source of sources) {
      const icon = await readInlineIcon(typeof source === "string" ? { path: source } : source);
      if (!icon) continue;
      inlineIcons.set(token, { ...icon, companion, color });
      return;
    }
  }

  async function readInlineIcon({ path, tone, crop, keepColor }) {
    try {
      const image = new Image();
      let url = new URL(path, base).href;
      if (sealedImage.test(path) && window.HeliosAssets) {
        await window.HeliosAssets.ready({ common: { icon: path } });
        url = window.HeliosAssets.resolve(path);
      }
      image.src = url;
      await image.decode();
      const dimensions = { width: image.naturalWidth, height: image.naturalHeight };
      const box = crop ? pixelRect(crop, dimensions) : { left: 0, top: 0, right: dimensions.width, bottom: dimensions.height };
      const sourceWidth = box.right - box.left;
      const sourceHeight = box.bottom - box.top;
      const mask = document.createElement("canvas");
      const scale = 128 / Math.max(sourceWidth, sourceHeight);
      const width = mask.width = Math.max(1, Math.round(sourceWidth * scale));
      const height = mask.height = Math.max(1, Math.round(sourceHeight * scale));
      const context = mask.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, box.left, box.top, sourceWidth, sourceHeight, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      const icon = trimIconMask(context, pixels, (data, offset) => {
        // Some assets encode both filled regions. Select the ink or the cutout as needed.
        const toneAlpha = tone ? (tone === "dark" ? 255 - data[offset] : data[offset]) / 255 : 1;
        // An original card crop includes pale paper, so retain only the darker ink.
        const cropAlpha = crop ? Math.max(0, Math.min(1, (190 - data[offset + 1]) / 105)) : 1;
        return data[offset + 3] * toneAlpha * cropAlpha;
      });
      return icon && { ...icon, keepColor };
    } catch {
      // Missing or unreadable asset packs still show the Chinese label.
    }
  }

  function trimIconMask(context, pixels, opacity) {
    const { width, height, data } = pixels;
    let left = width, top = height, right = 0, bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 4;
        data[offset + 3] = opacity(data, offset, x, y);
        if (data[offset + 3] < 24) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    }
    if (right <= left || bottom <= top) return null;
    context.putImageData(pixels, 0, 0);
    return { mask: context.canvas, left, top, width: right - left, height: bottom - top, inks: new Map() };
  }

  function cardText(text, withIcons = false) {
    let rendered = text.replace(iconTag, (tag, label) => {
      const definition = iconSources.get(label);
      if (!definition) return tag;
      const { token, companion } = definition;
      const word = companion || label;
      if (!withIcons) return word;
      if (inlineIcons.has(token)) return token;
      if (label === priorityTokenLabel) return redPriorityTokenText;
      return definition.color ? redPriorityText : word;
    });
    if (withIcons) {
      for (const [token, phrase] of inlineBold) rendered = rendered.replaceAll(phrase, token);
    }
    return rendered;
  }

  function translationKey(cardImage) {
    if (!cardImage.getAttribute("src")) return null;
    const url = new URL(cardImage.src);
    if (url.protocol === "blob:") return url.href;
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
    const path = url.pathname.slice(base.pathname.length).replace(/\.preview\.jpg$/i, "");
    return translatedBoss.test(path) || fanPanelBack.test(path) || sealedImage.test(path) ? path : null;
  }

  function currentSource() {
    return overlay?.classList.contains("show") ? translationKey(image) : null;
  }

  function patchesFor(cards, key) {
    if (!key.startsWith("blob:")) return cards[key];
    const original = Object.keys(cards).find(path =>
      sealedImage.test(path) && window.HeliosAssets?.resolve(path) === key);
    return cards[original];
  }

  // fanOnly marks the source scan's typography, not a separate display switch.
  function fanOnly(cardPatches) {
    return cardPatches?.[0]?.fanOnly === true;
  }

  function fanTextChanged(patch) {
    return Boolean(patch?.fanOnly && patch.sourceText && patch.sourceText !== patch.text);
  }

  function shouldPaint(cardPatches) {
    return Boolean(cardPatches?.length && preferChinese);
  }

  function localizeBossNames(cardPatches, language) {
    const translate = window.ATO_THEATRE_TERMS?.bossNameTranslator?.(language);
    if (language !== "official" || !translate || !cardPatches) return cardPatches;
    return cardPatches.map(patch => {
      if (!patch.text) return patch;
      const text = translate(patch.text);
      return text === patch.text ? patch : { ...patch, text };
    });
  }

  function translationLanguage() {
    const language = window.ATO_LANGUAGE?.get() || document.documentElement?.dataset?.atoLanguage;
    return language || "fan";
  }

  function pixelRect(box, { width, height }) {
    // Positions are stored in ten-thousandths of the card width and height.
    const [x0, y0, x1, y1] = box;
    return {
      left: Math.round(x0 * width / 10000), top: Math.round(y0 * height / 10000),
      right: Math.round(x1 * width / 10000), bottom: Math.round(y1 * height / 10000)
    };
  }

  function paperSamples(original, row, left, right) {
    const colors = [];
    for (let x = left; x < right; x++) colors.push(original.data[(row * original.width + x) * 4]);
    return colors;
  }

  function paperTone(original, rect) {
    const { left, top, right, bottom } = rect;
    const pixels = [...paperSamples(original, Math.max(0, top - 4), left, right),
      ...paperSamples(original, Math.min(original.height - 1, bottom + 3), left, right)];
    pixels.sort((a, b) => a - b);
    return pixels[Math.floor(pixels.length / 2)];
  }

  function bannerRow(original, rect, y, tone) {
    let accent = 0, contrast = 0, samples = 0;
    for (let x = rect.left; x < rect.right; x += 3) {
      const i = (y * original.width + x) * 4;
      const r = original.data[i], g = original.data[i + 1], b = original.data[i + 2];
      const gold = r >= 125 && r <= 225 && r - g >= 9 && g - b >= 25;
      const blue = r >= 78 && r <= 177 && g - r >= 11 && b - g >= 4;
      const red = r >= 125 && r - g >= 38 && r - b >= 33;
      if (gold || blue || red) accent++;
      if (tone >= 155 ? r < 105 && g < 105 : tone <= 105 && r > 171 && g > 165) contrast++;
      samples++;
    }
    return accent / samples >= .39 || contrast / samples >= .82;
  }

  function ribbonColor(r, g, b) {
    if (r >= 125 && r <= 222 && r - g >= 9 && g - b >= 25) return "gold";
    if (r >= 65 && r <= 177 && g - r >= 11 && b - g >= 4) return "blue";
    return null;
  }

  function ribbonSurface(original, { left, top, right, bottom }) {
    const { width, data } = original;
    const margin = Math.max(8, Math.round(width * .025));
    const scanLeft = Math.max(0, left - margin);
    const scanRight = Math.min(width, right + margin);
    const rows = [];
    for (let y = top; y < bottom; y++) {
      const colors = { gold: [], blue: [] };
      for (let x = scanLeft; x < scanRight; x++) {
        const offset = (y * width + x) * 4;
        const color = ribbonColor(data[offset], data[offset + 1], data[offset + 2]);
        if (color) colors[color].push(x);
      }
      rows.push(colors);
    }
    // A genuine ribbon fills most of the erase box, even with lettering in it.
    // Evaluate its rows individually so the paper just above and below survives.
    const minimumInkFree = Math.max(7, (scanRight - scanLeft) * .34);
    const strongRows = color => rows.flatMap((row, index) => row[color].length >= minimumInkFree ? [index] : []);
    const gold = strongRows("gold"), blue = strongRows("blue");
    const color = gold.length >= blue.length ? "gold" : "blue";
    const strong = color === "gold" ? gold : blue;
    if (strong.length < Math.max(4, rows.length * .55)) return null;
    const bands = [];
    const gap = Math.max(3, Math.round(original.height * .007));
    for (const index of strong) {
      if (!bands.length || index - bands.at(-1).at(-1) > gap) bands.push([]);
      bands.at(-1).push(index);
    }
    const band = bands.reduce((largest, range) => range.length > largest.length ? range : largest, []);
    if (band.length < Math.max(4, rows.length * .5)) return null;
    return { color, band, rows: rows.map(row => row[color]) };
  }

  function coverRibbonInk(context, original, { left, top, right, bottom }, surface) {
    const width = right - left;
    const height = bottom - top;
    const strip = context.createImageData(width, height);
    const { data } = original;
    const { color, rows, band } = surface;
    const channel = color === "gold" ? 2 : 0;
    const stride = original.width * 4;
    const radius = Math.max(2, Math.round(original.height * .003));
    const sample = (x, index) => data[(top + index) * stride + x * 4 + channel];
    // A shared paper tone keeps rows crossed by white letter strokes from
    // producing alternating pale and dark replacement bands.
    const tones = band.flatMap(index => rows[index].map(x => sample(x, index))).sort((a, b) => a - b);
    const tone = tones[Math.floor(tones.length * .30)];
    const donorRows = rows.map((pixels, index) => pixels.filter(x => Math.abs(sample(x, index) - tone) <= 11));
    // A lighter printed border may have the same hue as the ribbon but has
    // too little of its fill color to be part of the text surface.
    const fillRows = band.filter(index => donorRows[index].length >= Math.max(3, width * .14));
    const support = fillRows.length ? fillRows : band;
    const start = support[0], end = support.at(-1);
    for (let y = top; y < bottom; y++) {
      const row = y * stride;
      const index = y - top;
      const target = (y - top) * width * 4;
      strip.data.set(data.subarray(row + left * 4, row + right * 4), target);
      if (index < start || index > end) continue;
      const bound = support.reduce((best, candidate) => Math.abs(index - best) <= Math.abs(index - candidate) ? best : candidate);
      const paper = rows[bound];
      const nearby = [];
      for (let r = Math.max(start, index - radius); r <= Math.min(end, index + radius); r++) {
        if (donorRows[r].length) nearby.push({ r, xs: donorRows[r], cursor: 0 });
      }
      if (!nearby.length) continue;
      for (let x = Math.max(left, paper[0]); x < Math.min(right, paper.at(-1) + 1); x++) {
        const source = row + x * 4;
        const contrast = data[source + channel] - tone;
        if (contrast <= 14) continue;
        const seed = (Math.imul(x, 107) ^ Math.imul(y, 131)) >>> 0;
        const donorRow = nearby[seed % nearby.length];
        const { r, xs } = donorRow;
        while (donorRow.cursor + 1 < xs.length && xs[donorRow.cursor + 1] <= x) donorRow.cursor++;
        const previous = xs[donorRow.cursor], next = xs[donorRow.cursor + 1] ?? previous;
        const gap = next - previous;
        const donor = (top + r) * stride + (gap && (seed >>> 4) % gap < x - previous ? next : previous) * 4;
        const blend = Math.min(1, (contrast - 14) / 16);
        const offset = target + (x - left) * 4;
        for (let c = 0; c < 3; c++) strip.data[offset + c] = data[source + c] * (1 - blend) + data[donor + c] * blend;
      }
    }
    context.putImageData(strip, left, top);
  }

  // OCR sometimes gives a printed ribbon and the rule below it a single box.
  // Keep the unprinted portion of that box for both erasing and typesetting.
  function clearOfBanners(original, rect) {
    const tone = paperTone(original, rect);
    const minimumBand = Math.max(3, Math.round(original.height * .004));
    const searchTop = Math.max(0, rect.top - minimumBand);
    const searchBottom = Math.min(original.height, rect.bottom + minimumBand);
    const clean = [];
    let start = searchTop;
    for (let y = searchTop; y < searchBottom;) {
      if (!bannerRow(original, rect, y, tone)) { y++; continue; }
      const bandStart = y;
      while (y < searchBottom && bannerRow(original, rect, y, tone)) y++;
      if (y - bandStart < minimumBand) continue;
      clean.push([start, bandStart - 1]);
      start = y + 1;
    }
    clean.push([start, searchBottom]);
    const available = clean.map(([top, bottom]) => ({ ...rect, top: Math.max(top, rect.top), bottom: Math.min(bottom, rect.bottom) }));
    available.sort((a, b) => (b.bottom - b.top) - (a.bottom - a.top));
    return available[0];
  }

  function area(rect) {
    return Math.max(0, rect.right - rect.left) * Math.max(0, rect.bottom - rect.top);
  }

  function clearOfGuards(rect, guards) {
    let slot = rect;
    for (const guard of guards) {
      const left = Math.max(slot.left, guard.left);
      const right = Math.min(slot.right, guard.right);
      const top = Math.max(slot.top, guard.top);
      const bottom = Math.min(slot.bottom, guard.bottom);
      if (right <= left || bottom <= top) continue;
      const regions = [{ ...slot, top: bottom }, { ...slot, bottom: top }];
      if (bottom - top > (slot.bottom - slot.top) * .55) {
        regions.push({ ...slot, left: right }, { ...slot, right: left });
      }
      slot = regions.reduce((best, region) => area(region) > area(best) ? region : best);
    }
    return slot;
  }

  function separateRows(rows) {
    // OCR boxes often meet at descenders. Reserve a separate baseline and a
    // small gap for each row even when their cleanup masks touch.
    rows.sort((a, b) => a.top + a.bottom - b.top - b.bottom);
    rows.forEach((row, index) => {
      for (const below of rows.slice(index + 1)) {
        if (below.top >= row.bottom) continue;
        if (below.left >= row.right || below.right <= row.left) continue;
        if (row.exact !== below.exact) {
          if (row.exact) below.top = row.bottom + 1;
          else row.bottom = below.top - 1;
          continue;
        }
        const middle = Math.round((row.top + row.bottom + below.top + below.bottom) / 4);
        row.bottom = Math.min(row.bottom, middle);
        below.top = Math.max(below.top, middle + 1);
      }
    });
  }

  function extendIntoBlankPaper(original, rect, rows) {
    const xLimit = rows.reduce((limit, other) => {
      const alongside = rect.top < other.bottom && other.top < rect.bottom;
      return alongside && other.left >= rect.right ? Math.min(limit, other.left - 2) : limit;
    }, Math.floor(original.width * .935));
    const tone = paperTone(original, rect);
    const step = Math.max(3, Math.round(original.width * .007));
    let right = rect.right;
    while (right + step <= xLimit) {
      let sameTone = 0, total = 0;
      for (let y = rect.top; y < rect.bottom; y += 2) {
        for (let x = right; x < right + step; x += 2) {
          const i = (y * original.width + x) * 4;
          if (Math.abs(original.data[i] - tone) < 27) sameTone++;
          total++;
        }
      }
      if (sameTone < total * .93) break;
      right += step;
    }
    return right;
  }

  // Preserve the existing texture. Replace the ink inside each calibrated
  // text strip using nearby pixels with the same paper tone.
  function coverText(context, original, rect, ink, calibrated = false, scanned = false) {
    const { left, top, right, bottom } = rect;
    const width = right - left;
    const height = bottom - top;
    if (width < 1 || height < 1) return false;
    const surface = calibrated && ink === "light" && ribbonSurface(original, rect);
    if (surface) {
      coverRibbonInk(context, original, rect, surface);
      return true;
    }
    const strip = context.createImageData(width, height);
    const { data } = strip;
    const pixels = original.data;
    const red = ink === "red";
    const paperOnly = ink === "paper";
    const dark = ink === "light" || (ink !== "dark" && !red && paperTone(original, rect) < 119);
    // The original red lettering blends into cream in the red channel.
    // On gold, the blue channel distinguishes pale text from the ribbon.
    const gold = calibrated && ink === "light";
    const channel = gold ? 2 : red ? 1 : 0;
    const tolerance = gold ? 8 : 15;
    const samples = [];
    for (let y = top; y < bottom; y += 2) {
      for (let x = left; x < right; x += 2) {
        samples.push((y * original.width + x) * 4);
      }
    }
    samples.sort((a, b) => pixels[a + channel] - pixels[b + channel]);
    const neutralSamples = red ? samples.filter(point => pixels[point] - pixels[point + 1] <= 13) : [];
    const referencePool = neutralSamples.length ? neutralSamples : samples;
    // Use a less extreme paper sample on the halftone scans, where the
    // background itself spans a wider range of shades than a flat print.
    const shadowQuantile = scanned ? .38 : .24;
    const highlightQuantile = scanned ? .62 : .80;
    const paperQuantile = red ? .50 : dark ? shadowQuantile : highlightQuantile;
    const reference = referencePool[Math.floor((referencePool.length - 1) * paperQuantile)];
    const tone = pixels[reference + channel];
    const warmth = pixels[reference] - pixels[reference + 1];
    for (let x = 0; x < width; x++) {
      const donors = [];
      for (const dy of [-4, -2, 1, 3]) {
        const row = Math.min(original.height - 1, Math.max(0, dy < 0 ? top + dy : bottom + dy));
        for (const dx of [-5, 0, 5]) {
          const column = Math.min(original.width - 1, Math.max(0, left + x + dx));
          const donor = (row * original.width + column) * 4;
          if (Math.abs(pixels[donor + channel] - tone) <= tolerance
            && Math.abs(pixels[donor] - pixels[reference]) <= 15
            && Math.abs(pixels[donor + 1] - pixels[reference + 1]) <= 16
            && Math.abs(pixels[donor + 2] - pixels[reference + 2]) <= 19
            && (!paperOnly || Math.abs(pixels[donor] - pixels[donor + 1] - warmth) <= 9)
            && (!red || pixels[donor] - pixels[donor + 1] <= 13)) donors.push(donor);
        }
      }
      donors.sort((a, b) => pixels[a + channel] - pixels[b + channel]);
      const paper = donors[Math.floor(donors.length / 2)] ?? reference;
      for (let y = 0; y < height; y++) {
        const point = (y * width + x) * 4;
        const source = ((top + y) * original.width + left + x) * 4;
        let contrast = (pixels[source + channel] - pixels[paper + channel]) * (dark ? 1 : -1);
        if (red) contrast = Math.max(contrast, pixels[source] - pixels[source + 1] - 8);
        const seed = (x * 451 ^ y * 733) >>> 0;
        // Replace the whole mask where the scan has a light halo around the ink.
        const texture = paperOnly && donors.length ? donors[seed % donors.length] : paper;
        const blend = paperOnly ? 1
          : Math.min(1, Math.max(0, gold ? (contrast - 4) / 12 : (contrast - 5) / 17));
        const grain = (seed & 7) - 3;
        for (let channel = 0; channel < 3; channel++) {
          data[point + channel] = pixels[source + channel] * (1 - blend)
            + (pixels[texture + channel] + grain) * blend;
        }
        data[point + 3] = 255;
      }
    }
    context.putImageData(strip, left, top);
    return dark;
  }

  // White and red type share a dark halftone background on the combo track.
  // Copy only ink and its antialiasing fringe from a nearby clear paper sample.
  function coverPanelInk(context, original, rect, sample) {
    const { left, top, right, bottom } = rect;
    const width = right - left, height = bottom - top;
    const sw = sample.right - sample.left, sh = sample.bottom - sample.top;
    if (sw < 1 || sh < 1) return;
    const { data, width: stride } = original;
    const out = context.createImageData(width, height);
    const radius = Math.max(1, Math.round(stride / 1100));
    const mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = ((top + y) * stride + left + x) * 4;
        if (data[i] <= 79 && data[i + 1] <= 87 && data[i] - data[i + 1] <= 10) continue;
        for (let row = Math.max(0, y - radius); row <= Math.min(height - 1, y + radius); row++) {
          mask.fill(1, row * width + Math.max(0, x - radius), row * width + Math.min(width, x + radius + 1));
        }
      }
    }
    for (let y = 0; y < height; y++) {
      const sy = sample.top + (top + y) % sh;
      for (let x = 0; x < width; x++) {
        let source = ((top + y) * stride + left + x) * 4;
        if (mask[y * width + x]) {
          source = (sy * stride + sample.left + (left + x) % sw) * 4;
        }
        const dst = (y * width + x) * 4;
        for (let c = 0; c < 4; c++) out.data[dst + c] = data[source + c];
      }
    }
    context.putImageData(out, left, top);
  }

  // Measure paper through the scan's halftone screen. Picking the lightest
  // individual dots instead would leave a pale rectangle behind every line
  // (or a dark one under reversed type). Sample whole tiles, not single dots.
  function coverPanelLine(context, original, rect, ink) {
    const { left, top, right, bottom } = rect;
    const width = right - left, height = bottom - top;
    const step = 6;
    if (width < step * 2 || height < step * 2) {
      return coverTexturedLine(context, original, rect, ink);
    }
    const { data, width: stride } = original;
    const tiles = [];
    for (let y = top; y <= bottom - step; y += 3) {
      for (let x = left; x <= right - step; x += 3) {
        let sum = 0;
        for (let j = 0; j < step; j++) {
          let pixel = ((y + j) * stride + x) * 4 + 1;
          for (let i = 0; i < step; i++, pixel += 4) sum += data[pixel];
        }
        tiles.push({ x, y, tone: sum / (step * step) });
      }
    }
    tiles.sort((a, b) => a.tone - b.tone);
    const darkPaper = ink === "light";
    const tone = tiles[Math.floor(tiles.length * (darkPaper ? .09 : .91))].tone;
    const donors = tiles.filter(tile => Math.abs(tile.tone - tone) < 4);
    const mask = context.createImageData(width, height);
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const seed = (Math.imul(left + x, 73856093) ^ Math.imul(top + y, 19349663)) >>> 0;
        const tile = donors[seed % donors.length];
        for (let j = 0; j < step && y + j < height; j++) {
          const source = ((tile.y + j) * stride + tile.x) * 4;
          mask.data.set(data.subarray(source, source + Math.min(step, width - x) * 4),
            ((y + j) * width + x) * 4);
        }
      }
    }
    context.putImageData(mask, left, top);
  }

  function coverTexturedLine(context, original, { left, top, right, bottom }, ink) {
    const width = right - left;
    const height = bottom - top;
    if (width < 1 || height < 1) return;
    const strip = context.createImageData(width, height);
    const pixels = original.data;
    const light = ink === "light";
    const step = 12;
    const backgrounds = [];
    for (let x = left; x < right + step; x += step) {
      const samples = [];
      // Sample the paper inside the row. Its color can differ from the bands
      // immediately above and below, particularly on the scanned panels.
      const center = Math.min(x, right - 1);
      for (let sx = Math.max(left, center - step); sx < Math.min(right, center + step + 1); sx += 2) {
        for (let sy = Math.max(0, top - 2); sy < Math.min(original.height, bottom + 2); sy++) {
          samples.push((sy * original.width + sx) * 4);
        }
      }
      samples.sort((a, b) => pixels[a + 1] - pixels[b + 1]);
      const reference = samples[Math.floor((samples.length - 1) * (light ? .30 : .70))];
      const tone = pixels[reference + 1];
      const warmth = pixels[reference] - tone;
      const nearby = samples.filter(point => {
        const row = Math.floor(point / 4 / original.width);
        return (row < top || row >= bottom) && Math.abs(pixels[point + 1] - tone) <= 28
          && Math.abs(pixels[point] - pixels[point + 1] - warmth) <= 14;
      });
      const paper = nearby.length >= 8 ? nearby : samples.filter(point =>
        Math.abs(pixels[point + 1] - tone) <= 14
        && Math.abs(pixels[point] - pixels[reference]) <= 18
        && Math.abs(pixels[point + 2] - pixels[reference + 2]) <= 18);
      const low = pixels[paper[Math.floor((paper.length - 1) * .12)] + 1];
      const high = pixels[paper[Math.floor((paper.length - 1) * .88)] + 1];
      backgrounds.push({ paper, threshold: light ? high : low, textured: high - low >= 12 });
    }
    for (let x = left; x < right; x++) {
      const column = x - left;
      const sample = Math.floor(column / step);
      for (let y = top; y < bottom; y++) {
        const source = (y * original.width + x) * 4;
        const target = ((y - top) * width + x - left) * 4;
        const seed = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
        const { paper, threshold, textured } = backgrounds[sample + Number((seed >>> 16) % step < column % step)];
        const donor = paper[seed % paper.length];
        // The scan's halftone belongs to the paper. Keep most of its low
        // contrast detail while replacing the stronger strokes in this row.
        const contrast = (pixels[source + 1] - threshold) * (light ? 1 : -1);
        const minimum = textured ? 0 : .5;
        const blend = minimum + (1 - minimum) * Math.min(1, Math.max(0, contrast / 13));
        for (let channel = 0; channel < 3; channel++) {
          strip.data[target + channel] = pixels[source + channel] * (1 - blend) + pixels[donor + channel] * blend;
        }
        strip.data[target + 3] = pixels[source + 3];
      }
    }
    context.putImageData(strip, left, top);
  }

  function lineTokens(input, boundaries) {
    const tokens = [];
    const parts = input.matchAll(/(?:（秘密卡组[^）]+）(?:[\ue000-\uf8ff]|仇敌|宿敌)?|「[^」]+」（[A-Za-z][A-Za-z -]*）|禁用「[^」]+」(?:特质|关键词)|你被贯穿|状态卡|特质|[+−-]\d+(?:\.\d+)?\+?|[A-Za-z0-9]+(?:[.+/-][A-Za-z0-9]+)*\+?|[^\s])(?:[，。！？、；：）」』】％]+)?|\s+/gu);
    for (const part of parts) {
      const text = part[0];
      const previous = tokens.at(-1);
      const followsOpening = /[（「『【《〈]$/.test(previous || "");
      const followsAmount = /\d\s*$/.test(previous || "") && /^(?:\s|[个枚张次格点名]|危|伤)/.test(text);
      const followsGearIcon = previous?.endsWith(gearToken) && text.startsWith("卡");
      const sticksToIcon = (inlineIcons.has(text[0]) && /[0-9XYZ+−-]\s*$/.test(previous || ""))
        || (inlineIcons.has(previous?.trimEnd().at(-1)) && /^(?:\s|[+−-]?\d)/.test(text));
      if (previous && (followsOpening || followsAmount || followsGearIcon || sticksToIcon || (boundaries && !boundaries.has(part.index)))) {
        tokens[tokens.length - 1] += text;
      } else {
        tokens.push(text);
      }
    }
    return tokens;
  }

  function wrapTokens(context, words, strips, fitInk) {
    let index = 0;
    const result = [];
    for (const strip of strips) {
      let line = "";
      while (index < words.length) {
        const next = line + words[index];
        const metrics = measureLine(context, next.trim());
        const inkWidth = textInkWidth(context, metrics);
        const width = fitInk ? inkWidth : Math.max(metrics.width, inkWidth);
        if (width > strip.right - strip.left - 2
          || inkHeight(metrics) > strip.bottom - strip.top) break;
        line = next;
        index++;
      }
      result.push(line.trim());
      if (index === words.length) return result;
    }
    return null;
  }

  function wrapInStrips(context, input, strips, fitInk = false) {
    if (wordSegmenter && strips.length > 1) {
      const boundaries = new Set(Array.from(wordSegmenter.segment(input), word => word.index));
      const wrapped = wrapTokens(context, lineTokens(input, boundaries), strips, fitInk);
      if (wrapped) return wrapped;
    }
    // Retain the complete translation even in a narrow slot for a long term.
    return wrapTokens(context, lineTokens(input), strips, fitInk);
  }

  function setFont(context, patch, size) {
    const flavor = patch.kind === "flavor";
    if (patch.panelRole === "list") {
      context.font = `400 ${size}px KaiTi, STKaiti, "Kaiti SC", ${flavorFont}`;
      return;
    }
    const weight = patch.bold ? 700 : patch.kind === "heading" ? 600 : 400;
    const family = flavor || (patch.fanOnly && (weight === 400 || patch.kind === "heading")) ? flavorFont : fontFamily;
    context.font = `${flavor ? "italic " : ""}${weight} ${size}px ${family}`;
  }

  function inkHeight(metrics) {
    return metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
  }

  function textInkWidth(context, metrics) {
    const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right } = metrics;
    if (!Number.isFinite(left) || !Number.isFinite(right)) return metrics.width;
    return context.textAlign === "center" ? 2 * Math.max(left, right) : Math.max(0, left) + right;
  }

  function measureLine(context, line) {
    if (!iconCharacter.test(line)) return context.measureText(line);
    const { textAlign, font } = context;
    const reference = context.measureText("国");
    const letterHeight = inkHeight(reference);
    const iconHeight = letterHeight * 1.12;
    const iconTop = -reference.actualBoundingBoxAscent - (iconHeight - letterHeight) / 2;
    const padding = letterHeight * .05;
    const runs = [];
    let width = 0, left = 0, right = 0, ascent = 0, descent = 0;
    function appendText(text, color) {
      const metrics = context.measureText(text);
      runs.push({ text, x: width, color, font: context.font === font ? null : context.font });
      left = Math.min(left, width - (metrics.actualBoundingBoxLeft || 0));
      right = Math.max(right, width + (metrics.actualBoundingBoxRight ?? metrics.width));
      ascent = Math.max(ascent, metrics.actualBoundingBoxAscent);
      descent = Math.max(descent, metrics.actualBoundingBoxDescent);
      width += metrics.width;
    }
    context.textAlign = "left";
    for (let part of line.split(iconCharacter).filter(Boolean)) {
      const colored = part === redPriorityText;
      const boldPhrase = inlineBold.get(part) || panelBold.get(part);
      const icon = inlineIcons.get(part);
      if (icon) {
        const iconWidth = iconHeight * icon.width / icon.height;
        runs.push({ icon, x: width + padding, y: iconTop, width: iconWidth, height: iconHeight });
        width += iconWidth + 2 * padding;
        right = Math.max(right, width - padding);
        ascent = Math.max(ascent, -iconTop);
        descent = Math.max(descent, iconTop + iconHeight);
        part = icon.companion;
      } else if (colored) {
        part = priorityLabel;
      } else if (part === redPriorityTokenText) {
        part = priorityTokenLabel;
      } else if (boldPhrase) {
        part = boldPhrase;
      }
      if (!part) continue;
      if (boldPhrase) {
        context.font = font.replace(/^(italic )?(?:(?:[1-9]00|normal|bold) )?/, (_, italic = "") => italic + "700 ");
      }
      if (part === priorityTokenLabel) {
        appendText(priorityLabel, priorityInk);
        appendText(prioritySuffix);
      } else {
        appendText(part, colored ? priorityInk : icon?.color);
      }
      if (boldPhrase) context.font = font;
    }
    context.textAlign = textAlign;
    const offset = textAlign === "center" ? width / 2 : 0;
    return { width, runs, offset, actualBoundingBoxLeft: offset - left, actualBoundingBoxRight: right - offset,
      actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent };
  }

  function bodySize(context, placements) {
    const body = placements.filter(({ patch }) => ["body", "flavor", "panel", "center"].includes(patch.kind));
    const panel = body.some(({ patch }) => patch.kind === "panel");
    const heights = body.flatMap(({ strips }) => strips.map(strip => strip.bottom - strip.top)).sort((a, b) => a - b);
    const width = context.canvas.width;
    const typical = heights[Math.floor(heights.length / 2)] || Math.round(width * .037);
    const preferred = Math.round(Math.min(width * .036, typical * .87));
    // A narrow badge or icon slot should only constrain its own text.
    const minimum = panel ? Math.min(preferred, Math.round(typical * .66)) : preferred - 2;
    for (let size = preferred; size > minimum; size--) {
      if (body.every(({ patch, strips }) => {
        setFont(context, patch, size);
        return wrapInStrips(context, cardText(patch.text, true), strips);
      })) return size;
    }
    return minimum;
  }

  function printedInkRows(original, { left, top, right, bottom }, ink) {
    const height = bottom - top;
    if (height < 7 || right <= left) return { top, bottom };
    const bins = new Uint32Array(256);
    const { width, data } = original;
    const light = ink === "light";
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) bins[data[(y * width + x) * 4 + 1]]++;
    }
    const quantile = proportion => {
      const rank = (right - left) * height * proportion;
      let count = 0;
      for (let tone = 0; tone < bins.length; tone++) {
        count += bins[tone];
        if (count >= rank) return tone;
      }
      return 255;
    };
    const paper = quantile(light ? .30 : .70);
    const stroke = quantile(light ? .94 : .06);
    const contrast = Math.abs(stroke - paper);
    if (contrast < 20) return { top, bottom };
    const threshold = Math.min(55, Math.max(14, contrast * .57));
    const rows = new Uint16Array(height);
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const tone = data[(y * width + x) * 4 + 1];
        if ((light ? tone - paper : paper - tone) > threshold) rows[y - top]++;
      }
    }
    // A screened background can contribute ink-like pixels in every row.
    const counts = Array.from(rows).sort((a, b) => a - b);
    const background = counts[Math.floor((height - 1) * .20)];
    const minimum = Math.max(2, Math.ceil(background + (counts.at(-1) - background) * .18));
    const first = rows.findIndex(count => count >= minimum);
    const last = rows.findLastIndex(count => count >= minimum);
    if (first < 0 || last - first + 1 < height * .55) return { top, bottom };
    return { top: top + first, bottom: top + last + 1 };
  }

  function fanTextSize(context, patch, strips, sourceRows) {
    const sourceHeights = (sourceRows?.map(({ top, bottom }) => bottom - top) ?? patch.lines.map(([, top, , bottom]) =>
      (bottom - top) * context.canvas.height / 10000)).sort((a, b) => a - b);
    const sourceHeight = sourceHeights[Math.floor(sourceHeights.length / 2)];
    const slotHeight = Math.min(...strips.map(strip => strip.bottom - strip.top));
    setFont(context, patch, 100);
    const glyphHeight = inkHeight(context.measureText(patch.text)) || 100;
    const target = Math.min(sourceHeight, slotHeight - 1);
    let size = Math.round(target * Math.min(2, 100 / glyphHeight));
    while (size > 7) {
      setFont(context, patch, size);
      if (inkHeight(context.measureText(patch.text)) <= target) return size;
      size--;
    }
    return 7;
  }

  function fanBodySize(context, placements) {
    const body = placements.filter(({ patch }) => patch.kind === "body");
    const rows = body.flatMap(({ sourceRows }) => sourceRows || []);
    const heights = rows.filter(row => row.right - row.left >= context.canvas.width * .12)
      .map(({ top, bottom }) => bottom - top).sort((a, b) => a - b);
    if (!heights.length) return null;
    setFont(context, { kind: "body", fanOnly: true }, 100);
    const glyphHeight = inkHeight(context.measureText("每次结算泰坦受到的损伤")) || 100;
    let size = Math.max(7, Math.round(heights[Math.floor(heights.length / 2)] * 100 / glyphHeight));
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    // Fit the available slots once for the card so every body row uses one size.
    for (const { patch, strips } of body) {
      const runs = patch.text.split("\n");
      if (runs.length > 1 && runs.length !== strips.length) continue;
      setFont(context, patch, size);
      while (size > 7 && !fanLines(context, runs, strips)) setFont(context, patch, --size);
    }
    return size;
  }

  function fanLines(context, runs, strips) {
    if (runs.length === 1 && strips.length > 1) return wrapInStrips(context, runs[0], strips, true);
    return runs.every((run, index) => {
      const strip = strips[index];
      const ink = context.measureText(run);
      return textInkWidth(context, ink) <= strip.right - strip.left - 2 && inkHeight(ink) <= strip.bottom - strip.top;
    }) ? runs : null;
  }

  // Rebreak the final pair of lines at a clause or word boundary. Never flow
  // through a calibrated break: the gap may contain a printed icon.
  function balancePanelLines(context, input, lines, strips) {
    const last = lines.length - 1;
    if (last < 1 || input.includes("\n") || !lines[last - 1] || !lines[last]) return;
    const a = strips[last - 1], b = strips[last];
    if (a.bottom > b.top) return;
    const tail = input.trimEnd().slice(0, -lines[last].length).trimEnd();
    if (!tail.endsWith(lines[last - 1])) return;
    const source = input.slice(tail.length - lines[last - 1].length);
    const boundaries = wordSegmenter && new Set(Array.from(wordSegmenter.segment(source), word => word.index));
    const tokens = lineTokens(source, boundaries);
    let best = Infinity, split = 0, index = 0;
    for (const token of tokens) {
      index += token.length;
      const first = source.slice(0, index).trim(), second = source.slice(index).trim();
      if (!first || !second || /[（「【]$|(?:AI|BP)$/.test(first) || /^[，。！？、；：）」】]/.test(second)) continue;
      if (/[「（][^」）]*$/.test(first) && /^[^「（]*[」）]/.test(second)) continue;
      const left = measureLine(context, first), right = measureLine(context, second);
      const x = textInkWidth(context, left) / (a.right - a.left - 2);
      const y = textInkWidth(context, right) / (b.right - b.left - 2);
      if (x > 1 || y > 1 || inkHeight(left) > a.bottom - a.top || inkHeight(right) > b.bottom - b.top) continue;
      const penalty = /[。！？，、；：]$/.test(first) || second.startsWith("（") ? 0 : .38;
      const score = Math.abs(x - y - .13) + penalty;
      if (score < best) {
        best = score;
        split = index;
      }
    }
    if (split) {
      lines[last - 1] = source.slice(0, split).trim();
      lines[last] = source.slice(split).trim();
    }
  }

  // Level panels have repeated fields. Fit a whole typographic level at once,
  // using the actual glyphs of the current platform rather than stretching text.
  function layoutPanel(context, placements) {
    const fan = placements[0]?.patch.fanOnly;
    const groups = new Map();
    for (const item of placements) {
      const key = item.patch.panelRole || item.patch.kind;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    // Fan scans share a printed height of about 1632 px, including half panels.
    const unit = context.canvas.height / 1632;
    const printed = { heading: 75, section: 38, side: 35, body: 30, traits: 27,
      list: 27, banner: 26, badge: 28, diagram: 26, marker: 27, track: 26 };
    for (const [role, group] of groups) {
      const heights = group.flatMap(({ strips }) => strips.map(s => s.bottom - s.top)).sort((a, b) => a - b);
      const typical = heights[Math.floor(heights.length / 2)];
      const preferred = fan && printed[role] ? unit * printed[role]
        : role === "section" ? unit * 39
        : groups.has("roster") && role !== "heading" ? typical * .8
        : role === "hit" || role === "marker" ? Math.min(typical * .9, unit * 31)
        : typical * .9;
      let size = Math.max(7, Math.round(preferred));
      for (; size >= 7; size--) {
        let fits = true;
        for (const item of group) {
          item.text = layoutText(context, item.patch, item.strips, size, item.sourceRows, true);
          if (!item.text) {
            fits = false;
            if (size > 7) break;
          }
        }
        if (fits) break;
      }
    }
  }

  function layoutText(context, patch, strips, bodyFontSize, sourceRows, fixed = false) {
    let input = cardText(patch.text, true);
    if (fixed && !patch.fanOnly) {
      for (const [token, phrase] of panelBold) input = input.replaceAll(phrase, token);
    }
    const title = patch.kind === "heading";
    const caption = patch.kind === "caption";
    const center = patch.kind === "center" || (title && (fixed || strips[0].left > context.canvas.width * .17))
      || ["banner", "badge", "marker", "section", "side", "diagram", "hit"].includes(patch.panelRole);
    const availableHeight = Math.max(...strips.map(strip => strip.bottom - strip.top));
    const preferred = patch.kind === "body" ? bodyFontSize : null;
    let size = fixed ? bodyFontSize : patch.fanOnly ? preferred ?? fanTextSize(context, patch, strips, sourceRows)
      : title || caption ? Math.round(availableHeight * .89) : bodyFontSize;
    context.textBaseline = "alphabetic";
    context.textAlign = center ? "center" : "left";
    setFont(context, patch, size);
    let lines = null;
    if (fixed && patch.panelRole === "roster") {
      const names = input.match(/[^、：]+[、：]?/g);
      lines = wrapTokens(context, names, strips, true);
    } else if (patch.fanOnly) {
      // Explicit breaks pair text runs with calibrated slots around printed icons.
      const runs = patch.text.split("\n");
      if (runs.length > 1 && runs.length !== strips.length) return null;
      if (fixed && patch.panelRole === "list" && runs.length === 1 && strips.length > 1 && patch.text.includes("、")) {
        // Keep trait names and their parenthesized references together.
        lines = wrapTokens(context, patch.text.match(/[^、]+、?/g), strips, true);
      } else {
        lines = fanLines(context, runs, strips);
      }
      while (!fixed && !lines && preferred == null && size > 7) {
        setFont(context, patch, --size);
        lines = fanLines(context, runs, strips);
      }
    } else {
      const minimum = caption ? Math.round(availableHeight * .55)
        : title ? Math.round(bodyFontSize * .72) : Math.max(7, Math.round(size * .65));
      lines = wrapInStrips(context, input, strips, fixed);
      while (!fixed && !lines && size > minimum) {
        setFont(context, patch, --size);
        lines = wrapInStrips(context, input, strips);
      }
    }
    if (!lines) return null;
    if (fixed && !["side", "list", "roster"].includes(patch.panelRole)) {
      balancePanelLines(context, patch.fanOnly ? patch.text : input, lines, strips);
    }
    context.textBaseline = "alphabetic";
    context.textAlign = center ? "center" : "left";
    return lines.map((line, index) => {
      if (!line) return;
      const strip = strips[index];
      const metrics = measureLine(context, line);
      const width = strip.right - strip.left;
      const height = strip.bottom - strip.top;
      const sourceRow = sourceRows?.[index];
      const ink = inkHeight(metrics);
      const centeredTop = (height - ink) / 2;
      const lineTop = sourceRow
        ? Math.max(0, Math.min(height - ink, (sourceRow.top + sourceRow.bottom - ink) / 2 - strip.top))
        : centeredTop;
      const y = lineTop + metrics.actualBoundingBoxAscent;
      const overhang = center ? 0 : Math.max(0, metrics.actualBoundingBoxLeft || 0);
      const x = center ? width / 2 : 1 + overhang;
      return { line, strip, x, y, font: context.font, center, runs: metrics.runs, offset: metrics.offset };
    }).filter(Boolean);
  }

  function layoutCardTitle(context, original, patch) {
    const shortSide = Math.min(original.width, original.height);
    const preferredSize = Math.round(shortSide * .041);
    let strip;
    if (patch.slots?.length) {
      strip = pixelRect(patch.slots[0], original);
    } else {
      const english = patch.lines.map(box => pixelRect(box, original));
      if (!english.length) return [];
      const left = Math.min(...english.map(rect => rect.left));
      const right = Math.max(...english.map(rect => rect.right));
      const center = (left + right) / 2;
      const halfWidth = Math.max((right - left) / 2, shortSide * .17);
      const margin = Math.max(2, Math.round(shortSide * .005));
      const bottom = Math.min(...english.map(rect => rect.top)) - margin;
      strip = {
        left: Math.max(margin, Math.round(center - halfWidth)),
        top: Math.max(margin, bottom - preferredSize - 4),
        right: Math.min(original.width - margin, Math.round(center + halfWidth)),
        bottom,
      };
    }
    const size = Math.min(preferredSize, strip.bottom - strip.top);
    if (size < 7 || strip.right - strip.left < 4) return [];
    strip.dark = patch.ink ? patch.ink === "light" : paperTone(original, strip) < 140;
    const style = { ...patch, kind: patch.role === "BP" ? "body" : "center", bold: true };
    const text = layoutText(context, style, [strip], size) ?? [];
    return text.map(line => ({ ...line, outline: Math.min(3, Math.max(1, size * .065)) }));
  }

  function inkedIcon(icon, color) {
    if (icon.keepColor) color = null;
    if (icon.inks.has(color)) return icon.inks.get(color);
    const canvas = document.createElement("canvas");
    canvas.width = icon.width;
    canvas.height = icon.height;
    const context = canvas.getContext("2d");
    context.drawImage(icon.mask, icon.left, icon.top, icon.width, icon.height, 0, 0, icon.width, icon.height);
    if (color) {
      context.globalCompositeOperation = "source-in";
      context.fillStyle = color;
      context.fillRect(0, 0, icon.width, icon.height);
    }
    icon.inks.set(color, canvas);
    return canvas;
  }

  function cardInk(dark) {
    return dark ? "#fff7e6" : "#242421";
  }

  function redrawRetainedIcon(context, original, { source, left, top, icon }) {
    const { label, ink, cleanMoved } = typeof icon === "string" ? { label: icon } : icon;
    const width = source.right - source.left;
    const height = source.bottom - source.top;
    if (width < 1 || height < 1) return;
    const multicolor = ink === "color";
    const light = coverText(context, original, source, multicolor ? "paper" : ink, true);
    const clean = context.getImageData(source.left, source.top, width, height);
    const paper = clean.data;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const maskContext = canvas.getContext("2d");
    const pixels = maskContext.createImageData(width, height);
    const printed = trimIconMask(maskContext, pixels, (data, offset, x, y) => {
      const point = ((source.top + y) * original.width + source.left + x) * 4;
      const red = original.data[point] - paper[offset];
      const green = original.data[point + 1] - paper[offset + 1];
      const blue = original.data[point + 2] - paper[offset + 2];
      if (multicolor) {
        data.set(original.data.subarray(point, point + 3), offset);
        return Math.max(0, Math.min(255, (Math.max(Math.abs(red), Math.abs(green), Math.abs(blue)) - 12) * 5));
      }
      const contrast = ink === "red" ? red - green : (light ? green : -green);
      const range = ink === "red" ? 100 : Math.max(64, light ? 248 - paper[offset + 1] : paper[offset + 1] - 36);
      return Math.max(0, Math.min(255, (contrast - 4) * 255 / (range - 4)));
    });
    if (!printed) {
      context.putImageData(original, left - source.left, top - source.top, source.left, source.top, width, height);
      return;
    }
    if (cleanMoved) context.putImageData(clean, left, top);
    const known = inlineIcons.get(iconSources.get(label)?.token);
    context.save();
    context.fillStyle = ink === "red" ? priorityInk : cardInk(light);
    if (multicolor) {
      context.drawImage(printed.mask, left, top, width, height);
    } else {
      const glyph = known ?? printed;
      const scale = Math.min(printed.width / glyph.width, printed.height / glyph.height);
      const glyphWidth = glyph.width * scale;
      const glyphHeight = glyph.height * scale;
      const x = left + printed.left + (printed.width - glyphWidth) / 2;
      const y = top + printed.top + (printed.height - glyphHeight) / 2;
      context.drawImage(inkedIcon(glyph, context.fillStyle), x, y, glyphWidth, glyphHeight);
    }
    context.restore();
  }

  function drawText(context, { line, strip, x, y, font, center, outline, runs, offset }) {
    context.save();
    context.beginPath();
    context.rect(strip.left, strip.top, strip.right - strip.left, strip.bottom - strip.top);
    context.clip();
    context.translate(strip.left + x, strip.top + y);
    context.font = font;
    context.textBaseline = "alphabetic";
    context.textAlign = center && !runs ? "center" : "left";
    const ink = cardInk(strip.dark);
    context.fillStyle = ink;
    if (outline) {
      context.lineJoin = "round";
      context.lineWidth = outline;
      context.strokeStyle = strip.dark ? "rgba(22, 22, 19, .8)" : "rgba(255, 248, 228, .8)";
    }
    if (runs) {
      for (const run of runs) {
        const runX = run.x - offset;
        if (run.icon) {
          context.drawImage(inkedIcon(run.icon, run.icon.color || ink), runX, run.y, run.width, run.height);
        } else {
          context.font = run.font || font;
          if (outline) context.strokeText(run.text, runX, 0);
          context.fillStyle = run.color || ink;
          context.fillText(run.text, runX, 0);
        }
      }
    } else {
      if (outline) context.strokeText(line, 0, 0);
      context.fillText(line, 0, 0);
    }
    context.restore();
  }

  function readyToPaint(image) {
    return image.complete && image.naturalWidth && (!image.currentSrc || image.currentSrc === image.src);
  }

  function paintTranslation(image, face, patches, rotated = false) {
    if (!readyToPaint(image)) return false;
    const artwork = patches[0]?.printPanel;
    if (artwork && window.AibpLevelPanels) {
      const painted = window.AibpLevelPanels.paint(artwork, image, face, fontFamily, translationLanguage());
      if (painted !== null) return painted;
    }
    // Fan-only backs are already printed in Chinese. Touch only the lines whose
    // terminology actually changes, and leave every unchanged line untouched.
    const visiblePatches = patches.filter(patch => patch.panelRole !== "marker" && patch.panelRole !== "section"
      && (!patch.fanOnly || fanTextChanged(patch)));
    if (!visiblePatches.length) return false;
    const width = rotated ? image.naturalHeight : image.naturalWidth;
    const height = rotated ? image.naturalWidth : image.naturalHeight;
    // Retain the fine print of the full-size scans, including their small
    // ribbon labels. Small cards keep the original rendering budget.
    const panel = visiblePatches.some(patch => patch.panelRole);
    const preview = /\.preview\.jpg(?:[?#]|$)/i.test(image.src || "");
    const panelScale = preview ? Math.max(1, Math.min(1.5, 1632 / height)) : 1;
    const scale = panel ? Math.min(panelScale, 2400 / Math.max(width, height)) : Math.min(1, 1600 / width, 1900 / height);
    face.width = Math.round(width * scale);
    face.height = Math.round(height * scale);
    const context = face.getContext("2d", { willReadFrequently: true });
    if (!context) return false;
    try {
      if (rotated) {
        context.translate(0, face.height);
        context.rotate(-Math.PI / 2);
        context.drawImage(image, 0, 0, face.height, face.width);
        context.resetTransform();
      } else {
        context.drawImage(image, 0, 0, face.width, face.height);
      }
      const original = context.getImageData(0, 0, face.width, face.height);
      const rectFor = box => pixelRect(box, original);
      const guards = visiblePatches.filter(patch => patch.kind === "card-title" || patch.kind === "guard")
        .flatMap(patch => patch.lines.map(rectFor));
      const retainedGraphics = visiblePatches.filter(patch => patch.kind === "guard" && (patch.preserve || patch.icons))
        .flatMap(patch => patch.lines.map((box, index) => {
          const icon = patch.icons?.[index];
          if (!patch.preserve && !icon) return null;
          const source = rectFor(box);
          const [x = box[0], y = box[1]] = patch.moveTo?.[index] ?? [];
          const { left, top } = rectFor([x, y, x, y]);
          return { left, top, right: left + source.right - source.left,
            bottom: top + source.bottom - source.top, source, icon };
        })).filter(Boolean);
      const placements = visiblePatches.filter(patch => patch.kind !== "card-title" && patch.kind !== "guard")
        .map(patch => ({ patch, strips: (patch.slots ?? patch.lines).map(box => {
          const rect = rectFor(box);
          if (patch.exact || patch.slots) return { ...clearOfGuards(rect, retainedGraphics), exact: true };
          const cleared = clearOfGuards(rect, guards);
          return area(cleared) && (patch.kind === "body" || patch.kind === "flavor")
            ? clearOfBanners(original, cleared) : cleared;
        }) }));
      separateRows(placements.flatMap(({ strips }) => strips));
      for (const placement of placements) {
        placement.strips = placement.strips.filter(strip => strip.bottom - strip.top >= 7 && strip.right - strip.left >= 4);
        // The erase boxes also record the original text baselines.
        if (placement.patch.fanOnly) {
          const { patch, strips } = placement;
          placement.sourceRows = patch.lines.map(box => {
            const rect = rectFor(box);
            return { ...rect, ...printedInkRows(original, rect, patch.ink) };
          });
          if (patch.kind !== "body" && patch.lines.length !== strips.length) placement.sourceRows = undefined;
        }
      }
      const active = placements.filter(({ strips }) => strips.length);
      const rows = active.flatMap(({ strips }) => strips).concat(guards);
      for (const { patch, strips } of active) {
        for (const strip of strips) {
          strip.eraseRight = strip.right;
          if (!strip.exact && (patch.kind === "body" || patch.kind === "flavor")) {
            strip.right = extendIntoBlankPaper(original, strip, rows);
          }
        }
      }
      if (panel) layoutPanel(context, active);
      const size = panel ? null : fanOnly(visiblePatches) ? fanBodySize(context, active) : bodySize(context, active);
      const rendered = [];
      for (const placement of active) {
        const { patch, strips, sourceRows } = placement;
        const text = panel ? placement.text : layoutText(context, patch, strips, size, sourceRows);
        if (!text) continue;
        rendered.push({ patch, strips, text });
      }
      // Erase translated text before drawing any of the new glyphs. A rule
      // can consume fewer printed rows in Chinese, including around a badge.
      for (const { patch, strips } of rendered) {
        const fullLineRewrite = fanTextChanged(patch);
        if (fullLineRewrite) {
          // The source boxes cover complete printed text runs and leave
          // separate gaps for embedded graphics.
          const padding = Math.max(1, Math.round(original.width * .0015));
          for (const box of patch.lines) {
            const rect = rectFor(box);
            const cleanLine = panel && !patch.preserveTexture ? coverPanelLine : coverTexturedLine;
            cleanLine(context, original, {
              left: Math.max(0, rect.left - padding),
              top: Math.max(0, rect.top - 1),
              right: Math.min(original.width, rect.right + padding),
              bottom: Math.min(original.height, rect.bottom + 1),
            }, patch.ink);
          }
        } else {
          // English translation overlays still erase only their calibrated ink.
          for (const box of patch.slots ? patch.lines : []) {
            const rect = rectFor(box);
            if (patch.inkSample) coverPanelInk(context, original, rect, rectFor(patch.inkSample));
            else if (patch.panelRole === "heading") coverPanelLine(context, original, rect, patch.ink);
            else if (patch.preserveTexture) coverTexturedLine(context, original, rect, patch.ink);
            else coverText(context, original, rect, patch.ink, true, patch.fanOnly);
          }
        }
        for (const box of patch.erase ?? []) {
          let mask = rectFor(box);
          if (!patch.slots && !patch.exact && patch.ink !== "light"
            && (patch.kind === "body" || patch.kind === "flavor")) {
            mask = clearOfBanners(original, clearOfGuards(mask, guards));
          }
          coverText(context, original, mask, patch.eraseInk ?? patch.ink, Boolean(patch.slots), patch.fanOnly);
        }
        for (const { box, ink } of patch.eraseSymbols ?? []) {
          coverText(context, original, rectFor(box), ink === "color" ? "paper" : ink, true);
        }
        for (const strip of strips) {
          strip.dark = fullLineRewrite || patch.slots ? patch.ink === "light"
            || (patch.ink === "auto" && paperTone(original, strip) < 119)
            : coverText(context, original, { ...strip, right: strip.eraseRight }, patch.ink, false, patch.fanOnly);
        }
      }
      // Restore protected artwork and redraw rule glyphs in their original or calibrated slots.
      const retainedArtwork = retainedGraphics.filter(graphic => !graphic.icon);
      for (const { left, top, source } of retainedArtwork) {
        if (left !== source.left || top !== source.top) coverText(context, original, source, "dark", true);
      }
      for (const { left, top, source } of retainedArtwork) {
        context.putImageData(original, left - source.left, top - source.top,
          source.left, source.top, source.right - source.left, source.bottom - source.top);
      }
      for (const graphic of retainedGraphics) {
        if (graphic.icon) redrawRetainedIcon(context, original, graphic);
      }
      rendered.forEach(({ text }) => text.forEach(line => drawText(context, line)));
      const titles = visiblePatches.filter(patch => patch.kind === "card-title")
        .flatMap(patch => layoutCardTitle(context, original, patch));
      titles.forEach(line => drawText(context, line));
      face.setAttribute("aria-label", [...titles.map(({ line }) => line),
        ...rendered.map(({ patch }) => cardText(patch.text))].join(" "));
      return Boolean(rendered.length || titles.length);
    } catch {
      return false;
    }
  }

  function updateView() {
    if (!overlay || !image || !toggle || !face) return;
    const available = Boolean(patches?.length && currentSource() === source && readyToPaint(image));
    const wanted = available && shouldPaint(patches);
    if (wanted && paintedSource !== source) {
      const pending = prepareInlineIcons(patches);
      if (pending) {
        void pending.then(updateView);
      } else if (paintTranslation(image, face, patches, image.parentElement.classList.contains("rotated-card"))) {
        paintedSource = source;
      }
    }
    const showChinese = wanted && paintedSource === source;
    face.hidden = !showChinese;
    toggle.hidden = !available;
    toggle.textContent = showChinese ? "原图" : "中文";
    toggle.setAttribute("aria-pressed", String(showChinese));
    if (showChinese) image.setAttribute("aria-hidden", "true");
    else image.removeAttribute("aria-hidden");
  }

  function refreshLocalizedPatches() {
    const language = translationLanguage();
    if (sourcePatches === localizedSource && language === localizedLanguage) return;
    localizedSource = sourcePatches;
    localizedLanguage = language;
    patches = localizeBossNames(sourcePatches, language);
    paintedSource = null;
    updateView();
  }

  async function synchronize() {
    const key = currentSource();
    if (key === source) return;
    source = key;
    sourcePatches = null;
    refreshLocalizedPatches();
    if (!key) return;
    const cards = await loadCards();
    if (!cards || source !== key || currentSource() !== key) return;
    sourcePatches = patchesFor(cards, key) || null;
    refreshLocalizedPatches();
  }

  function translatedPreviewImage(cardImage, cardPatches, rotated) {
    try {
      return renderTranslatedImage(cardImage, cardPatches, rotated);
    } catch {
      // 画布被跨域/本地文件污染时退回原图，不影响其它卡。
      return "";
    }
  }

  function renderTranslatedImage(cardImage, cardPatches, rotated) {
    const canvas = document.createElement("canvas");
    if (!paintTranslation(cardImage, canvas, cardPatches, rotated)) return "";
    if (!rotated) return canvas.toDataURL("image/webp", .95);
    // The trait thumbnail already rotates the displayed image in CSS.
    const stored = document.createElement("canvas");
    stored.width = canvas.height;
    stored.height = canvas.width;
    const context = stored.getContext("2d");
    if (!context) return "";
    context.translate(stored.width, 0);
    context.rotate(Math.PI / 2);
    context.drawImage(canvas, 0, 0);
    return stored.toDataURL("image/webp", .95);
  }

  function rememberCard(cacheKey, url) {
    cardCache.delete(cacheKey);
    cardCache.set(cacheKey, url);
    while (cardCache.size > cacheLimit) cardCache.delete(cardCache.keys().next().value);
  }

  function translatedCardUrl(cardImage, key, language, rotated, cardPatches) {
    const cacheKey = `${key}|${language}|${rotated ? "rotated" : "flat"}|${cardImage.naturalWidth}x${cardImage.naturalHeight}`;
    const stored = cardCache.get(cacheKey);
    if (stored !== undefined) return stored;
    const url = translatedPreviewImage(cardImage, localizeBossNames(cardPatches, language), rotated);
    if (!url) return "";
    rememberCard(cacheKey, url);
    return url;
  }

  function unpaint(cardImage) {
    if (!cardImage.classList?.contains(paintedClass)
      && !cardImage.style?.getPropertyValue(previewImageProperty)) return;
    cardImage.classList.remove(paintedClass);
    cardImage.style.removeProperty(previewImageProperty);
    paintedImages.delete(cardImage);
  }

  // 卡牌出现在大图、Trait 区、当前/弃牌/损伤牌堆、第二屏……所有位置共用这一层：
  // 只要这张图在 card-translations.json 里有译文，就换成画好的中文图。
  function refreshPageTranslations() {
    if (!hasPage) return;
    const language = translationLanguage();
    const selector = preferChinese ? "img" : `img.${paintedClass}`;
    const candidates = [];
    for (const cardImage of document.querySelectorAll(selector)) {
      // 放大浮层的主图自己用 canvas 叠一层中文，不在这里换图。
      const key = !cardImage.closest(".image-zoom-card-stage") ? translationKey(cardImage) : null;
      if (!key) {
        unpaint(cardImage);
        continue;
      }
      const painted = paintedImages.get(cardImage);
      if (painted && painted.src === cardImage.src && painted.language === language
        && shouldPaint(painted.cardPatches) && cardImage.classList.contains(paintedClass)) continue;
      unpaint(cardImage);
      if (!preferChinese) continue;
      if (!readyToPaint(cardImage)) continue;
      candidates.push({ cardImage, key, src: cardImage.src });
    }
    if (!candidates.length) return;
    void loadCards().then(cards => {
      if (!cards) return;
      for (const candidate of candidates) {
        const cardPatches = patchesFor(cards, candidate.key);
        if (!shouldPaint(cardPatches)) continue;
        const pending = prepareInlineIcons(cardPatches);
        if (pending) void pending.then(() => enqueuePaint({ ...candidate, cardPatches }));
        else enqueuePaint({ ...candidate, cardPatches });
      }
    });
  }

  function enqueuePaint(candidate) {
    if (paintQueue.some(item => item.cardImage === candidate.cardImage && item.src === candidate.src)) return;
    paintQueue.push(candidate);
    schedulePaint();
  }

  function nextFrame() {
    // 后台标签页（比如第二屏挂在另一个窗口）会暂停 rAF，改用定时器也能画完。
    if (typeof window.requestAnimationFrame === "function" && !document.hidden) {
      return window.requestAnimationFrame.bind(window);
    }
    return window.setTimeout.bind(window);
  }

  // 一张卡要擦字、排版、再导出成 data URL，几十毫秒起；排队一帧画一张，
  // 牌堆一次铺开时也不会把主线程堵死。
  function schedulePaint() {
    if (paintFrame !== null || !paintQueue.length) return;
    paintFrame = nextFrame()(() => {
      paintFrame = null;
      paintNext();
    });
  }

  function paintNext() {
    const item = paintQueue.shift();
    if (!item) return;
    const { cardImage, key, src, cardPatches } = item;
    const language = translationLanguage();
    if (shouldPaint(cardPatches) && cardImage.isConnected && cardImage.src === src) {
      const url = translatedCardUrl(cardImage, key, language, cardImage.dataset.rotate === "-90", cardPatches);
      if (url) {
        // 只替换绘制内容：缩放、翻面、快照仍然读原图地址。
        cardImage.style.setProperty(previewImageProperty, `url("${url}")`);
        cardImage.classList.add(paintedClass);
        paintedImages.set(cardImage, { src, language, cardPatches });
      }
    }
    schedulePaint();
  }

  function scheduleRefresh() {
    if (scanFrame !== null) return;
    scanFrame = nextFrame()(() => {
      scanFrame = null;
      refreshPageTranslations();
    });
  }

  function setEnabled(value, { persist = true, announce = true } = {}) {
    const next = Boolean(value);
    if (persist) writePreference(next);
    if (preferChinese === next) return;
    preferChinese = next;
    paintedSource = null;
    if (!next) paintQueue.length = 0;
    updateView();
    refreshPageTranslations();
    if (announce && typeof CustomEvent === "function") {
      // 第二屏同步快照要用这个开关，主控台收到后再推一次。
      window.dispatchEvent(new CustomEvent("aibp-card-translation-change", { detail: { enabled: next } }));
    }
  }

  function watchPage() {
    // 牌堆、Trait 区、第二屏的卡都是脚本插入的，整套页面盯着 img 的 src 就够。
    new MutationObserver(scheduleRefresh).observe(document.body, {
      childList: true, subtree: true, attributes: true, attributeFilter: ["src"],
    });
    document.addEventListener("load", event => {
      if (event.target instanceof HTMLImageElement) scheduleRefresh();
    }, true);
    document.addEventListener("error", event => {
      if (event.target instanceof HTMLImageElement) scheduleRefresh();
    }, true);
    // 另一个标签页（同机第二屏）切换中文时跟着变。
    window.addEventListener("storage", event => {
      if (event.key !== storageKey) return;
      setEnabled(event.newValue === "1", { persist: false, announce: false });
    });
    // 从后台回到前台、或从往返缓存恢复时，补一遍漏掉的卡。
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) scheduleRefresh();
    });
    window.addEventListener("pageshow", event => {
      if (event.persisted) scheduleRefresh();
    });
  }

  toggle?.addEventListener("click", event => {
    event.stopPropagation();
    setEnabled(!preferChinese);
  });
  image?.addEventListener("load", () => {
    paintedSource = null;
    updateView();
  });
  if (overlay && image) {
    const observer = new MutationObserver(synchronize);
    observer.observe(image, { attributes: true, attributeFilter: ["src"] });
    observer.observe(overlay, { attributes: true, attributeFilter: ["class"] });
  }
  if (document.documentElement) {
    const languageObserver = new MutationObserver(() => {
      refreshLocalizedPatches();
      scheduleRefresh();
    });
    languageObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ato-language"] });
  }
  if (hasPage) {
    watchPage();
    refreshPageTranslations();
  }
  void synchronize();

  // 第二屏是独立页面：主控台把开关写进同步快照，那边据此调用（不写回本地偏好）。
  window.AibpCardTranslations = {
    enabled: () => preferChinese,
    setEnabled,
    refresh: refreshPageTranslations,
    keyFor: translationKey,
  };
})();
