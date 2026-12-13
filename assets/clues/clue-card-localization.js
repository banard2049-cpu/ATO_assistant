(function (root) {
  "use strict";

  const document = root.document;
  const script = document.currentScript;
  const translationUrl = new URL(
    "clue-card-translations.json?v=20261212-source-tail7",
    script.src,
  );
  const storageKey = "ato-clue-card-translation-v1";
  const bodyFont = '"Microsoft YaHei", "Noto Sans CJK SC", "PingFang SC", sans-serif';
  const noLineStartPunctuation = "，。、；：？！）〕］｝〉》」』】〗〙”’…—～·,.!?;:)]}%";
  const noLineEndPunctuation = "（〔［｛〈《「『【〖〘“‘";
  const cache = new Map();
  let translations;
  let image;
  let button;
  let dialog;
  let cardTrackBody;
  let panel;
  let panelTitle;
  let panelBody;
  let active = null;
  let applying = false;
  let sequence = 0;
  let chinese = readPreference();

  function readPreference() {
    try {
      return root.localStorage?.getItem(storageKey) !== "0";
    } catch {
      return true;
    }
  }

  function writePreference(value) {
    try {
      root.localStorage?.setItem(storageKey, value ? "1" : "0");
    } catch {
      // The current dialog still reflects the selected language.
    }
  }

  function loadTranslations() {
    translations ??= fetch(translationUrl).then(response => {
      if (!response.ok) throw new Error("Clue-card translations unavailable");
      return response.json();
    }).catch(() => {
      translations = null;
      return null;
    });
    return translations;
  }

  function sourceDetails(source) {
    if (!source || source.startsWith("data:")) return null;
    try {
      const url = new URL(source, document.baseURI);
      const match = url.pathname.match(/\/(c[45])-(DC\d{4}|EC\d{4})\.png$/i);
      if (!match) return null;
      return { source: url.href, code: match[2].toUpperCase() };
    } catch {
      return null;
    }
  }

  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const picture = new Image();
      picture.onload = () => resolve(picture);
      picture.onerror = reject;
      picture.src = source;
    });
  }

  function edgeColor(data, width, x, y, offset) {
    let red = 0;
    let green = 0;
    let blue = 0;
    let weight = 0;
    for (let shift = 0; shift < 7; shift++) {
      const sampleX = x + shift * offset;
      const index = (y * width + sampleX) * 4;
      const sampleWeight = 7 - shift;
      red += data[index] * sampleWeight;
      green += data[index + 1] * sampleWeight;
      blue += data[index + 2] * sampleWeight;
      weight += sampleWeight;
    }
    return [red / weight, green / weight, blue / weight];
  }

  // Remove printed English by interpolating the paper or header texture
  // immediately outside each text box. Graphics outside the box stay untouched.
  function clearPrintedText(context, original, box) {
    const { width, height, data } = original;
    const left = Math.max(8, Math.trunc(box[0]));
    const top = Math.max(0, Math.trunc(box[1]));
    const right = Math.min(width - 8, Math.ceil(box[2]));
    const bottom = Math.min(height, Math.ceil(box[3]));
    if (right <= left || bottom <= top) return;
    const patch = context.getImageData(left, top, right - left, bottom - top);
    const span = Math.max(1, right - left - 1);
    for (let y = top; y < bottom; y++) {
      const start = edgeColor(data, width, left - 8, y, 1);
      const end = edgeColor(data, width, right + 2, y, 1);
      for (let x = left; x < right; x++) {
        const mix = (x - left) / span;
        const index = ((y - top) * (right - left) + x - left) * 4;
        const grain = Math.sin(x * 1.73 + y * 0.37) * 2.2;
        patch.data[index] = start[0] + (end[0] - start[0]) * mix + grain;
        patch.data[index + 1] = start[1] + (end[1] - start[1]) * mix + grain;
        patch.data[index + 2] = start[2] + (end[2] - start[2]) * mix + grain;
        patch.data[index + 3] = 255;
      }
    }
    context.putImageData(patch, left, top);
  }

  function restorePrintedRegion(context, original, box) {
    const left = Math.max(0, Math.trunc(box[0]));
    const top = Math.max(0, Math.trunc(box[1]));
    const right = Math.min(original.width, Math.ceil(box[2]));
    const bottom = Math.min(original.height, Math.ceil(box[3]));
    if (right <= left || bottom <= top) return;
    context.putImageData(original, 0, 0, left, top, right - left, bottom - top);
  }

  function splitParagraphs(text) {
    return String(text ?? "").split("\n");
  }

  function wrappedLines(context, block, text, maxWidth, size) {
    const boldLines = new Set(block.boldLines || []);
    const lines = [];
    splitParagraphs(text).forEach((paragraph, paragraphIndex) => {
      const bold = boldLines.has(paragraphIndex);
      setFont(context, { ...block, bold }, size);
      if (!paragraph) {
        lines.push({ text: "", bold });
        return;
      }
      let line = "";
      for (const character of paragraph) {
        const next = line + character;
        if (line && context.measureText(next).width > maxWidth) {
          if (noLineStartPunctuation.includes(character)) {
            lines.push({ text: next.trimEnd(), bold });
            line = "";
            continue;
          }
          const previous = line.slice(-1);
          if (noLineEndPunctuation.includes(previous)) {
            const beforeOpening = line.slice(0, -1).trimEnd();
            if (beforeOpening) lines.push({ text: beforeOpening, bold });
            line = previous + character.trimStart();
            continue;
          }
          lines.push({ text: line, bold });
          line = character.trimStart();
        } else {
          line = next;
        }
      }
      if (line) lines.push({ text: line, bold });
    });
    const normalized = [];
    for (const line of lines) {
      const first = line.text.trimStart().at(0);
      const previous = normalized.at(-1);
      if (first && noLineStartPunctuation.includes(first) && previous?.text) {
        previous.text += line.text.trimStart();
      } else {
        normalized.push(line);
      }
    }
    return normalized;
  }

  function setFont(context, block, size) {
    const weight = block.bold ? "700"
      : block.kind === "header" || block.kind === "title" ? "600" : "500";
    context.font = `${weight} ${size}px ${bodyFont}`;
  }

  function fitText(context, block, text, maxWidth, maxHeight, startingSize, lineHeight) {
    let size = startingSize;
    let lines = [];
    while (size >= 13) {
      lines = wrappedLines(context, block, text, maxWidth, size);
      const widest = Math.max(0, ...lines.map(line => {
        setFont(context, { ...block, bold: line.bold }, size);
        return context.measureText(line.text).width;
      }));
      if (widest <= maxWidth && lines.length * size * lineHeight <= maxHeight) break;
      size -= 1;
    }
    return { lines, size };
  }

  // A full-width placeholder reserves one character during wrapping.
  const iconSlot = "＊";

  function drawLines(context, block, lines, box, size, lineHeight, align, color, picture) {
    const height = lines.length * size * lineHeight;
    const baseline = box[1] + (box[3] - box[1] - height) / 2 + size;
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = "alphabetic";
    const x = align === "left" ? box[0] : (box[0] + box[2]) / 2;
    lines.forEach((line, index) => {
      setFont(context, { ...block, bold: line.bold }, size);
      const y = baseline + index * size * lineHeight;
      if (!block.inlineIcon || !line.text.includes(iconSlot)) {
        context.fillText(line.text, x, y);
        return;
      }
      const [left, top, right, bottom] = block.inlineIcon.box;
      const slot = context.measureText(iconSlot).width;
      let cursor = align === "left" ? x : x - context.measureText(line.text).width / 2;
      context.save();
      context.textAlign = "left";
      line.text.split(iconSlot).forEach((text, part) => {
        if (part) {
          context.drawImage(picture, left, top, right - left, bottom - top,
            cursor, y - size * 0.88, slot, size);
          cursor += slot;
        }
        context.fillText(text, cursor, y);
        cursor += context.measureText(text).width;
      });
      context.restore();
    });
  }

  function blockTextBox(block) {
    return block.textBox || block.box;
  }

  function blockClearBox(block) {
    return block.clearBox || blockTextBox(block);
  }

  function blockDrawBox(block) {
    const box = blockTextBox(block);
    const tail = block.sourceOnlyTail?.box;
    if (!tail) return box;
    return [box[0], box[1], box[2], Math.min(box[3], tail[1] - 10)];
  }

  function isTitleBlock(block) {
    return block.kind === "header" || block.kind === "title";
  }

  function printedTitleTop(original, block) {
    const [left, top, right, bottom] = block.box;
    const dark = block.kind === "header";
    for (let y = top; y < bottom; y++) {
      let matches = 0;
      for (let x = left; x < right; x++) {
        const index = (y * original.width + x) * 4;
        const brightness = (
          original.data[index] +
          original.data[index + 1] +
          original.data[index + 2]
        ) / 3;
        if ((dark && brightness > 130) || (!dark && brightness < 90)) matches++;
        if (matches > 12) return y;
      }
    }
    return top + 24;
  }

  // Keep the printed title intact. Make the Chinese title as large as the
  // width permits, then tuck it against the upper edge of the English title.
  function drawTitleTranslationAboveOriginal(context, original, block) {
    const dark = block.kind === "header";
    const box = block.box;
    const maxWidth = box[2] - box[0];
    const text = splitParagraphs(block.text).join(" ").trim();
    let size = 32;
    while (size >= 18) {
      setFont(context, block, size);
      if (context.measureText(text).width <= maxWidth) break;
      size -= 1;
    }
    const contentTop = printedTitleTop(original, block);
    const centerY = Math.max(10, contentTop - size * 0.58 - 2);
    context.fillStyle = dark ? "#ddd8c8" : "#463d31";
    context.textAlign = "center";
    context.textBaseline = "middle";
    setFont(context, block, size);
    context.fillText(text, (box[0] + box[2]) / 2, centerY);
  }

  function drawTextBlock(context, original, block, picture) {
    if (isTitleBlock(block)) {
      drawTitleTranslationAboveOriginal(context, original, block);
      return;
    }
    const box = blockDrawBox(block);
    const maxWidth = box[2] - box[0] - (block.align === "left" ? 8 : 14);
    const maxHeight = box[3] - box[1] - 8;
    const starting = Math.max(
      Number(block.fontSize) || 0,
      block.kind === "flavor" ? 30 : 34,
    );
    const { lines, size } = fitText(
      context,
      block,
      block.inlineIcon ? block.text.replaceAll(block.inlineIcon.phrase, iconSlot) : block.text,
      maxWidth,
      maxHeight,
      starting,
      block.kind === "flavor" ? 1.38 : 1.42,
    );
    const color = block.kind === "title" ? "#2c2720"
      : block.kind === "flavor" ? "#625b4c" : "#342e26";
    drawLines(
      context,
      block,
      lines,
      box,
      size,
      block.kind === "flavor" ? 1.38 : 1.42,
      block.align === "left" ? "left" : "center",
      color,
      picture,
    );
  }

  async function paintSource(source, entry, { titleOnly = false } = {}) {
    const key = `${titleOnly ? "title" : "full"}:${source}`;
    if (!cache.has(key)) {
      cache.set(key, (async () => {
        const picture = await loadImage(source);
        const canvas = document.createElement("canvas");
        canvas.width = picture.naturalWidth;
        canvas.height = picture.naturalHeight;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return null;
        context.drawImage(picture, 0, 0);
        const original = context.getImageData(0, 0, canvas.width, canvas.height);
        const blocks = entry.blocks || [];
        if (titleOnly) {
          for (const block of blocks) {
            if (isTitleBlock(block)) {
              drawTitleTranslationAboveOriginal(context, original, block);
            }
          }
        } else {
          for (const block of blocks) {
            if (!block.bilingual && !isTitleBlock(block)) {
              clearPrintedText(context, original, blockClearBox(block));
            }
          }
          for (const block of blocks) {
            for (const preserve of block.preserve || []) {
              restorePrintedRegion(context, original, preserve);
            }
            if (block.sourceOnlyTail?.box) {
              restorePrintedRegion(context, original, block.sourceOnlyTail.box);
            }
          }
          for (const block of blocks) {
            drawTextBlock(context, original, block, picture);
          }
        }
        return canvas.toDataURL("image/png");
      })().catch(() => null));
    }
    return cache.get(key);
  }

  function hideExternalTranslation() {
    if (!panel) return;
    panel.hidden = true;
    if (dialog) dialog.dataset.hasTranslation = "false";
    panelBody?.replaceChildren();
  }

  function appendExternalTitle(parent, block) {
    const section = document.createElement("section");
    section.className = "clue-preview-translation-title";
    const heading = document.createElement("h3");
    heading.textContent = String(block.text || "").trim();
    if (heading.textContent) section.appendChild(heading);
    const original = [block.source, block.subtitle].filter(Boolean).join(" · ");
    if (original) {
      const note = document.createElement("p");
      note.className = "clue-preview-translation-original";
      note.textContent = original;
      section.appendChild(note);
    }
    if (section.childElementCount) parent.appendChild(section);
  }

  function appendExternalCopy(parent, block) {
    const text = String(block.text || "").trim();
    if (!text) return;
    const section = document.createElement("section");
    section.className = `clue-preview-translation-copy is-${block.kind || "body"}`;
    for (const paragraphText of text.split(/\n{2,}/)) {
      const paragraph = document.createElement("p");
      paragraph.textContent = paragraphText;
      section.appendChild(paragraph);
    }
    parent.appendChild(section);
  }

  function renderExternalTranslation(entry) {
    panelBody.replaceChildren();
    const blocks = Array.isArray(entry?.blocks) ? entry.blocks : [];
    for (const block of blocks) {
      if (block.kind === "header" || block.kind === "title") {
        appendExternalTitle(panelBody, block);
      } else {
        appendExternalCopy(panelBody, block);
      }
    }
    if (!panelBody.querySelector(".clue-preview-translation-copy")) {
      const note = document.createElement("p");
      note.className = "clue-preview-translation-note";
      note.textContent = "除卡名外，卡面内容为插图或密文；翻译保留在旁栏，不改动原卡面。";
      panelBody.appendChild(note);
    }
    panelTitle.textContent = "译文对照";
    panel.hidden = false;
    if (dialog) dialog.dataset.hasTranslation = "true";
  }

  function updateButton(localized, available) {
    if (!button) return;
    button.hidden = !available;
    button.disabled = applying;
    button.textContent = localized ? "查看原卡" : "显示中文";
    button.setAttribute("aria-pressed", localized ? "true" : "false");
    button.title = localized ? "恢复英文原卡面" : "用中文译文替换英文卡面";
  }

  async function showChinese() {
    if (!active || active.external || !chinese || applying) return;
    const current = active;
    const generation = ++sequence;
    applying = true;
    updateButton(Boolean(button?.getAttribute("aria-pressed") === "true"), true);
    const localized = await paintSource(current.source, current.entry);
    if (generation !== sequence || current !== active || !chinese || current.external) {
      applying = false;
      updateButton(false, Boolean(active && !active.external));
      return;
    }
    applying = false;
    if (!localized) {
      updateButton(false, false);
      return;
    }
    image.dataset.clueTranslationSource = current.source;
    image.src = localized;
    updateButton(true, true);
  }

  function showOriginal() {
    if (!active) return;
    sequence++;
    applying = false;
    image.src = active.source;
    updateButton(false, !active.external);
  }

  async function syncImage() {
    if (!image || applying) return;
    const source = image.getAttribute("src");
    if (source?.startsWith("data:")) return;
    const details = sourceDetails(source);
    if (!details) {
      sequence++;
      active = null;
      hideExternalTranslation();
      updateButton(false, false);
      return;
    }
    const payload = await loadTranslations();
    const entry = payload?.cards?.[details.code];
    if (!entry) {
      sequence++;
      active = null;
      hideExternalTranslation();
      updateButton(false, false);
      return;
    }
    const externalCodes = new Set(payload.externalTranslationCodes || []);
    active = { ...details, entry, external: externalCodes.has(details.code) };
    sequence++;
    if (active.external) {
      hideExternalTranslation();
      renderExternalTranslation(entry);
      updateButton(false, false);
      return;
    }
    hideExternalTranslation();
    updateButton(false, true);
    if (chinese) await showChinese();
  }

  async function localizeThumbnail(thumbnail) {
    if (!thumbnail || thumbnail.dataset.atoClueThumbnail) return;
    const source = thumbnail.getAttribute("src");
    const details = sourceDetails(source);
    if (!details) return;
    const payload = await loadTranslations();
    const entry = payload?.cards?.[details.code];
    if (!entry) return;
    const externalCodes = new Set(payload.externalTranslationCodes || []);
    const titleOnly = externalCodes.has(details.code);
    const localized = await paintSource(source, entry, { titleOnly });
    if (!localized || !thumbnail.isConnected || thumbnail.getAttribute("src") !== source) return;
    thumbnail.dataset.atoClueThumbnail = titleOnly ? "title" : "full";
    thumbnail.dataset.atoClueOriginalSource = source;
    thumbnail.src = localized;
  }

  async function syncThumbnails() {
    const thumbnails = [...(cardTrackBody?.querySelectorAll(".clue-card-open img") || [])];
    for (const thumbnail of thumbnails) {
      await localizeThumbnail(thumbnail);
    }
  }

  function scheduleThumbnailSync() {
    if (!cardTrackBody) return;
    queueMicrotask(syncThumbnails);
  }

  function toggle() {
    if (!active || active.external) return;
    chinese = !chinese;
    writePreference(chinese);
    if (chinese) showChinese();
    else showOriginal();
  }

  function bind() {
    image = document.getElementById("cluePreviewImage");
    button = document.getElementById("cluePreviewTranslation");
    dialog = document.getElementById("cluePreviewDialog");
    cardTrackBody = document.getElementById("cardTrackBody");
    panel = document.getElementById("cluePreviewTranslationPanel");
    panelTitle = document.getElementById("cluePreviewTranslationTitle");
    panelBody = document.getElementById("cluePreviewTranslationBody");
    if (!image || !button || !dialog || !panel || !panelTitle || !panelBody) return;
    hideExternalTranslation();
    updateButton(false, false);
    button.addEventListener("click", toggle);
    new MutationObserver(syncImage).observe(image, {
      attributes: true,
      attributeFilter: ["src"],
    });
    if (cardTrackBody) {
      new MutationObserver(scheduleThumbnailSync).observe(cardTrackBody, {
        childList: true,
        subtree: true,
      });
    }
    scheduleThumbnailSync();
    syncImage();
  }

  root.ATOClueCardLocalization = {
    refresh: syncImage,
    renderFace(source, entry, options) {
      return paintSource(source, entry, options);
    },
    setChinese(value) {
      chinese = Boolean(value);
      writePreference(chinese);
      if (!active || active.external) return;
      if (chinese) showChinese();
      else showOriginal();
    },
    useChinese: () => chinese,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind, { once: true });
  } else {
    bind();
  }
})(window);
