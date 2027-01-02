(function (root) {
  "use strict";

  const document = root.document;
  const layouts = root.ATO_EXPLORATION_CARD_LAYOUTS;
  const cards = root.ATO_EXPLORATION_CARD_TRANSLATIONS;
  const cache = new Map();
  const iconCache = new Map();
  const views = new WeakMap();
  const languageKey = "ato-exploration-card-face-language";
  const protectedTerms = /([+−-]?\d+(?:\+|\s*(?:张|个|名|枚|点|次))?|「[^」]+」|阿尔戈号(?:命运|武库)|独有[\uE000-\uE0FF]|巴比伦债务|定时战斗|地图板块|仇敌追踪标记)/u;
  let preferredLanguage = readPreference();
  let showingChinese = useChinese();
  let observer;

  function matchesScan(original, signature) {
    const { width, height, data } = original;
    let distance = 0;
    let index = 0;
    for (const row of [1, 2, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15]) {
      const y = Math.floor(height * row / 16);
      for (const column of [2, 4, 6, 8, 10]) {
        const x = Math.floor(width * column / 12);
        let light = 0;
        for (let dy = -6; dy < 6; dy++) {
          for (let dx = -8; dx < 8; dx++) {
            const at = ((y + dy) * width + x + dx) * 4;
            light += .299 * data[at] + .587 * data[at + 1] + .114 * data[at + 2];
          }
        }
        const delta = Math.abs(Math.round(light / (12 * 16 * 8)) - signature[index++]);
        if (delta > 5) return false;
        distance += delta;
      }
    }
    return distance <= 55;
  }

  function loadIcon(src, tone, crop) {
    if (!iconCache.has(src)) {
      const image = new Image();
      image.src = src;
      iconCache.set(src, image.decode().then(() => {
        const tile = document.createElement("canvas");
        const bounds = crop || [0, 0, image.naturalWidth, image.naturalHeight];
        const scale = 64 / Math.max(bounds[2], bounds[3]);
        tile.width = Math.max(1, Math.round(bounds[2] * scale));
        tile.height = Math.max(1, Math.round(bounds[3] * scale));
        const context = tile.getContext("2d", { willReadFrequently: true });
        if (tone === "light") context.filter = "invert(1)";
        context.drawImage(image, ...bounds, 0, 0, tile.width, tile.height);
        const pixels = context.getImageData(0, 0, tile.width, tile.height);
        const { data } = pixels;
        if (crop) {
          // Extract the ink from the printed token without carrying the paper into a new line.
          for (let i = 0; i < data.length; i += 4) {
            const light = .299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2];
            data[i] = data[i + 1] = data[i + 2] = 24;
            data[i + 3] = (170 - light) * 2.1;
          }
          context.putImageData(pixels, 0, 0);
        }
        let left = tile.width, top = tile.height, right = 0, bottom = 0;
        for (let y = 0; y < tile.height; y++) {
          for (let x = 0; x < tile.width; x++) {
            if (data[(y * tile.width + x) * 4 + 3] < 12) continue;
            left = Math.min(left, x); top = Math.min(top, y);
            right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
          }
        }
        if (right <= left) return null;
        // The hanging stem of the Ψ needs a little extra room below the ink.
        if (src.endsWith("/tri_fate.png")) bottom = Math.min(tile.height, bottom + 3);
        return { tile, box: [left, top, right - left, bottom - top] };
      }).catch(() => null));
    }
    return iconCache.get(src);
  }

  async function prepareRules(cycle, card, layout) {
    const preview = root.ATO_EXPLORATION_TRANSLATION_PREVIEW;
    const parts = layout.parts.map(part => {
      const lines = part.rows?.map(index => card.rules[index][1]);
      const text = part.text ?? lines.join(lines.some(line => line.includes("→")) ? "\n" : "");
      return preview?.iconParts(text, cycle) || [text];
    });
    const requested = new Map(parts.flat().filter(part => typeof part !== "string")
      .map(({ src, tone, crop }) => [src, { tone, crop }]));
    const images = (await Promise.all([...requested].map(async ([src, { tone, crop }]) =>
      [src, await loadIcon(src, tone, crop)])))
      .filter(([, image]) => image);
    if (!images.length) return { parts, atlas: null };
    const image = document.createElement("canvas");
    image.width = 64 * images.length;
    image.height = 64;
    const context = image.getContext("2d");
    const sprites = {};
    images.forEach(([src, { tile, box }], index) => {
      const left = 64 * index;
      context.drawImage(tile, ...box, left, 0, box[2], box[3]);
      sprites[src] = [left, 0, box[2], box[3]];
    });
    return { parts, atlas: { image, sprites, iconScale: 1.05 } };
  }

  function inlineRule(parts, atlas) {
    const icons = [];
    const text = parts.map(part => {
      if (typeof part === "string") return part;
      if (!atlas?.sprites[part.src]) return part.input;
      const marker = String.fromCharCode(0xf000 + icons.length);
      icons.push([marker, part.src]);
      return marker;
    }).join("");
    return { text, icons };
  }

  async function translate(image, card, layout, cycle) {
    const ink = root.ATOCardOverlayInk;
    const [width, height] = layout.size;
    const sourceWidth = layout.rotate ? height : width;
    const sourceHeight = layout.rotate ? width : height;
    if (!ink || image.naturalWidth !== sourceWidth || image.naturalHeight !== sourceHeight) return null;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    if (layout.rotate) context.setTransform(0, 1, -1, 0, width, 0);
    context.drawImage(image, 0, 0);
    context.resetTransform();
    const original = context.getImageData(0, 0, width, height);
    // Imported asset packs can use the same card IDs for different scans.
    if (!matchesScan(original, layout.signature)) return null;

    if (layout.title) {
      const [left, top, right] = layout.title;
      if (!ink.paintCaption(context, original, card.zh, [left, 3, right, top - 2], 25)) return null;
    }
    const { parts, atlas } = await prepareRules(cycle, card, layout);
    const protectedAreas = layout.parts.flatMap(part => part.preserve || []);
    for (const [index, part] of layout.parts.entries()) {
      const size = part.footer ? 20 : width > height ? 26 : 25;
      const paint = ({ text, icons }) => ink.paintText(context, original, text, part.box, part.masks, size, 11,
        false, 500, [7, 13], protectedAreas, Boolean(part.footer), {
          alignTop: Boolean(part.after),
          alignLeft: !part.footer,
          firstLineLeft: part.after,
          firstLineGuardBottom: part.preserve?.[0][3],
          protectedTerms,
          icons,
          atlas,
        });
      if (!paint(inlineRule(parts[index], atlas))) return null;
    }
    // Restore the actual scan pixels, including antialiasing, inside each printed condition.
    for (const [left, top, right, bottom] of protectedAreas) {
      context.putImageData(original, 0, 0, left, top, right - left, bottom - top);
    }
    if (!layout.rotate) return canvas.toDataURL();
    const rotated = document.createElement("canvas");
    rotated.width = sourceWidth;
    rotated.height = sourceHeight;
    const rotatedContext = rotated.getContext("2d");
    rotatedContext.setTransform(0, -1, 1, 0, 0, sourceHeight);
    rotatedContext.drawImage(canvas, 0, 0);
    return rotated.toDataURL();
  }

  function localizedImage({ key, source, card, layout, cycle }) {
    const cacheKey = key + "\n" + source;
    if (!cache.has(cacheKey)) {
      const image = new Image();
      image.src = source;
      const pending = image.decode()
        .then(() => translate(image, card, layout, cycle))
        .catch(() => null);
      if (cache.size >= 32) cache.delete(cache.keys().next().value);
      cache.set(cacheKey, pending);
    }
    return cache.get(cacheKey);
  }

  function readPreference() {
    try { return root.localStorage.getItem(languageKey); }
    catch { return null; }
  }

  function useChinese() {
    if (preferredLanguage === "zh" || preferredLanguage === "en") return preferredLanguage === "zh";
    return document.documentElement.dataset.atoLanguage !== "en";
  }

  function setChinese(chinese) {
    preferredLanguage = chinese ? "zh" : "en";
    try { root.localStorage.setItem(languageKey, preferredLanguage); }
    catch { /* The choice still applies on this page. */ }
    refreshLanguage();
  }

  async function apply(face) {
    const view = views.get(face);
    if (!view || !face.isConnected || !useChinese()) return;
    const localized = await localizedImage(view);
    if (!localized || !face.isConnected || !useChinese()) return;
    const destination = face.querySelector(".exploration-drawn-image.is-rotated") || face;
    if (face.tagName === "IMG") {
      if (face.src !== view.source && face.src !== localized) return;
      face.setAttribute("data-fan-card-source", view.source);
      face.src = localized;
    } else {
      destination.setAttribute("data-fan-card-source", view.source);
      destination.style.backgroundImage = `url("${localized}")`;
    }
    face.classList.add("has-exploration-localization");
  }

  function restore(face) {
    const { source, background } = views.get(face);
    const destination = face.querySelector(".exploration-drawn-image.is-rotated") || face;
    destination.removeAttribute("data-fan-card-source");
    if (face.tagName === "IMG") {
      if (face.classList.contains("has-exploration-localization")) face.src = source;
    } else {
      destination.style.backgroundImage = background;
    }
    face.classList.remove("has-exploration-localization");
  }

  function observe(face) {
    if (typeof root.IntersectionObserver !== "function") {
      root.requestAnimationFrame(() => apply(face));
      return;
    }
    if (!observer) {
      observer = new root.IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting && target.isConnected) continue;
          observer.unobserve(target);
          if (isIntersecting) apply(target);
        }
      });
      // A rebuilt picker can remove cards that never reached the viewport.
      new root.MutationObserver(records => {
        for (const { removedNodes } of records) {
          for (const node of removedNodes) {
            if (node.nodeType !== 1 || node.isConnected) continue;
            if (views.has(node)) observer.unobserve(node);
            for (const child of node.querySelectorAll(".exploration-localization-source")) observer.unobserve(child);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
    observer.observe(face);
  }

  function bind(face, cycle, id) {
    const key = cycle + ":" + id;
    const layout = layouts?.[key];
    if (!layout || !cards?.[key] || views.has(face)) return;
    const background = face.style.backgroundImage;
    const source = face.tagName === "IMG" ? face.src : new URL(`./assets/exploration-cards/${cycle}/${id}.png`, document.baseURI).href;
    views.set(face, { key, source, card: cards[key], layout, background, cycle });
    face.classList.add("exploration-localization-source");
    if (useChinese()) observe(face);
  }

  function refreshLanguage() {
    const chinese = useChinese();
    if (showingChinese === chinese) return;
    showingChinese = chinese;
    for (const face of document.querySelectorAll(".exploration-localization-source")) {
      if (chinese) observe(face);
      else {
        observer?.unobserve(face);
        restore(face);
      }
    }
    root.dispatchEvent(new Event("exploration-card-language-change"));
  }

  new root.MutationObserver(refreshLanguage).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-ato-language"],
  });
  root.addEventListener("storage", event => {
    if (event.key !== languageKey && event.key !== null) return;
    preferredLanguage = readPreference();
    refreshLanguage();
  });

  function preview(face, cycle, id) {
    let view = views.get(face);
    // Text-only draws have no thumbnail to bind. Resolve the scan on demand.
    if (!view && cycle && id) {
      const key = cycle + ":" + id;
      if (layouts?.[key] && cards?.[key]) {
        const source = new URL(`./assets/exploration-cards/${cycle}/${id}.png`, document.baseURI).href;
        view = { key, source, cycle, layout: layouts[key], card: cards[key] };
      }
    }
    if (!view) return null;
    return { source: view.source, rotate: view.layout.rotate, translate: () => localizedImage(view) };
  }

  root.ATOExplorationCardOverlay = { bind, loadIcon, preview, useChinese, setChinese };
})(window);
