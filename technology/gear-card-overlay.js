(function () {
  'use strict';

  const layoutUrl = new URL('gear_card_layouts.json', document.currentScript.src);
  const preferenceKey = 'ato-gear-card-language';
  const font = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-Hans', { granularity: 'word' }) : null;
  const gearTerms = /((?:强度重投|黑火|火焰|机会|空挡|延伸|拉近|反击|希望|光照|顶推|格挡|援护|起手|鼓舞|担重|移速|超破|神浆耐限|定断检定结果)\s*[+−-]?(?:\d+|[XY])|[+−-]?\d+(?:[＋+−–-]\d+)?(?:\s*(?:枚|颗|只|个|点))?|附加于泰坦面板|受限（[^（）\r\n]+）|负值 *AT *指示物|(?:AI|BP)克制|伊雷姆塔|赫尔墨斯|迈达斯指示物|氧气指示物|以太指示物|神浆指示物|地形板块|踢飞减低|高级愿望躲避|偏斜击|弃置本卡|横置本卡|本卡|横置|指示物|二次机会|完全命中|关键失手|关键机会|强度重投|命中骰|独有|登升|负命)/u;
  const iconTag = /\[\[([a-z,-]+)\|([^\]~]+)(?:~([^\]]+))?\]\]/g;
  const actionIcons = new Set(['fate', 'exhaust', 'discard', 'reaction', 'charge', 'aether', 'oxygen',
    'midas-gain', 'ambrosia-gain', 'pain-gain', 'despair-gain', 'fire', 'move', 'combat']);
  const gearWeight = 500;
  const emphasisWeight = 700;
  const italicTitleWeight = 600;
  const ruleIconPattern = /([\uE000-\uE0FF])/u;
  const gearSizes = [21, 20, 19, 18, 17, 16, 15, 14, 13];
  const gateSizes = [24, 23, 22, ...gearSizes];
  const statGate = /^(?:Danger|Rage|Fate|Ambrosia|Midas|Aether|Pain|Despair|Oxygen)(?: Set)?\s*\d+[+\-−–]/i;
  const stateGate = /^(?:Wishkeen|Wishagog|Any Condition|Negative Condition|Greed-crazed|Covetous|Moiros|Bravery)(?:,|$)/i;
  let layouts;
  let thumbnailObserver;
  const thumbnailImages = new Map();
  const thumbnailSources = new WeakMap();

  function usesChinese() {
    return document.documentElement.dataset.atoLanguage !== 'en';
  }

  function loadLayouts() {
    if (!layouts) {
      layouts = fetch(layoutUrl, { cache: 'no-cache' }).then(response => response.ok ? response.json() : null)
        .then(data => data?.version === 1 ? data.cards : null).catch(() => null);
    }
    return layouts;
  }

  function gearRule(text, emphasis, printedLeader) {
    const tags = [];
    let rest = text.trim();
    const headingMatch = /^[^。！？：\n]{1,14}：(?=［?\[\[)/u.exec(rest);
    let heading = headingMatch?.[0] || '';
    if (heading) rest = rest.slice(heading.length);
    const group = /^［((?:\[\[[a-z,-]+\|[^\]]+\]\][，、\s]*)+)］|^(\[\[[a-z,-]+\|[^\]]+\]\])/u;
    for (;;) {
      if (printedLeader && !heading && rest.startsWith(printedLeader)) {
        heading = printedLeader;
        rest = rest.slice(heading.length);
      }
      const prefix = group.exec(rest);
      if (!prefix) break;
      const matches = [...(prefix[1] || prefix[2]).matchAll(iconTag)];
      if (!prefix[1] && !matches.every(([, keys, label]) =>
        label.startsWith('［') && keys.split(',').every(key => actionIcons.has(key)))) break;
      tags.push(...matches.map(([, keys, label]) => ({ keys: keys.split(','), label: label.replace(/^［|］$/gu, '') })));
      rest = rest.slice(prefix[0].length).replace(/^[：，、\s]+/u, '');
    }
    const actionRun = /(\[\[[a-z,-]+\|［[^\]]+］\]\])+/gu;
    rest = rest.replace(actionRun, run => {
      const actions = [...run.matchAll(iconTag)];
      if (!actions.every(([, keys]) => keys.split(',').every(key => actionIcons.has(key)))) return run;
      return '（' + actions.map(([, , label]) => label.slice(1, -1)).join('、') + '）';
    });
    return { tags, emphasis, heading: heading.replace(iconTag, (_tag, _keys, label) => label),
      effect: rest.replace(iconTag, (_tag, _keys, label) => label.replace(/^［|］$/gu, '')) };
  }

  function gearText(rule, omitted, hasPrintedWound, detachedHeading) {
    const prefix = rule.tags.slice(omitted).map(tag => tag.label).join('、');
    const description = (detachedHeading ? '' : rule.heading) + rule.effect;
    const effect = hasPrintedWound ? description.replace(/^(?:造成损伤时|损伤)\s*：\s*/u, '') : description;
    const runs = [];
    if (prefix) runs.push({ text: prefix + (effect ? '：' : ''), weight: gearWeight });
    return runs.concat(emphasisRuns(effect, rule.emphasis, gearWeight));
  }

  function findEmphasis(text, labels) {
    return labels.flatMap(label => {
      const [phrase, occurrence] = Array.isArray(label) ? label : [label, 0];
      const pattern = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
      const matches = [...text.matchAll(new RegExp(pattern, 'gu'))];
      const match = matches[occurrence];
      return match ? [[match.index, match.index + match[0].length]] : [];
    }).sort((a, b) => a[0] - b[0]);
  }

  function emphasisRuns(text, emphasis = [], weight = gearWeight, italics = []) {
    const spans = findEmphasis(text, emphasis);
    const runs = [];
    let cursor = 0;
    for (const [start, end] of spans) {
      if (start > cursor) runs.push({ text: text.slice(cursor, start), weight });
      if (end > cursor) runs.push({ text: text.slice(Math.max(start, cursor), end), weight: emphasisWeight });
      cursor = Math.max(cursor, end);
    }
    if (cursor < text.length) runs.push({ text: text.slice(cursor), weight });
    if (!italics.length) return runs;
    const italicSpans = findEmphasis(text, italics);
    let start = 0;
    return runs.flatMap(run => {
      const end = start + run.text.length;
      const styled = [];
      let at = start;
      for (const [left, right] of italicSpans) {
        const from = Math.max(at, left);
        const to = Math.min(end, right);
        if (from >= to) continue;
        if (from > at) styled.push({ text: text.slice(at, from), weight: run.weight });
        styled.push({ text: text.slice(from, to), weight: run.weight, italic: true });
        at = to;
      }
      if (at < end) styled.push({ text: text.slice(at, end), weight: run.weight });
      start = end;
      return styled;
    });
  }

  function ruleIconRuns(text, runs, icons, atlas) {
    const glyphs = new Map();
    if (!atlas || !icons?.length) return { runs, glyphs };
    const replacements = icons.flatMap(([phrase, names, occurrence = 0, placement], i) => {
      const boxes = names.split('+').map(name => atlas.sprites[name]);
      let start = text.indexOf(phrase);
      for (let n = 0; n < occurrence && start >= 0; n += 1) start = text.indexOf(phrase, start + phrase.length);
      if (start < 0 || boxes.some(box => !box)) return [];
      const glyph = String.fromCharCode(0xE000 + i);
      glyphs.set(glyph, { boxes, scale: atlas.iconScale ?? .91 });
      const end = start + phrase.length;
      return [{ start: placement === 'after' ? end : start, end, glyph }];
    }).sort((a, b) => a.start - b.start);
    let start = 0;
    return { glyphs, runs: runs.map(run => {
      const end = start + run.text.length;
      let cursor = start;
      let printed = '';
      for (const replacement of replacements) {
        if (replacement.start < cursor || replacement.end > end || replacement.start === start && replacement.end === start) continue;
        printed += text.slice(cursor, replacement.start) + replacement.glyph;
        cursor = replacement.end;
      }
      printed += text.slice(cursor, end);
      start = end;
      return { ...run, text: printed };
    }) };
  }

  function inlinePieces(context, text, size, glyphs) {
    return (glyphs?.size ? text.split(ruleIconPattern) : [text]).filter(Boolean).flatMap(part => {
      const glyph = glyphs?.get(part);
      if (!glyph) return [{ text: part, ...textMetrics(context.measureText(part)) }];
      const { boxes, scale } = glyph;
      return boxes.map(box => {
        const height = size * scale;
        const width = height * box[2] / box[3];
        return { box, height, width, advance: width + size * .13 };
      });
    });
  }

  function textMetrics({ width, actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent }) {
    return { advance: width, ascent, descent };
  }

  function inlineWidth(context, text, size, glyphs) {
    return glyphs?.size
      ? inlinePieces(context, text, size, glyphs).reduce((sum, piece) => sum + piece.advance, 0)
      : context.measureText(text).width;
  }

  function restoreAreas(context, original, protectedAreas) {
    for (const [left, top, right, bottom] of protectedAreas) {
      context.putImageData(original, 0, 0, left, top, right - left, bottom - top);
    }
  }

  function splitRules(rules, layout) {
    const body = [];
    const gates = [];
    const translated = rules.zh.split('\n');
    rules.en.split('\n').forEach((line, n) => {
      const mark = /^\s*\[([^\]]+)\]/.exec(line)?.[1] || '';
      const list = statGate.test(mark) || stateGate.test(mark) ? gates : body;
      if (translated[n]) {
        const continuation = list === gates && layout.gateContinuations?.[gates.length];
        const cut = continuation ? translated[n].indexOf(continuation.marker) : -1;
        const label = layout.ruleEmphasis?.[n] || [];
        const leader = layout.printedLeaders?.[list === body ? 'body' : 'gates']?.[list.length];
        const rule = gearRule(cut < 0 ? translated[n] : translated[n].slice(0, cut), label, leader);
        if (cut >= 0) rule.continuation = gearRule(translated[n].slice(cut), label);
        list.push(rule);
      }
    });
    return { body, gates };
  }

  function tokens(text, protectedTerms) {
    const words = text.split(protectedTerms).flatMap((part, index) => {
      if (!part) return [];
      if (index % 2) return [part];
      return segmenter ? Array.from(segmenter.segment(part), item => item.segment) : Array.from(part);
    });
    const result = [];
    for (const word of words) {
      if (result.length && /^[、。，！？：；）」》］”】]+$/u.test(word)) result[result.length - 1] += word;
      else result.push(word);
    }
    return result;
  }

  function overlayFont(weight, size, italic) {
    return italic
      ? `italic ${weight} ${size}px SimSun, "宋体", "Songti SC", "Noto Serif CJK SC", serif`
      : `${weight} ${size}px ${font}`;
  }

  function styledFont(run, size, flavorItalic) {
    if (run.exchangeEnglish) return `500 ${size}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`;
    const weight = run.italic ? Math.max(run.weight, italicTitleWeight) : run.weight;
    return overlayFont(weight, size, flavorItalic || run.italic);
  }

  function paperColor(bitmap, box, lightInk, exclude, blendSample = false) {
    const data = bitmap.data;
    const pixels = [];
    const [left, top, right, bottom] = box;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(bitmap.height, bottom); y += 3) {
      for (let x = Math.max(0, Math.floor(left)); x < Math.min(bitmap.width, right); x += 3) {
        if (exclude && x >= exclude[0] && x < exclude[2] && y >= exclude[1] && y < exclude[3]) continue;
        const i = (y * bitmap.width + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        pixels.push({ r, g, b, light: .3 * r + .59 * g + .11 * b });
      }
    }
    pixels.sort((a, b) => a.light - b.light);
    if (!blendSample) return pixels[Math.floor((pixels.length - 1) * (lightInk ? .37 : .79))];
    // Printed letters and worn borders can share the brightness of the panel but have a different hue.
    const sample = pixels.slice(Math.floor(pixels.length * .22), Math.ceil(pixels.length * .56));
    if (!sample.length) return null;
    const mean = channel => sample.reduce((sum, pixel) => sum + pixel[channel], 0) / sample.length;
    return { r: mean('r'), g: mean('g'), b: mean('b'), light: mean('light') };
  }

  function gatePaperAt(bitmap, x, y, paper) {
    const { data, width, height } = bitmap;
    const nearby = [];
    for (const dy of [-7, 0, 7]) {
      const row = y + dy;
      if (row < 0 || row >= height) continue;
      for (const dx of [-18, -11, -6, 6, 11, 18]) {
        const column = x + dx;
        if (column < 0 || column >= width) continue;
        const i = (row * width + column) * 4;
        const shift = Math.max(Math.abs(data[i] - paper.r), Math.abs(data[i + 1] - paper.g), Math.abs(data[i + 2] - paper.b));
        if (shift <= 24) nearby.push(i);
      }
    }
    if (!nearby.length) return paper;
    const texture = nearby[((x * 97) ^ (y * 193)) % nearby.length];
    const channel = c => .5 * data[texture + c] + .5 * nearby.reduce((sum, i) => sum + data[i + c], 0) / nearby.length;
    return { r: channel(0), g: channel(1), b: channel(2) };
  }

  function isLightField(bitmap, x, y, light) {
    return [-12, -6, 6, 12].every(offset => {
      const column = Math.min(bitmap.width - 1, Math.max(0, x + offset));
      const at = (y * bitmap.width + column) * 4;
      const nearby = .3 * bitmap.data[at] + .59 * bitmap.data[at + 1] + .11 * bitmap.data[at + 2];
      return Math.abs(light - nearby) < 21;
    });
  }

  function gateLetterEdges(original, pixels, x, y, width, height, paper) {
    const ink = new Uint8Array(width * height);
    for (let row = 0; row < height; row += 1) {
      for (let col = 0; col < width; col += 1) {
        const i = (row * width + col) * 4;
        const light = .3 * pixels[i] + .59 * pixels[i + 1] + .11 * pixels[i + 2];
        if (light - paper.light < 43 || isLightField(original, x + col, y + row, light)) continue;
        for (let cy = Math.max(0, row - 2); cy <= Math.min(height - 1, row + 2); cy += 1) {
          ink.fill(1, cy * width + Math.max(0, col - 2), cy * width + Math.min(width, col + 3));
        }
      }
    }
    return ink;
  }

  function eraseInk(context, original, rect, lightInk, contrastFloor = 19, contrastFade = 27, protectedAreas = [],
    glyph = false, paperSample, warmInk = false, preserveLightFields = false) {
    const [left, top, end, base] = rect;
    const paper = paperSample ? paperColor(original, paperSample, lightInk) : glyph
      ? paperColor(original, [left - 11, top + 4, end + 11, base - 4], lightInk, rect)
      : paperColor(original, rect, lightInk, undefined, preserveLightFields);
    if (!paper) return;
    const [x, y, right, bottom] = rect.map(Math.round);
    const width = right - x;
    const height = bottom - y;
    if (width < 1 || height < 1) return;
    const image = context.getImageData(x, y, width, height);
    const coloredPanel = preserveLightFields && Math.max(paper.r, paper.g, paper.b) - Math.min(paper.r, paper.g, paper.b) > 28;
    const letterEdges = coloredPanel && gateLetterEdges(original, image.data, x, y, width, height, paper);
    for (let i = 0; i < image.data.length; i += 4) {
      const px = x + (i / 4) % width;
      const py = y + Math.floor(i / 4 / width);
      if (coloredPanel && width > original.width * .85 && (px < 14 || px >= original.width - 16)) continue;
      if (protectedAreas.length) {
        if (protectedAreas.some(([left, top, right, bottom]) => px >= left && px < right && py >= top && py < bottom)) continue;
      }
      const light = .3 * image.data[i] + .59 * image.data[i + 1] + .11 * image.data[i + 2];
      let contrast = glyph
        ? Math.max(Math.abs(light - paper.light), Math.abs(image.data[i] - paper.r),
          Math.abs(image.data[i + 1] - paper.g), Math.abs(image.data[i + 2] - paper.b))
        : lightInk ? light - paper.light : paper.light - light;
      if (warmInk) {
        const warmContrast = image.data[i] - image.data[i + 1] - (paper.r - paper.g);
        contrast = Math.max(contrast, Math.min(image.data[i] - paper.r, warmContrast));
      }
      const opacity = letterEdges && letterEdges[i / 4] ? 1 : Math.max(0, Math.min(1, (contrast - contrastFloor) / contrastFade));
      if (!opacity) continue;
      if (preserveLightFields && light - paper.light > 35 && isLightField(original, px, py, light)) continue;
      const background = coloredPanel ? gatePaperAt(original, px, py, paper) : paper;
      const grain = coloredPanel ? 0 : ((i >> 2) % 7 - 3) * .9;
      image.data[i] += (background.r + grain - image.data[i]) * opacity;
      image.data[i + 1] += (background.g + grain - image.data[i + 1]) * opacity;
      image.data[i + 2] += (background.b + grain - image.data[i + 2]) * opacity;
    }
    context.putImageData(image, x, y);
  }

  function eraseInkAcrossShade(context, original, rect, protectedAreas) {
    const [left, top, right, bottom] = rect;
    const image = context.getImageData(left, top, right - left, bottom - top);
    // Sample above and below the letters at each column to keep the original shading.
    for (let x = left; x < right; x += 1) {
      const before = paperColor(original, [x - 2, top - 5, x + 3, top], false);
      const after = paperColor(original, [x - 2, bottom, x + 3, bottom + 5], false);
      if (!before || !after) continue;
      for (let y = top; y < bottom; y += 1) {
        if (protectedAreas.some(([l, t, r, b]) => x >= l && x < r && y >= t && y < b)) continue;
        const i = ((y - top) * image.width + x - left) * 4;
        const blend = (y - top + .5) / image.height;
        const light = .3 * image.data[i] + .59 * image.data[i + 1] + .11 * image.data[i + 2];
        const opacity = Math.max(0, Math.min(1, (before.light * (1 - blend) + after.light * blend - light - 6) / 12));
        image.data[i] += ((1 - blend) * before.r + blend * after.r - image.data[i]) * opacity;
        image.data[i + 1] += ((1 - blend) * before.g + blend * after.g - image.data[i + 1]) * opacity;
        image.data[i + 2] += ((1 - blend) * before.b + blend * after.b - image.data[i + 2]) * opacity;
      }
    }
    context.putImageData(image, left, top);
  }

  function paintText(context, original, text, box, masks, maxSize, minSize, lightInk = false, weight = 500, erase = [],
    protectedAreas = [], italic = false, layout = {}) {
    if (!text || !masks.length) return false;
    const placement = layout.exchange
      ? fitExchange(context, box, maxSize, minSize, weight, layout)
      : fitBody(context, text, box, maxSize, minSize, weight, italic, layout);
    if (!placement) return false;
    const [contrastFloor, contrastFade] = erase;
    for (const rect of masks) {
      eraseInk(context, original, rect, lightInk, contrastFloor, contrastFade, protectedAreas, false, null, lightInk && !italic);
    }
    context.fillStyle = lightInk ? '#fff7dc' : '#27231c';
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
    const top = layout.alignTop ? box[1] : (box[1] + box[3] - placement.height) / 2;
    for (const [index, line] of placement.lines.entries()) {
      paintStyledLine(context, { ...line, y: line.y ?? top + (index + .5) * placement.leading }, line.size ?? placement.size, italic,
        placement.glyphs, layout.atlas?.image);
    }
    return true;
  }

  function bounds(boxes) {
    return [
      Math.min(...boxes.map(box => box[0])), Math.min(...boxes.map(box => box[1])),
      Math.max(...boxes.map(box => box[2])), Math.max(...boxes.map(box => box[3])),
    ];
  }

  function makeGearSections(face, layout) {
    const { body, gates } = splitRules(face.rules, layout);
    body.splice(0, layout.bodyGraphics || 0);
    const sections = [];
    let maskAt = 0;
    let ruleAt = 0;
    const chunks = layout.bodyGroups?.map(count => [1, count]) || layout.ruleChunks || [[body.length, layout.body.length]];
    for (const [index, [ruleCount, maskCount]] of chunks.entries()) {
      const masks = layout.body.slice(maskAt, maskAt + maskCount);
      const rules = body.slice(ruleAt, ruleAt + ruleCount);
      if (rules.length && masks.length) {
        const annotation = layout.artNotes?.[index];
        sections.push({ rules, masks, box: annotation?.box || bounds(masks), annotation,
          inline: layout.nativeInlines?.body?.[index], anchors: layout.ruleAnchors?.body?.[index] || [],
          original: layout.originalBody?.includes(index), wound: layout.wound?.body?.[index],
          alignLeft: layout.bodyAlign === 'left', printedCost: layout.printedCosts?.body?.[index] });
      }
      ruleAt += ruleCount;
      maskAt += maskCount;
    }
    layout.gates.forEach((box, index) => {
      const rules = index === layout.gates.length - 1 ? gates.slice(index) : gates.slice(index, index + 1);
      const protection = layout.iconGuards?.gates?.[index];
      if (!rules.length) return;
      const continuation = rules[0].continuation && layout.gateContinuations[index];
      sections.push({ rules, masks: layout.gateMasks?.[index] || [box], box: continuation?.first || box,
        guards: protection?.rects || [],
        original: protection?.original, light: true,
        anchors: layout.ruleAnchors?.gates?.[index] || [], wound: layout.wound?.gates?.[index],
        printedCost: layout.printedCosts?.gates?.[index], inline: layout.nativeInlines?.gates?.[index] });
      if (continuation) sections.push({ rules: [rules[0].continuation], masks: [], box: continuation.next,
        guards: [], anchors: [], light: true, printedCost: continuation.rects, inline: continuation.inline,
        belowCost: continuation.belowCost });
    });
    const bodySections = sections.filter(section => !section.light);
    bodySections.forEach(section => { section.guards = []; });
    for (const guard of (layout.iconGuards?.body || []).flatMap(group => group?.rects || [])) {
      const [left, top, right, bottom] = guard;
      const center = (top + bottom) / 2;
      const distance = ([x1, y1, x2, y2]) => .4 * Math.max(0, x1 - right, left - x2) +
        4 * Math.max(0, y1 - center, center - y2) + .5 * Math.abs(center - (y1 + y2) / 2);
      const closest = bodySections.map(section => {
        const [x, y] = section.anchors[0] || [];
        const offset = x - right;
        const prefix = section.rules[0].tags.length && Math.abs(y - center) <= 11 && offset >= -4 && offset < 70;
        return { section, gap: prefix ? -80 + offset : Math.min(...section.masks.map(distance)) };
      })
        .sort((a, b) => a.gap - b.gap)[0];
      if (closest) closest.section.guards.push(guard);
    }
    return sections;
  }

  function gearIconOptions(section) {
    const first = section.rules[0];
    if (section.annotation) {
      const guards = section.printedCost || [];
      return [{ guards, omitted: guards.length ? first.tags.length : 0 }];
    }
    const badge = section.light && first.tags.length ? section.guards.find(rect => rect[2] - rect[0] >= 85) : null;
    if (section.wound) {
      return [{ guards: section.guards, omitted: first.tags.length, badge, prefix: section.wound.label }];
    }
    const [left, top, right] = section.box;
    const underBadge = Boolean(badge && (badge[1] < top - 10 ||
      (badge[0] > left + (right - left) * .2 && badge[2] < right - (right - left) * .19 && badge[1] < top + 12)));
    const tags = first.tags.slice(badge ? 1 : 0);
    const actionCount = tags.reduce((sum, tag) => sum + tag.keys.length, 0);
    const firstLine = section.anchors[0];
    // A cost stays only when the scan has the complete group before the first words of the effect.
    const costs = section.guards.filter(rect => rect !== badge && (rect[2] - rect[0] < 85 ||
      (!section.light && actionCount > 1 && rect[2] - rect[0] <= actionCount * 42)) &&
      firstLine && Math.abs((rect[1] + rect[3]) / 2 - firstLine[1]) <= 14 && rect[2] <= firstLine[0] + 5)
      .sort((a, b) => a[0] - b[0]);
    const mapped = costs.length === actionCount || (costs.length === 1 && costs[0][2] - costs[0][0] >= 29 * actionCount);
    const matches = actionCount && mapped && tags.every(tag => tag.keys.every(key => actionIcons.has(key))) &&
      firstLine[0] - costs.at(-1)[2] < 46 && costs.every((rect, i) => !i || rect[0] - costs[i - 1][2] < 16);
    const base = { guards: badge ? [badge] : [], omitted: badge ? 1 : 0, cap: underBadge ? badge : null,
      badge: badge && !underBadge ? badge : null };
    if (section.inline) {
      const rects = section.inline.rects;
      const actionCosts = section.printedCost || [];
      return [{ ...base, guards: [...base.guards, ...actionCosts, ...rects], prefix: bounds(rects),
        omitted: actionCosts.length ? first.tags.length : base.omitted }];
    }
    if (section.printedCost?.length) {
      return [{ ...base, guards: [...base.guards, ...section.printedCost],
        omitted: first.tags.length, prefix: bounds(section.printedCost) }];
    }
    return matches ? [{ ...base, guards: [...base.guards, ...costs], omitted: first.tags.length, prefix: bounds(costs) }, base] : [base];
  }

  function styledWords(runs, protectedTerms) {
    let index = 0;
    let offset = 0;
    return tokens(runs.map(run => run.text).join(''), protectedTerms).map(word => {
      let remaining = word.length;
      const parts = [];
      while (remaining > 0) {
        const run = runs[index];
        const length = Math.min(remaining, run.text.length - offset);
        parts.push({ ...run, text: run.text.slice(offset, offset + length) });
        remaining -= length;
        offset += length;
        if (offset === run.text.length) {
          index += 1;
          offset = 0;
        }
      }
      return parts;
    });
  }

  function sameStyle(a, b) {
    return a?.weight === b.weight && a?.italic === b.italic;
  }

  function balanceStyledLines(context, textRuns, slots, size, protectedTerms = gearTerms, italic = false, body = false, glyphs) {
    const groups = [];
    for (const run of textRuns) {
      if (sameStyle(groups.at(-1), run)) groups.at(-1).text += run.text;
      else groups.push({ ...run });
    }
    const words = body ? styledWords(groups, protectedTerms) : groups.flatMap(run => {
      const pieces = run.weight === emphasisWeight && run.text.length <= 12 ? [run.text] : tokens(run.text, protectedTerms);
      return pieces.map(text => [{ text, weight: run.weight }]);
    });
    const widths = new Map();
    function measure(text, run) {
      const font = styledFont(run, size, italic);
      const key = font + ' ' + text;
      if (!widths.has(key)) {
        context.font = font;
        widths.set(key, inlineWidth(context, text, size, glyphs));
      }
      return widths.get(key);
    }
    const memo = new Map();
    function place(lineIndex, start) {
      if (lineIndex === slots.length) return start === words.length ? { score: 0, lines: [] } : null;
      const key = lineIndex * (words.length + 1) + start;
      if (memo.has(key)) return memo.get(key);
      const slot = slots[lineIndex];
      let line = '';
      const runs = [];
      let completedWidth = 0;
      let best = null;
      for (let end = start; end < words.length; end += 1) {
        for (const word of words[end]) {
          const text = line ? word.text : word.text.trimStart();
          if (!text) continue;
          const previous = runs.at(-1);
          if (sameStyle(previous, word)) previous.text += text;
          else {
            if (previous) completedWidth += measure(previous.text, previous);
            runs.push({ ...word, text });
          }
          line += text;
        }
        const printed = line.trimEnd();
        if (!printed || /^[、。，！？：；）」》］”】]/u.test(printed) || /[（「《［“【]$/u.test(printed)) continue;
        const lastRun = runs.at(-1);
        const width = completedWidth + measure(lastRun.text.trimEnd(), lastRun);
        const capacity = slot.right - slot.left;
        if (width > capacity) break;
        if (body && slots.length > 1 && printed.replace(/[\p{P}\p{Z}]/gu, '').length < 4) continue;
        const remainder = place(lineIndex + 1, end + 1);
        if (!remainder) continue;
        const last = lineIndex === slots.length - 1;
        const punctuation = /[。，！？；]$/u.test(printed);
        const weakEnd = /[的和或与为每、]$/u.test(printed) || (body && /(?:以使|使|可使|向|将|从|把)$/u.test(printed));
        const raggedness = 1 - width / capacity;
        const shortTail = slots.length > 1 && last && Array.from(printed).length <= 4;
        const shortHead = !last && /：$/u.test(printed) && width < capacity * .4;
        const score = remainder.score + raggedness ** 2 + (last ? 0 : punctuation ? -.1 : weakEnd ? .25 : .04) +
          (shortTail || shortHead ? 1.6 : 0);
        if (!best || score < best.score) {
          const styled = runs.map((run, i) => ({ ...run, text: i === runs.length - 1 ? run.text.trimEnd() : run.text }));
          best = { score, lines: [{ ...slot, runs: styled, width }, ...remainder.lines] };
        }
      }
      memo.set(key, best);
      return best;
    }
    return place(0, 0);
  }

  function fitBody(context, text, box, maxSize, minSize, weight, italic, layout) {
    const paragraphs = [[]];
    const emphasized = emphasisRuns(text, layout.emphasis, weight, layout.italics);
    const { runs: styled, glyphs } = ruleIconRuns(text, emphasized, layout.icons, layout.atlas);
    for (const run of styled) {
      run.text.split('\n').forEach((part, index) => {
        if (index) paragraphs.push([]);
        if (part) paragraphs.at(-1).push({ ...run, text: part });
      });
    }
    const blocks = paragraphs.filter(runs => runs.some(run => run.text.trim()));
    const slot = { left: box[0] + 4, right: box[2] - 4 };
    const capacity = slot.right - slot.left;
    let best = null;
    for (let size = maxSize; size >= minSize && (!best || size > best.score); size -= 1) {
      const leading = size + 3;
      const available = Math.floor((box[3] - box[1]) / leading);
      if (available < blocks.length) continue;
      const lines = [];
      for (const [index, runs] of blocks.entries()) {
        const trade = runs.some(run => /[↔→]/u.test(run.text));
        const remaining = available - lines.length - (blocks.length - index - 1);
        const limit = trade ? Math.min(remaining, 1) : remaining;
        const width = runs.reduce((total, run) => {
          context.font = styledFont(run, size, italic);
          return total + inlineWidth(context, run.text, size, glyphs);
        }, 0);
        let placement;
        for (let count = Math.max(1, Math.floor(width / capacity)); count <= limit; count += 1) {
          const slots = Array(count).fill(slot);
          if (layout.firstLineLeft) {
            for (let line = 0; line < count; line += 1) {
              const top = box[1] + (lines.length + line) * leading;
              if (top < layout.firstLineGuardBottom) {
                slots[line] = { ...slot, left: Math.max(slot.left, layout.firstLineLeft) };
              }
            }
          }
          placement = balanceStyledLines(context, runs, slots, size, layout.protectedTerms, italic, true, glyphs);
          if (placement) break;
        }
        if (!placement) break;
        const placedLines = layout.alignLeft ? placement.lines.map(line => ({ ...line, flush: true })) : placement.lines;
        lines.push(...placedLines);
        if (index === blocks.length - 1) {
          const score = size - maxSize * .10 * Math.log2(lines.length / blocks.length);
          if (!best || score > best.score) best = { size, leading, height: leading * lines.length, lines, score, glyphs };
        }
      }
    }
    return best;
  }

  function fitExchange(context, box, maxSize, minSize, weight, layout) {
    const { intro, rows } = layout.exchange;
    const columns = layout.exchangeColumns || [{ rows, box }];
    const slot = { left: box[0] + 4, right: box[2] - 4 };
    const available = box[3] - box[1];
    const chinese = { weight };
    const english = { weight: 500, exchangeEnglish: true };
    function fits(language, style, size) {
      context.font = styledFont(style, size, false);
      return columns.every(column => column.rows.every(row =>
        context.measureText(row[language]).width <= column.box[2] - column.box[0] - 8));
    }
    function tradeLine(text, style, size, y) {
      context.font = styledFont(style, size, false);
      return { ...slot, runs: [{ ...style, text }], width: context.measureText(text).width, size, y };
    }
    for (let size = maxSize; size >= minSize; size -= 1) {
      if (!fits('zh', chinese, size)) continue;
      for (let englishSize = Math.round(size * .78); englishSize >= Math.max(12, Math.floor(size * .65)); englishSize -= 1) {
        const pairHeight = size + englishSize + 5;
        if (columns.some(column => column.rows.length * pairHeight > column.box[3] - column.box[1]) ||
            !fits('en', english, englishSize)) continue;
        const exchangesHeight = rows.length * pairHeight;
        const introGap = intro ? 5 : 0;
        const introBox = [box[0], box[1], box[2], box[3] - exchangesHeight - introGap];
        const body = intro ? fitBody(context, intro, introBox, size, size, weight, false, layout) : null;
        if (intro && !body) continue;
        const height = (body?.height || 0) + exchangesHeight + introGap;
        const top = box[1] + (layout.alignTop ? 0 : (available - height) / 2);
        const lines = body?.lines.map((line, index) => ({ ...line, size: body.size, y: top + (index + .5) * body.leading })) || [];
        const firstTrade = top + (body?.height || 0) + introGap;
        rows.forEach(({ zh, en }, index) => {
          const y = firstTrade + index * pairHeight;
          lines.push(tradeLine(zh, chinese, size, y + size / 2),
            tradeLine(en, english, englishSize, y + size + 1 + englishSize / 2));
        });
        return { lines, height, glyphs: body?.glyphs };
      }
    }
    return null;
  }

  function lineClearsScan(context, line, size, obstacles) {
    const nearby = obstacles.filter(([, top, , bottom]) => line.y + size * .65 > top && line.y - size * .65 < bottom);
    if (!nearby.length) return true;
    const origin = line.flush ? line.left : (line.left + line.right - line.width) / 2;
    let x = origin;
    let ascent = 0;
    let descent = 0;
    const ink = line.runs.map(run => {
      context.font = overlayFont(run.weight, size);
      const metrics = context.measureText(run.text);
      const span = { x, metrics };
      x += metrics.width;
      ascent = Math.max(ascent, metrics.actualBoundingBoxAscent);
      descent = Math.max(descent, metrics.actualBoundingBoxDescent);
      return span;
    });
    const baseline = line.y + (ascent - descent) / 2;
    return ink.every(({ x, metrics }) => !nearby.some(([left, top, right, bottom]) =>
      x + metrics.actualBoundingBoxRight > left && x - metrics.actualBoundingBoxLeft < right &&
      baseline + metrics.actualBoundingBoxDescent > top && baseline - metrics.actualBoundingBoxAscent < bottom));
  }

  function clearSlot(slot, size, obstacles) {
    let spaces = [[slot.left, slot.right]];
    for (const [left, top, right, bottom] of obstacles) {
      if (slot.y + size * .52 <= top || slot.y - size * .52 >= bottom) continue;
      spaces = spaces.flatMap(([start, end]) => {
        if (end <= left || start >= right) return [[start, end]];
        return [[start, left - 3], [right + 3, end]].filter(([l, r]) => r > l);
      });
    }
    const [left, right] = spaces.sort(([a, b], [x, y]) => (y - x) - (b - a))[0] || [slot.left, slot.left];
    return { ...slot, left, right };
  }

  function planGearSection(context, section, size, obstacles) {
    if (section.original) return { lines: [], guards: section.guards, original: true };
    const [left, maskTop, right, bottom] = section.box;
    const leading = size + 5;
    for (const option of gearIconOptions(section)) {
      let [first, ...remaining] = section.rules;
      if (section.inline) {
        const description = first.heading + first.effect;
        const match = description.indexOf(section.inline.match);
        if (match === -1) return null;
        first = { ...first, heading: description.slice(0, match),
          effect: description.slice(match + section.inline.match.length) };
      }
      const headingRuns = emphasisRuns(first.heading, first.emphasis);
      const headingWidth = headingRuns.reduce((width, run) => {
        context.font = overlayFont(run.weight, size);
        return width + context.measureText(run.text).width;
      }, 0);
      const headingLeft = option.prefix?.[0] - 7 - headingWidth;
      const detachedHeading = Boolean(first.heading && headingLeft >= left + 4);
      if (section.inline && first.heading && !detachedHeading) continue;
      let join;
      if (section.inline?.join) {
        const [previous, following] = section.inline.rects;
        context.font = overlayFont(gearWeight, size);
        const width = context.measureText(section.inline.join).width;
        if (width + 4 > following[0] - previous[2]) continue;
        join = { left: (previous[2] + following[0] - width) / 2, flush: true,
          runs: [{ text: section.inline.join, weight: gearWeight }] };
      }
      const text = [first, ...remaining].flatMap((rule, index) =>
        !index && detachedHeading && option.omitted && rule.effect === '。' ? [] :
          gearText(rule, index ? 0 : option.omitted, !index && Boolean(section.wound), !index && detachedHeading));
      if (!text.length && !detachedHeading && !join) return { lines: [], guards: option.guards };
      const top = Math.max(maskTop, (option.cap?.[3] || 0) - 1);
      const firstY = top + size / 2;
      const lastY = bottom - size / 2;
      const maxLines = Math.max(1, Math.floor((lastY - firstY + 2) / leading) + 1);
      let best = null;
      for (let count = 1; count <= maxLines; count += 1) {
        const totalGap = (count - 1) * leading;
        const icon = !section.belowCost && (option.prefix || (count === 1 && option.badge));
        const iconY = icon && (icon[1] + icon[3]) / 2;
        const ideal = iconY ? Math.max(firstY, Math.min(iconY, lastY - totalGap)) : (top + bottom - totalGap) / 2;
        const positions = new Set([ideal, ...[-4, 4, -8, 8, -12, 12].map(offset =>
          Math.max(firstY, Math.min(lastY - totalGap, ideal + offset)))]);
        for (const topLine of positions) {
          if (option.prefix && !section.belowCost && Math.abs(iconY - topLine) > size * .62) continue;
          const slots = Array.from({ length: count }, (_, index) => {
            const y = topLine + index * leading;
            const matching = option.guards.filter(guard => guard !== option.cap &&
              (guard === option.badge || index === 0
                ? guard[1] < y + size * .55 && guard[3] > y - size * .55
                : guard[1] + 3 < y + size * .48 && guard[3] - 3 > y - size * .48));
            const aligned = option.badge ? [...matching, option.badge] : matching;
            let start = Math.max(left + 4, ...aligned.map(guard => guard[2] + 8));
            if (option.badge) {
              const inset = right - option.badge[2] >= 170 ? 22 : 13;
              const badgeStart = option.badge[2] + inset;
              const sourceStart = section.anchors[0]?.[0];
              const alignedStart = sourceStart >= badgeStart && sourceStart <= badgeStart + 14 ? sourceStart : badgeStart;
              start = Math.max(start, alignedStart);
            }
            if (section.wound && index === 0) start = Math.max(start, section.wound.label[2] + 8);
            return { left: start, right: right - 4, y, flush: Boolean(aligned.length || section.wound || section.alignLeft) };
          });
          let placement = text.length ? balanceStyledLines(context, text, slots, size) : { score: 0, lines: [] };
          const display = line => lineClearsScan(context, line, size, obstacles);
          if (placement && !placement.lines.every(display)) {
            placement = balanceStyledLines(context, text, slots.map(slot => clearSlot(slot, size, obstacles)), size);
          }
          if (detachedHeading && text.length && count > 1 && slots[0].right - slots[0].left < size * 6) {
            const gap = Math.max(0, option.prefix[3] + size / 2 - slots[1].y);
            const belowLeft = option.badge ? Math.max(left + 4, option.badge[2] + 18) : left + 4;
            const belowSlots = slots.slice(1).map(slot => ({ ...slot, left: belowLeft, y: slot.y + gap }));
            const below = belowSlots.at(-1).y <= lastY ? balanceStyledLines(context, text, belowSlots, size) : null;
            if (below && below.lines.every(display) && (!placement || below.score + .15 < placement.score)) placement = below;
          }
          if (placement) {
            const firstLine = placement.lines[0];
            const separation = section.light && option.cap && option.prefix && firstLine
              ? Math.max(0, firstLine.left - (option.prefix[2] + 8)) : 0;
            const score = placement.score + (count - 1) * .75 + Math.abs(topLine - ideal) * .025 + separation / 65;
            if (detachedHeading) placement.lines.unshift({ left: headingLeft, y: topLine, flush: true, runs: headingRuns });
            if (join) placement.lines.push({ ...join, y: topLine });
            if (!placement.lines.every(display)) continue;
            if (!best || score < best.score) best = { score, size, lines: placement.lines, guards: option.guards };
            if (topLine === ideal && separation <= 8) break;
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  function planGearSections(context, sections, sizes, obstacles) {
    let plans;
    for (const size of sizes) {
      plans = sections.map(section => planGearSection(context, section, size, obstacles));
      if (plans.every(Boolean)) break;
    }
    return plans;
  }

  function paintStyledLine(context, line, size, italic = false, glyphs, atlasImage) {
    let ascent = 0;
    let descent = 0;
    const measured = line.runs.flatMap(run => {
      const font = styledFont(run, size, italic);
      context.font = font;
      return inlinePieces(context, run.text, size, glyphs).map(piece => {
        ascent = Math.max(ascent, piece.ascent ?? 0);
        descent = Math.max(descent, piece.descent ?? 0);
        return { ...piece, font };
      });
    });
    const baseline = line.y + (ascent - descent) / 2;
    let x = line.flush ? line.left : (line.left + line.right - line.width) / 2;
    for (const piece of measured) {
      if (piece.box) {
        context.drawImage(atlasImage, ...piece.box, x + (piece.advance - piece.width) / 2,
          line.y - piece.height / 2, piece.width, piece.height);
      } else {
        context.font = piece.font;
        context.fillText(piece.text, x, baseline);
      }
      x += piece.advance;
    }
  }

  function paintTitle(context, original, title, { title: titleBox, titleInkTop, titleCenter, maxScale = 482, alignBottom = true }) {
    const [left, top, right] = titleBox;
    const shortSide = Math.min(original.width, original.height, maxScale);
    const center = titleCenter ?? (left + right) / 2;
    const halfWidth = Math.max((right - left) / 2, shortSide * .29);
    const preferredSize = Math.round(shortSide * .042);
    const bottom = (titleInkTop ?? top) - (alignBottom ? 2 : 3);
    const box = [Math.max(5, center - halfWidth), Math.max(3, bottom - preferredSize - 6),
      Math.min(original.width - 5, center + halfWidth), bottom];
    return paintCaption(context, original, title, box, preferredSize, 700, center, alignBottom);
  }

  function paintCaption(context, original, title, box, preferredSize, weight = 600, center = (box[0] + box[2]) / 2,
    alignBottom = false) {
    let size = Math.min(preferredSize, box[3] - box[1] - 1);
    context.save();
    while (size >= 9) {
      context.font = overlayFont(weight, size);
      if (context.measureText(title).width <= box[2] - box[0] - 7) break;
      size -= 1;
    }
    if (size < 9) {
      context.restore();
      return false;
    }
    const lightPaper = (paperColor(original, box, false)?.light ?? 230) >= 140;
    context.beginPath();
    context.rect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
    context.clip();
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.strokeStyle = lightPaper ? '#faf3df' : '#352d25';
    context.fillStyle = lightPaper ? '#27231c' : '#fff7dd';
    context.lineJoin = 'round';
    context.lineWidth = 2;
    const y = alignBottom ? box[3] - 1 - context.measureText(title).actualBoundingBoxDescent : (box[1] + box[3]) / 2;
    context.strokeText(title, center, y);
    context.fillText(title, center, y);
    context.restore();
    return true;
  }

  function paint(canvas, image, face, layout) {
    if (!layout || !face?.rules || !image.naturalWidth) return null;
    const [width, height] = layout.size;
    if (Math.abs(image.naturalWidth / image.naturalHeight / (width / height) - 1) > .025) return null;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    // Read each scan on a fresh surface so flipping uses the same color conversion as the original view.
    const scan = document.createElement('canvas');
    scan.width = width;
    scan.height = height;
    const source = scan.getContext('2d', { willReadFrequently: true });
    source.drawImage(image, 0, 0, width, height);
    const original = source.getImageData(0, 0, width, height);
    context.putImageData(original, 0, 0);
    const sections = makeGearSections(face, layout);
    const illustration = layout.artGuards || [];
    const obstacles = [...illustration, ...sections.flatMap(section => [
      ...gearIconOptions(section)[0].guards, ...(section.annotation?.source || []),
      ...(section.wound ? [section.wound.label] : []), ...(section.original ? section.masks : []),
    ])];
    const plans = [
      ...planGearSections(context, sections.filter(section => !section.light), gearSizes, obstacles),
      ...planGearSections(context, sections.filter(section => section.light), gateSizes, obstacles),
    ];
    // Plan the whole face before erasing any English ink.
    const glyphs = plans.flatMap(plan => plan?.guards || []);
    const originalPanels = sections.flatMap((section, index) => plans[index]?.original ? section.masks : []);
    const artworkText = sections.flatMap(section => section.annotation?.source || []);
    const woundLabels = sections.flatMap((section, index) => section.wound && plans[index] ? [section.wound.label] : []);
    const passthrough = [...glyphs, ...originalPanels, ...woundLabels, ...artworkText, ...illustration];
    const protectedAreas = [...passthrough, layout.title];
    for (const rect of layout.ruleErasures?.gates || []) {
      eraseInk(context, original, rect, true, 8, 17, protectedAreas);
    }
    for (const rect of layout.ruleInk || []) {
      eraseInk(context, original, rect, false, 7, 17, protectedAreas);
    }
    for (const rect of layout.shadedInk || []) {
      eraseInkAcrossShade(context, original, rect, protectedAreas);
    }
    sections.forEach((section, index) => {
      if (!plans[index] || plans[index].original) return;
      if (section.light || !layout.ruleInk?.length) {
        for (const mask of section.masks) {
          eraseInk(context, original, mask, section.light, section.light ? 9 : 13, 22,
            protectedAreas, false, null, false, section.light);
        }
      }
      for (const guard of section.guards) {
        if (!glyphs.includes(guard)) eraseInk(context, original, guard, section.light, 12, 19, protectedAreas, true);
      }
      if (section.wound) {
        const { ink, paper } = section.wound;
        eraseInk(context, original, ink, section.light, 7, 14, protectedAreas, Boolean(paper), paper);
      }
    });
    for (const [ink, paper] of layout.gateInk || []) {
      eraseInk(context, original, ink, true, 8, 12, protectedAreas, true, paper);
    }
    context.textBaseline = 'alphabetic';
    context.textAlign = 'left';
    sections.forEach((section, index) => {
      context.fillStyle = section.light ? '#fff7dc' : '#27231c';
      const plan = plans[index];
      for (const line of plan?.lines || []) paintStyledLine(context, line, plan.size);
    });
    restoreAreas(context, original, passthrough);
    const title = paintTitle(context, original, face.title.zh, layout);
    return title || plans.some(Boolean) ? { complete: title && plans.every(Boolean), glyphs: glyphs.length } : null;
  }

  async function localizeThumbnail(image, card) {
    const source = image.src;
    try {
      const layout = (await loadLayouts())?.[image.dataset.gearThumbnail]?.front;
      if (!layout || !image.isConnected || !usesChinese()) return;
      if (!thumbnailImages.has(source)) await image.decode();
      if (!image.isConnected || !usesChinese() || image.src !== source) return;

      let preview = thumbnailImages.get(source);
      if (!preview) {
        const full = document.createElement('canvas');
        if (!paint(full, image, card, layout)) return;
        const thumbnail = document.createElement('canvas');
        const scale = Math.min(1, 320 / full.width);
        thumbnail.width = Math.round(full.width * scale);
        thumbnail.height = Math.round(full.height * scale);
        const context = thumbnail.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(full, 0, 0, thumbnail.width, thumbnail.height);
        preview = thumbnail.toDataURL('image/webp', .89);
        thumbnailImages.set(source, preview);
      }
      thumbnailSources.set(image, source);
      image.src = preview;
    } catch { /* Keep the original thumbnail if it cannot be rendered. */ }
  }

  function mountThumbnails(root, cards) {
    thumbnailObserver?.disconnect();
    const images = root.querySelectorAll('img[data-gear-thumbnail]');
    if (!images.length) return;
    if (!usesChinese()) {
      for (const image of images) {
        if (!thumbnailSources.has(image)) continue;
        image.src = thumbnailSources.get(image);
        thumbnailSources.delete(image);
      }
      return;
    }

    const localize = image => {
      if (image.isConnected && !thumbnailSources.has(image)) {
        void localizeThumbnail(image, cards[image.dataset.gearThumbnail]);
      }
    };
    if (typeof IntersectionObserver !== 'function') {
      images.forEach(localize);
      return;
    }
    thumbnailObserver = new IntersectionObserver((entries, observer) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        localize(target);
      }
    }, { rootMargin: '100px' });
    images.forEach(image => {
      if (thumbnailSources.has(image)) return;
      if (thumbnailImages.has(image.src)) localize(image);
      else thumbnailObserver.observe(image);
    });
  }

  async function mount(dialog, id, card, backSrc) {
    const wrapper = dialog.querySelector('.gear-face-stage');
    if (!wrapper) return;
    const original = wrapper.querySelector('img');
    const canvas = wrapper.querySelector('canvas');
    const language = dialog.querySelector('[data-gear-face-language]');
    const flip = dialog.querySelector('[data-gear-face-flip]');
    let side = 'front';
    let back;
    let generation = 0;
    let chinese = usesChinese();
    try {
      const saved = localStorage.getItem(preferenceKey);
      if (saved === 'zh' || saved === 'en') chinese = saved === 'zh';
    } catch { /* Browser privacy settings can disable persistence. */ }

    const mapping = (await loadLayouts())?.[id];
    if (!dialog.isConnected) return;
    if (backSrc && card.reverse) {
      back = new Image();
      back.src = backSrc;
      try { await back.decode(); }
      catch { back = null; }
    }
    if (!dialog.isConnected || (!mapping && !back)) return;

    async function refresh() {
      const request = ++generation;
      const source = side === 'front' ? original : back;
      const face = side === 'front' ? card : card.reverse;
      if (!source) return;
      try { if (!source.complete || !source.naturalWidth) await source.decode(); }
      catch { return; }
      if (request !== generation || !dialog.isConnected) return;
      const backView = side === 'back';
      original.hidden = backView;
      if (back) back.hidden = !backView;
      let painted = null;
      try { if (chinese) painted = paint(canvas, source, face, mapping?.[side]); }
      catch { /* Keep the original scan if it cannot be rendered. */ }
      canvas.hidden = !painted;
      if (painted) source.setAttribute('aria-hidden', 'true');
      else source.removeAttribute('aria-hidden');
      if (painted) {
        canvas.setAttribute('aria-label', face.title.zh);
        canvas.dataset.gearOverlay = painted.complete ? 'complete' : 'partial';
        canvas.dataset.gearIconsPreserved = String(painted.glyphs);
      } else {
        delete canvas.dataset.gearOverlay;
        delete canvas.dataset.gearIconsPreserved;
      }
      language.hidden = !mapping?.[side];
      language.textContent = painted ? '原图' : '中文卡面';
      language.setAttribute('aria-pressed', String(Boolean(painted)));
      flip.hidden = !back;
      flip.textContent = backView ? '正面' : '背面';
      flip.setAttribute('aria-pressed', String(backView));
    }

    if (back) {
      back.hidden = true;
      back.className = 'arsenal-card-face gear-card-source-back';
      back.alt = card.reverse.title.zh;
      wrapper.prepend(back);
    }
    language.addEventListener('click', () => {
      chinese = !chinese;
      try { localStorage.setItem(preferenceKey, chinese ? 'zh' : 'en'); }
      catch { /* The in-page choice still works. */ }
      void refresh();
    });
    flip.addEventListener('click', () => {
      side = side === 'front' ? 'back' : 'front';
      void refresh();
    });
    return refresh();
  }

  window.ATOGearCardOverlay = { mount, mountThumbnails };
  window.ATOCardOverlayInk = { paintTitle, paintCaption, paintText, emphasisRuns };
})();
