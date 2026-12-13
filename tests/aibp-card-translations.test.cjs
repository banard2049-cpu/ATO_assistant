const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../aibp/card-translations.js'), 'utf8');
const cards = require('../aibp/card-translations.json');
const theatreTerms = require('../theatre/terms.js');

test('C4/C5 card transcriptions keep Precision distinct from a hit', () => {
  for (const [path, patches] of Object.entries(cards)) {
    for (const { en = '' } of patches) assert.doesNotMatch(en, /@/, path);
    if (patches.some(({ en }) => /\+\d+ Precision\b/.test(en))) {
      assert.ok(patches.some(({ text }) => /\+\d+ 精度/.test(text)), path);
    }
  }
});

function renderer(context, createElement) {
  const node = {
    addEventListener() {},
    setAttribute() {},
    getContext: () => context,
    parentElement: { classList: { contains: () => false } },
    complete: true, width: 750, height: 1050, naturalWidth: 750, naturalHeight: 1050,
  };
  const sandbox = vm.createContext({
    URL,
    window: { addEventListener() {}, ATO_THEATRE_TERMS: theatreTerms },
    document: { currentScript: { src: 'https://ato.test/aibp/card-translations.js' }, getElementById: () => node, createElement },
    MutationObserver: class { observe() {} },
  });
  vm.runInContext(script.replace('  void synchronize();', `
    window.test = { bodySize, fanBodySize, layoutText, layoutCardTitle, printedInkRows, coverText, clearOfBanners, clearOfGuards, separateRows, localizeBossNames, fanTextChanged,
      cardText, drawText, layoutPanel, coverPanelLine, coverPanelInk, setIcon: (label, icon) => {
        const { token, companion, color } = iconSources.get(label);
        inlineIcons.set(token, { ...icon, companion, color });
      },
      paintCard: card => paintTranslation(image, face, card),
    };
  `), sandbox);
  return sandbox.window.test;
}

function metricsContext() {
  return {
    canvas: { width: 750, height: 1050 },
    font: '',
    measureText(text) {
      const size = Number(this.font.match(/(\d+)px/)[1]);
      return { width: text.length * size, actualBoundingBoxAscent: size - 3, actualBoundingBoxDescent: 2 };
    },
  };
}

test('Fitting a shorter line and a wrapped rule uses the same body font', () => {
  const { bodySize, layoutText } = renderer();
  const context = metricsContext();
  const layouts = [
    { patch: { kind: 'body', text: '前方最近的泰坦。' }, strips: [{ left: 150, top: 535, right: 695, bottom: 564 }] },
    { patch: { kind: 'body', text: '每次命中造成三危险和一枚神浆指示物。命中至少两次，空气爆一。' },
      strips: [{ left: 68, top: 771, right: 460, bottom: 804 }, { left: 68, top: 806, right: 458, bottom: 838 }] },
  ];
  const size = bodySize(context, layouts);
  const lines = layouts.flatMap(({ patch, strips }) => layoutText(context, patch, strips, size));
  assert.ok(lines.length > 2);
  assert.equal(new Set(lines.map(line => line.font)).size, 1);
});

test('A merged OCR box leaves the gold ribbon above the rule outside its paint area', () => {
  const { clearOfBanners } = renderer();
  const width = 750, height = 1050;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const origin = (y * width + x) * 4;
      const isRibbon = x >= 68 && x < 488 && y >= 725 && y < 767;
      const isLetter = isRibbon && x % 11 === 6;
      data.set(isRibbon && !isLetter ? [172, 151, 98, 255] : [235, 228, 209, 255], origin);
    }
  }
  const strip = clearOfBanners({ width, height, data }, { left: 68, top: 751, right: 640, bottom: 800 });
  assert.ok(strip.top >= 767);
  assert.equal(strip.bottom, 800);
});

test('Adjacent OCR boxes that overlap use disjoint vertical paint slots', () => {
  const { separateRows } = renderer();
  const first = { left: 60, top: 800, right: 600, bottom: 839 };
  const second = { left: 60, top: 830, right: 600, bottom: 865 };
  separateRows([first, second]);
  assert.ok(first.bottom < second.top);
  assert.ok(first.bottom - first.top > 20 && second.bottom - second.top > 20);
});

test('A rule box crossing a printed label keeps the label outside its paint slot', () => {
  const { clearOfGuards } = renderer();
  const body = { left: 95, top: 703, right: 560, bottom: 752 };
  const header = { left: 68, top: 680, right: 254, bottom: 725 };
  const slot = clearOfGuards(body, [header]);
  assert.equal(slot.top, 725);
  assert.equal(slot.left, body.left);
});

test('Protected printed artwork is copied from the original after erasure', () => {
  const width = 750, height = 1050;
  const original = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(235) };
  const copies = [];
  const context = Object.assign(metricsContext(), {
    drawImage() {}, save() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, scale() {}, restore() {},
    getImageData: () => original,
    createImageData: (width, height) => ({ width, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image, ...args) => copies.push({ image, args }),
    fillText() {},
  });
  assert.ok(renderer(context).paintCard([
    { kind: 'body', text: '空气爆。', lines: [[1000, 5000, 5000, 5500]], slots: [[2000, 5000, 5000, 5500]] },
    { kind: 'guard', preserve: true, lines: [[1000, 5000, 2000, 5500]] },
    { kind: 'guard', preserve: true, lines: [[5000, 5000, 6000, 5500]], moveTo: [[6000, 5100]] },
  ]));
  assert.notEqual(copies.at(-3).image, original);
  assert.deepEqual(copies.at(-3).args, [375, 525]);
  assert.equal(copies.at(-2).image, original);
  assert.deepEqual(copies.at(-2).args, [0, 0, 75, 525, 75, 53]);
  assert.equal(copies.at(-1).image, original);
  assert.deepEqual(copies.at(-1).args, [75, 11, 375, 525, 75, 53]);
});

test('God Given Law cleanup leaves the complete action glyph and no clipped letters', () => {
  const panels = cards['ps/other/3b6e9d20/9ed0d98c.bin'];
  const ignore = panels.find(patch => patch.text === '忽略');
  const following = panels.find(patch => patch.text === '（「无情太阳」前）');
  const guard = panels.find(patch => patch.kind === 'guard' && patch.preserve);
  assert.ok(ignore && following && guard);
  const [left, top, right, bottom] = guard.lines[0];
  assert.equal(ignore.lines[0][2], left);
  assert.equal(following.lines[0][0], right);
  assert.ok(left >= 990, 'the guard must start after the printed “Ignore”');
  assert.ok(right >= 1200, 'the guard must contain the full exclamation glyph');
  assert.ok(bottom >= Math.max(ignore.lines[0][3], following.lines[0][3]));
  assert.ok(top <= Math.min(ignore.lines[0][1], following.lines[0][1]));
});

test('Flavor is italic Songti and emphasis uses a bold body font', () => {
  const { layoutText } = renderer();
  const context = metricsContext();
  const slots = [{ left: 75, top: 100, right: 450, bottom: 132 }];
  const [flavor] = layoutText(context, { kind: 'flavor', text: '远处传来声音。' }, slots, 22);
  const [rule] = layoutText(context, { kind: 'body', bold: true, text: '抽取一张卡。' }, slots, 22);
  assert.match(flavor.font, /^italic 400 22px SimSun/);
  assert.match(rule.font, /^700 22px "Microsoft YaHei"/);
});

test('One tiny rule slot does not reduce the whole card to the smallest font', () => {
  const { bodySize, layoutText } = renderer();
  const context = metricsContext();
  const body = { patch: { kind: 'body', text: '获得两枚指示物。' },
    strips: [{ left: 65, top: 800, right: 500, bottom: 838 }] };
  const narrow = { patch: { kind: 'body', text: '测试' },
    strips: [{ left: 250, top: 741, right: 350, bottom: 758 }] };
  const size = bodySize(context, [body, body, narrow]);
  const [fitted] = layoutText(context, narrow.patch, narrow.strips, size);
  assert.ok(size >= 24);
  assert.ok(parseInt(fitted.font.split(' ')[1], 10) < size);
});

test('Wrapped rules keep a word together when there is room on the next row', () => {
  const { layoutText } = renderer();
  const slots = [
    { left: 0, top: 0, right: 102, bottom: 23 },
    { left: 0, top: 24, right: 220, bottom: 48 },
  ];
  const lines = layoutText(metricsContext(), { kind: 'body', text: '每次造成危险。' }, slots, 20);
  assert.deepEqual(Array.from(lines, row => row.line), ['每次造成', '危险。']);
});

test('Rule text wraps and paints at the original glyph width', () => {
  const painted = [];
  const context = Object.assign(metricsContext(), {
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, translate() {},
    scale() { assert.fail('card text was scaled'); },
    fillText(text) { painted.push(text); },
  });
  const { layoutText, drawText } = renderer(context);
  const strips = [
    { left: 0, top: 0, right: 115, bottom: 24 },
    { left: 0, top: 25, right: 115, bottom: 49 },
  ];
  const lines = layoutText(context, { kind: 'body', text: '先获得奖励。再结算攻击。' }, strips, 18);
  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.match(line.font, / 18px /);
    drawText(context, line);
  }
  assert.equal(painted.join(''), '先获得奖励。再结算攻击。');
});

test('Long Neck wraps across the rule column even though the English first line is short', () => {
  const { layoutText } = renderer();
  const context = metricsContext();
  const patch = cards['ps/MIDASCORE/MIDASCORE_BP_I_004.jpg'].find(patch => patch.en.includes('when attacking from the VP'));
  const strips = patch.slots.map(([left, top, right, bottom]) => ({
    left: Math.round(left * .075), top: Math.round(top * .105),
    right: Math.round(right * .075), bottom: Math.round(bottom * .105),
  }));
  const lines = layoutText(context, patch, strips, 25);
  assert.equal(lines.length, 2);
  assert.match(lines[0].line, /^创建攀爬点。若攀爬点已在场，你从攀爬点/);
  assert.equal(Array.from(lines, row => row.line).join(''), patch.text);
});

test('Inline icons keep their numbers, follow the row font and ink, and have Chinese labels', () => {
  const painted = [];
  const context = Object.assign(metricsContext(), {
    save() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, scale() {}, restore() {}, fillText() {},
    drawImage(canvas, x, y, width, height) { painted.push({ color: canvas.color, width, height }); },
  });
  const render = renderer(context, () => {
    const canvas = { getContext: () => ({
      drawImage() {}, fillRect() {
        assert.equal(this.globalCompositeOperation, 'source-in');
        canvas.color = this.fillStyle;
      },
    }) };
    return canvas;
  });
  const patch = { kind: 'body', text: '每次造成 3 [危险]。' };
  const icon = { mask: {}, left: 0, top: 0, width: 40, height: 50, inks: new Map() };
  assert.equal(render.cardText(patch.text, true), '每次造成 3 危险。');
  render.setIcon('危险', icon);
  assert.equal(render.cardText(patch.text), '每次造成 3 危险。');
  const strips = [
    { left: 0, top: 0, right: 113, bottom: 25 },
    { left: 0, top: 25, right: 220, bottom: 50 },
  ];
  const [first, second] = render.layoutText(context, patch, strips, 20);
  assert.equal(first.line, '每次造成');
  assert.match(second.runs[0].text, /^3\s*$/);
  assert.ok(second.runs[1].icon);
  render.drawText(context, second);
  const [pale] = render.layoutText(context, { kind: 'body', text: '[危险] +2' },
    [{ left: 0, top: 0, right: 240, bottom: 48, dark: true }], 40);
  render.drawText(context, pale);
  assert.equal(painted[0].color, '#242421');
  assert.equal(painted[1].color, '#fff7e6');
  assert.equal(painted[0].height, 19 * 1.12);
  assert.equal(painted[1].height, 39 * 1.12);
  assert.ok(Math.abs(painted[1].width / painted[1].height - painted[0].width / painted[0].height) < 1e-10);

  const skill = { kind: 'body', text: '进行检定。/[+意志]' };
  assert.equal(render.cardText(skill.text, true), '进行检定。/意志');
  render.setIcon('+意志', icon);
  const [, skillLine] = render.layoutText(context, skill, strips, 20);
  const skillIcon = skillLine.runs.findIndex(run => run.icon);
  assert.ok(skillIcon >= 0);
  assert.equal(skillLine.runs[skillIcon + 1].text, '意志');
  assert.equal(render.cardText(skill.text), '进行检定。/意志');
});

test('Priority Target uses matching red for the four characters and icon, including C5', () => {
  const painted = [];
  const context = Object.assign(metricsContext(), {
    save() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, scale() {}, restore() {},
    fillText(text) { painted.push([text, this.fillStyle]); },
    drawImage(canvas) { painted.push(['icon', canvas.color]); },
  });
  const render = renderer(context, () => {
    const canvas = { getContext: () => ({
      drawImage() {}, fillRect() { canvas.color = this.fillStyle; },
    }) };
    return canvas;
  });
  const findPatch = source => cards[source].find(patch => patch.text.includes('首要目标'));
  const c4Fixed = findPatch('ps/DAHAKA/DAHAKA_AI_I_001.jpg');
  const c4Icon = findPatch('ps/DAHAKA/DAHAKA_AI_I_003.jpg');
  const c5Icon = findPatch('ps/TITAN_X/TITAN_X_AI_III_005.jpg');
  const reward = findPatch('ps/MIDASCORE/MIDASCORE_BP_I_001.jpg');
  const strips = [{ left: 0, top: 0, right: 300, bottom: 25, dark: true }];
  const paint = patch => {
    const [line] = render.layoutText(context, patch, strips, 20);
    render.drawText(context, line);
    return painted.splice(0);
  };
  const red = '#a42e36';
  const light = '#fff7e6';
  const priorityText = [['视野内的', light], ['首要目标', red], ['。', light]];
  assert.equal(c4Fixed.text, c4Icon.text);
  assert.deepEqual(paint(c4Fixed), priorityText);
  assert.deepEqual(paint(c4Icon), priorityText);
  assert.equal(render.cardText(c4Icon.text), '视野内的首要目标。');
  const tokenName = [['首要目标', red], ['指示物', light], ['。', light]];
  assert.deepEqual(paint(reward), [['获得', light], ...tokenName]);
  assert.equal(render.cardText(reward.text), '获得首要目标指示物。');

  const icon = { mask: {}, left: 0, top: 0, width: 50, height: 50 };
  render.setIcon('+首要目标', { ...icon, inks: new Map() });
  render.setIcon('首要目标指示物', { ...icon, inks: new Map() });
  assert.deepEqual(paint(c4Fixed), [priorityText[0], ['icon', red], ...priorityText.slice(1)]);
  assert.deepEqual(paint(c5Icon), [['icon', red], ['首要目标', red], ['。', light]]);
  assert.deepEqual(paint(reward), [['获得', light], ['icon', red], ...tokenName]);
});

test('Bonus Attack is measured and painted in bold as part of regular rules text', () => {
  const painted = [];
  const context = metricsContext();
  const measureText = context.measureText.bind(context);
  Object.assign(context, {
    save() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, scale() {}, restore() {},
    fillText(text) { painted.push([text, this.font.split(' ')[0]]); },
    measureText(text) {
      const metrics = measureText(text);
      if (this.font.startsWith('700 ')) metrics.width += 8;
      return metrics;
    },
  });
  const render = renderer(context);
  const patch = cards['ps/MIDASCORE/MIDASCORE_BP_I_001.jpg'].find(({ text }) => text.includes('额外攻击'));
  const [line] = render.layoutText(context, patch, [{ left: 0, top: 0, right: 300, bottom: 25 }], 20);
  assert.equal(line.runs.at(-1).x, 228);
  render.drawText(context, line);
  assert.deepEqual(painted, [['你可以执行一次', '400'], ['额外攻击', '700'], ['！', '400']]);
  assert.equal(render.cardText(patch.text), '你可以执行一次额外攻击！');

  const wrapped = render.layoutText(context, patch, [
    { left: 0, top: 0, right: 242, bottom: 25 },
    { left: 0, top: 25, right: 242, bottom: 50 },
  ], 20);
  assert.equal(wrapped.length, 2);
  assert.equal(wrapped[1].runs[0].text, '额外攻击');
});

test('Afterthought uses the corrected card title and a full-size strip for Least Pain', () => {
  const patches = cards['ps/TITAN_X/TITAN_X_SIGNATURE_X_001.jpg'];
  assert.equal(patches.find(patch => patch.kind === 'card-title').text, '闪念瞬击');
  const least = patches.find(patch => patch.en === 'Target: Least Pain.');
  const nearest = patches.find(patch => patch.en === 'Target: Closest Titan in sight.');
  const [left, top, right, bottom] = least.slots[0];
  const [inkLeft, , , inkBottom] = least.lines[0];
  assert.equal(least.ink, 'light');
  assert.equal(left, inkLeft);
  assert.ok(right >= nearest.lines[0][2]);
  assert.ok(bottom > inkBottom && bottom < nearest.lines[0][1]);
  assert.ok(bottom - top >= 350);
});

test('Every translated boss panel fits one font size per level without dropping runs', () => {
  const { layoutPanel } = renderer();
  const bosses = require('../aibp/boss-levels-data.json').bosses;
  const panels = new Set(Object.values(bosses).flatMap(({ sources }) =>
    [sources.front, sources.back].map(src => cards[src?.slice(5)]).filter(Boolean)));
  assert.ok(panels.size >= 21);
  for (const patches of panels) {
    assert.ok(patches.some(p => p.panelRole), patches[0].text);
    const ctx = metricsContext();
    const height = 1632, width = 2372;
    ctx.canvas = { width, height };
    const items = patches.filter(p => !['guard', 'card-title'].includes(p.kind)).map(patch => ({
      patch,
      strips: (patch.slots || patch.lines).map(([x, y, r, b]) => ({
        left: x * width / 10000, top: y * height / 10000,
        right: r * width / 10000, bottom: b * height / 10000,
      })),
    }));
    layoutPanel(ctx, items);
    const sizes = new Map();
    for (const { patch, text } of items) {
      const role = patch.panelRole || patch.kind;
      assert.ok(text?.length, patch.text);
      if (patch.fanOnly) {
        assert.equal(text.map(run => run.line).join('').replace(/\s/g, ''), patch.text.replace(/\s/g, ''));
      }
      for (const { font } of text) {
        const size = Number(font.match(/(\d+)px/)[1]);
        if (sizes.has(role)) assert.equal(size, sizes.get(role), patch.text);
        sizes.set(role, size);
      }
    }
  }
});

test('Trait names and their references wrap together without narrowing other text', () => {
  const { layoutPanel } = renderer();
  const ctx = metricsContext();
  ctx.canvas = { width: 2372, height: 1632 };
  const patches = cards['ps/THE_NIETZSCJEAN/THE_NIETZSCJEAN_TR_II_001.jpg'];
  const patch = patches.find(p => p.text.startsWith('暗影烈焰、'));
  const item = { patch, strips: [0, 1].map(i => ({ left: 0, right: 380, top: i * 34, bottom: i * 34 + 32 })) };
  layoutPanel(ctx, [item]);
  assert.deepEqual(Array.from(item.text, t => t.line), ['暗影烈焰、以众敌一（参见卡）、', '时不我待（参见卡）']);
});

test('Level IX hit masks preserve the printed +3 and the neighboring trait column', () => {
  const med = cards['ps/MEDUKETOS/MEDUKETOS_TR_V_001.jpg'];
  const ghost = cards['ps/other/3b6e9d20/b6354455.bin'];
  for (const [patches, left, right] of [[med, 5300, 6900], [ghost, 2820, 3560]]) {
    const hits = patches.filter(p => p.panelRole === 'hit');
    const [x, , r] = hits.at(-1).lines[0];
    assert.ok(x >= left && r <= right);
    assert.ok(Math.abs(x - hits.at(-2).lines[0][0]) < 20);
  }
});

test('Dahaka combo cleanup removes red and pale lettering while preserving nearby artwork', () => {
  const { coverPanelInk } = renderer();
  const width = 14, data = new Uint8ClampedArray(width * 5 * 4);
  const paper = [32, 34, 37, 255], sample = [41, 44, 48, 255];
  for (let i = 0; i < data.length; i += 4) data.set(paper, i);
  data.set(sample, 0);
  data.set([75, 34, 30, 255], (2 * width + 4) * 4);
  data.set([239, 235, 227, 255], (2 * width + 9) * 4);
  let result;
  coverPanelInk({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (image, x, y) => {
      assert.deepEqual([x, y], [2, 1]);
      result = image.data;
    },
  }, { width, data }, { left: 2, top: 1, right: 12, bottom: 4 },
  { left: 0, top: 0, right: 1, bottom: 1 });
  assert.equal(result.length, 10 * 3 * 4);
  for (let i = 0; i < 30; i++) {
    const x = i % 10;
    const masked = Math.abs(x - 2) <= 1 || Math.abs(x - 7) <= 1;
    assert.deepEqual(Array.from(result.slice(i * 4, i * 4 + 4)), masked ? sample : paper);
  }
});

test('Halftone cleanup keeps the paper tone for dark and reversed text', () => {
  const { coverPanelLine } = renderer();
  const width = 120, height = 36;
  for (const ink of ['light', 'dark']) {
    const data = new Uint8ClampedArray(width * height * 4);
    const tone = ink === 'light' ? 94 : 174;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let v = tone + ((x + y) % 2 ? 52 : -52);
        if (x > 30 && x < 80 && y > 10 && y < 26) v = ink === 'light' ? 245 : 20;
        data.set([v, v, v, 255], (y * width + x) * 4);
      }
    }
    let clean;
    coverPanelLine({
      createImageData: () => ({ data: new Uint8ClampedArray(data.length) }),
      putImageData: image => { clean = image.data; }
    }, { width, height, data }, { left: 0, top: 0, right: width, bottom: height }, ink);
    const values = clean.filter((_, i) => i % 4 === 1);
    assert.ok(Math.abs(values.reduce((a, b) => a + b, 0) / values.length - tone) < 2);
    assert.ok(new Set(values).size >= 2);
  }
});

test('Fan labels in narrow slots shrink proportionally without stretching glyphs', () => {
  const { layoutText } = renderer();
  const strips = [{ left: 5, top: 0, right: 56, bottom: 20 }];
  const patch = { kind: 'caption', fanOnly: true, lines: [[66, 0, 560, 190]] };
  const [shortLabel] = layoutText(metricsContext(), { ...patch, text: '击退' }, strips, 20);
  const [label] = layoutText(metricsContext(), { ...patch, text: '不可避免击退' }, strips, 20);
  assert.equal(label.line, '不可避免击退');
  assert.match(label.font, / 8px /);
  assert.match(shortLabel.font, / 19px /);
  const context = metricsContext();
  context.measureText = () => ({ width: 18, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 });
  assert.match(layoutText(context, { ...patch, text: '玩弄' }, strips, 20)[0].font, / 19px /);
});

test('Fan body rules share the printed card size across short and long lines', () => {
  const { fanBodySize, layoutText } = renderer();
  const context = metricsContext();
  const strip = { left: 10, top: 0, right: 620, bottom: 35 };
  const patch = { kind: 'body', fanOnly: true };
  const captions = ['顶推 3。', '额外设置：变更战斗图示，查看规则书「忆识战斗图示」。', '如果泰坦必须结算硬币抽取，则改为死亡。'];
  const sources = [17, 20, 32].map((height, index) => ({
    patch: { ...patch, text: captions[index] }, strips: [strip],
    sourceRows: [{ left: 10, top: 0, right: 620, bottom: height }],
  }));
  assert.equal(fanBodySize(context, sources), 20);
  sources[2].strips = [{ ...strip, right: strip.left + captions[2].length * 19 + 2 }];
  const fittedSize = fanBodySize(context, sources);
  assert.equal(fittedSize, 19);
  for (const { patch, strips, sourceRows } of sources) {
    const [line] = layoutText(context, patch, strips, fittedSize, sourceRows);
    assert.match(line.font, / 19px /);
  }
});

test('Fan overlays use the printed ink height and vertical position inside a padded mask', () => {
  const { printedInkRows, layoutText } = renderer();
  for (const ink of ['dark', 'light']) {
    const data = new Uint8ClampedArray(80 * 40 * 4).fill(ink === 'dark' ? 221 : 43);
    for (let row = 1; row < 34; row++) {
      for (let column = 5 + row % 3; column < 75; column += 3) {
        data[(row * 80 + column) * 4 + 1] = ink === 'dark' ? 89 : 170;
      }
    }
    for (let row = 11; row < 31; row++) {
      for (let column = 14; column < 64; column += 2) {
        data[(row * 80 + column) * 4 + 1] = ink === 'dark' ? 38 : 225;
      }
    }
    const slot = { left: 5, top: 1, right: 75, bottom: 34 };
    const rows = printedInkRows({ width: 80, height: 40, data }, slot, ink);
    assert.equal(rows.top, 11);
    assert.equal(rows.bottom, 31);
    const patch = { kind: 'caption', fanOnly: true, text: '始徒轮', lines: [[66, 0, 920, 300]] };
    const [label] = layoutText(metricsContext(), patch, [slot], 30, [rows]);
    assert.match(label.font, / 20px /);
    assert.ok(Math.abs(label.y - 27) <= 1);
  }
});

test('Fan-only boss backs rewrite only changed lines and clear each complete source line', () => {
  const width = 750, height = 1050;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) data.set([210, 210, 210, 255], offset);
  // Keep the content below the calibrated ink threshold, then verify that the
  // fan rewrite still replaces the whole line instead of preserving its tint.
  for (let y = 315; y < 368; y++) {
    for (let x = 150; x < 450; x++) {
      data.set([214, 214, 214, 255], (y * width + x) * 4);
    }
  }
  const original = { width, height, data };
  const writes = [];
  const paintedText = [];
  const context = Object.assign(metricsContext(), {
    drawImage() {}, save() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, scale() {}, restore() {},
    getImageData: () => original,
    createImageData: (maskWidth, maskHeight) => ({
      width: maskWidth, height: maskHeight,
      data: new Uint8ClampedArray(maskWidth * maskHeight * 4),
    }),
    putImageData: (image, ...args) => writes.push({ image, args }),
    fillText: text => paintedText.push(text),
  });
  const changed = {
    text: '希望断绝', sourceText: '希望终结', kind: 'caption', ink: 'dark',
    fanOnly: true, exact: true, lines: [[2000, 3000, 6000, 3500]],
  };
  const unchanged = {
    text: '特质', kind: 'caption', ink: 'dark', fanOnly: true, exact: true,
    lines: [[2000, 5000, 3000, 5200]],
  };
  const { fanTextChanged, paintCard } = renderer(context);
  assert.equal(fanTextChanged(changed), true);
  assert.equal(fanTextChanged(unchanged), false);
  assert.equal(paintCard([changed, unchanged]), true);
  assert.deepEqual(paintedText, ['希望断绝']);

  const line = writes.find(({ image }) => image.width === 302 && image.height === 55);
  assert.ok(line, 'changed line uses one full padded mask');
  const localX = 200 - 149;
  const localY = 330 - 314;
  const offset = (localY * line.image.width + localX) * 4;
  assert.ok(Math.abs(line.image.data[offset] - 210) <= 3);
});

test('A changed fan line redraws both text runs around its printed icon', () => {
  const { layoutText } = renderer();
  const patch = cards['ps/ALPHA_TEMENOS/ALPHA_TEMENOS_TR_II_001.jpg']
    .find(patch => patch.sourceText?.startsWith('每次对卫域'));
  const strips = patch.lines.map(([left, top, right, bottom]) =>
    ({ left: left / 5, top: top / 10, right: right / 5, bottom: bottom / 10 }));
  const lines = layoutText(metricsContext(), patch, strips, 20);
  assert.deepEqual(Array.from(lines, ({ line }) => line), [
    '每次对吞域兽造成损伤，它获得 1 枚正面',
    '指示物。下一次你结算 AI 卡时，',
  ]);
  assert.ok(lines[0].strip.right < lines[1].strip.left);
  assert.equal(lines[0].font, lines[1].font);
});

test('Chinese titles fit in the available space around their corresponding English names', () => {
  const { layoutCardTitle } = renderer();
  const context = metricsContext();
  const original = { width: 750, height: 1050, data: new Uint8ClampedArray(750 * 1050 * 4).fill(230) };
  const inkblot = cards['ps/DRAGON_OF_PHOBOS/DRAGON_OF_PHOBOS_AI_III_001.jpg'];
  const english = inkblot.find(patch => patch.kind === 'card-title');
  const [top] = layoutCardTitle(context, original, english);
  assert.equal(top.line, '深海惧龙墨团');
  assert.ok(top.center && top.strip.top > 0);
  assert.ok(top.strip.bottom < Math.round(english.lines[0][1] * 1050 / 10000));

  const double = cards['ps/DAHAKA/DAHAKA_AI_I_001.jpg'];
  const lower = double.find(patch => patch.role === 'BP');
  const [subtitle] = layoutCardTitle(context, original, lower);
  assert.equal(subtitle.line, '缠绕烟雾');
  assert.equal(subtitle.center, false);
  assert.ok(subtitle.strip.top > 1050 / 2 - 5);
  assert.ok(subtitle.strip.bottom <= Math.round(lower.lines[0][1] * 1050 / 10000));

  const vapor = cards['ps/DAHAKA/DAHAKA_AI_III_003.jpg'].find(patch => patch.role === 'BP');
  const [underEnglish] = layoutCardTitle(context, original, vapor);
  assert.equal(underEnglish.line, '神血蒸气');
  assert.ok(underEnglish.strip.top > Math.max(...vapor.lines.map(line => Math.round(line[3] * 1050 / 10000))));

  const stormcloud = cards['ps/DAHAKA/DAHAKA_AI_III_002.jpg'].find(patch => patch.role === 'BP');
  const [nextToEnglish] = layoutCardTitle(context, original, stormcloud);
  assert.equal(nextToEnglish.line, '风暴云之心');
  assert.ok(nextToEnglish.strip.top >= Math.round(stormcloud.lines[0][3] * 1050 / 10000));
  assert.ok(nextToEnglish.strip.left > Math.round(stormcloud.lines[1][2] * 750 / 10000));
});

test('Card rules and titles take boss names from Theatre terminology', () => {
  const { localizeBossNames } = renderer();
  const fanName = (id) => theatreTerms.boss(id, 'fan', '');
  const officialName = (id) => theatreTerms.boss(id, 'official', '');
  const patches = [
    { kind: 'body', text: `移动${fanName('DEMIDJINN')}或${fanName('UR_FLEECE')}。` },
    { kind: 'card-title', text: fanName('HELIOS') },
  ];
  assert.equal(localizeBossNames(patches, 'fan'), patches);
  assert.equal(localizeBossNames(patches, 'en'), patches);
  const localized = localizeBossNames(patches, 'official');
  assert.equal(localized[0].text, `移动${officialName('DEMIDJINN')}或${officialName('UR_FLEECE')}。`);
  assert.equal(localized[1].text, officialName('HELIOS'));
  const allText = Object.values(cards).flatMap(patches => patches.map(patch => patch.text)).join(' ');
  assert.ok(allText.includes(fanName('HELIOS')));
  assert.doesNotMatch(allText, /旧日阴影|无情之日/);
});

test('All eight English level panels and the reported AI card have calibrated source regions', () => {
  const bosses = require('../aibp/boss-levels-data.json').bosses;
  const ids = ['MIDASCORE', 'DEMIDJINN', 'THE_BABELIAN_LUNACY', 'DAHAKA', 'DRAGON_OF_PHOBOS', 'MEDUKETOS', 'UR_FLEECE', 'TITAN_X'];
  for (const id of ids) {
    const panel = cards[bosses[id].sources.back.slice(5)];
    assert.ok(panel.some(patch => patch.kind === 'panel'));
    assert.equal(panel.find(patch => patch.kind === 'card-title')?.text, theatreTerms.boss(id, 'fan', ''));
  }
  const earth = cards['ps/DEMIDJINN/DEMIDJINN_AI_II_001.jpg'];
  assert.equal(earth.find(patch => patch.kind === 'card-title')?.text, '大地裂隙');
  assert.ok(earth.every(patch => patch.kind !== 'heading'));
  const attack = earth.find(patch => patch.text.startsWith('每次命中'));
  assert.ok(attack.lines[0][1] >= 7300);
});

test('Old Haunt uses translation overlays on gameplay faces and original art on decorative backs', () => {
  const sandbox = { window: {} };
  for (const file of ['b4d7e218.js', 'c9f0a6d3.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../aibp', file), 'utf8'), sandbox);
  }
  const { HeliosConfig: config, HeliosAssets: assets } = sandbox.window;
  const paths = new Set([config.common.routine, config.common.signature]);
  const decorative = new Set([config.common.routineBack, config.common.signatureBack,
    assets.path('ENVELOPES/Y/card107_00_B_shared.jpg')]);
  for (const [mode, { panel, panelHigh, decks }] of Object.entries(config.modes)) {
    paths.add(panel);
    if (panelHigh) paths.add(panelHigh);
    for (const { src, backSrc } of Object.values(decks).flatMap(levels => Object.values(levels).flat())) {
      paths.add(src);
      decorative.add(backSrc);
    }
    for (const { src, backSrc } of config.extras(mode)) {
      paths.add(src);
      if (!decorative.has(backSrc)) paths.add(backSrc);
    }
  }
  for (const src of paths) {
    assert.ok(cards[src]?.some(patch => patch.text && !patch.fanOnly), src);
  }
  for (const src of decorative) assert.equal(cards[src], undefined, src);
});

test('The new Old Haunt card names are bilingual like the existing translated cards', () => {
  const namedFaces = {
    e2cc96fa: 'Merciless Sun', fa7b1fca: 'Eclipse Point', '09d605de': 'Old Wounds',
    '86e8d041': 'Glass It All', c0184628: 'God Among Men', '252f5606': 'Pitiless Sun',
  };
  for (const [hash, name] of Object.entries(namedFaces)) {
    const patch = cards[`ps/other/3b6e9d20/${hash}.bin`]?.find(patch =>
      patch.kind === 'card-title' && patch.en.toLowerCase() === name.toLowerCase());
    assert.ok(patch?.text, name);
    for (const [left, top, right, bottom] of patch.slots || []) {
      assert.ok(patch.lines.every(([x0, y0, x1, y1]) =>
        right <= x0 || left >= x1 || bottom <= y0 || top >= y1), name);
    }
  }
});

test('Official C1–C3 level-panel backs have fan-only patches and the fan Oracle back uses its existing art', () => {
  const bosses = require('../aibp/boss-levels-data.json').bosses;
  const theatre = require('../theatre/catalog.js').bosses;
  for (const [id, { cycle }] of Object.entries(theatre)) {
    if (!['c1', 'c2', 'c3'].includes(cycle)) continue;
    const back = bosses[id].sources.back.slice(5);
    if (id === 'HYPERTIME_ORACLE') {
      assert.equal(cards[back], undefined);
      continue;
    }
    assert.ok(cards[back]?.some(patch => patch.sourceText.includes('生死关头') && patch.text.includes('硬币卡除外')), back);
    assert.ok(cards[back].every(patch => patch.fanOnly && patch.sourceText && patch.text !== patch.sourceText), back);
  }
});

test('Nietzschean redraws the complete Obol draw rule in fan terminology', () => {
  const patches = cards['ps/THE_NIETZSCJEAN/THE_NIETZSCJEAN_TR_II_001.jpg'];
  const obol = patches.find(patch => patch.sourceText.includes('生死关头抽取'));
  assert.equal(obol.text, '如果泰坦必须结算硬币抽取，则改为死亡。');
  assert.equal(obol.lines.length, 1);
});

test('Labyrinthauros VP reward leaves the printed damage icon and punctuation outside the erase mask', () => {
  const patches = cards['ps/LABYRINTHAUROS/LABYRINTHAUROS_TR_V_001.jpg'];
  const reward = patches.find(patch => patch.text === '当你位于攀爬点时，获得 1');
  const width = 1600;
  const digitRight = 677;
  const iconLeft = 681;
  const [, , right] = reward.lines[0];
  const eraseRight = Math.round(right * width / 10000) + Math.round(width * .0015);
  assert.ok(eraseRight > digitRight && eraseRight <= iconLeft);
});

test('Fan-only backs use the reviewed boss name and unavoidable Knockback keyword', () => {
  const chimera = cards['ps/CHIMERA_METASTASIOS/CHIMERA_METASTASIOS_TR_V_001.jpg'];
  const pursuer = cards['ps/HERMESIAN_PURSUER/HERMESIAN_PURSUER_TR_II_001.jpg'];
  const search = require('../aibp/boss-search.js');
  const chimeraName = search.entries.find(entry => entry.id === 'CHIMERA_METASTASIOS').names.fan;
  assert.equal(chimera.find(patch => patch.kind === 'heading')?.text, chimeraName);
  assert.ok(pursuer.some(patch => patch.text.includes('不可避免击退 7')));
  assert.doesNotMatch(Object.values(cards).flat().filter(patch => patch.fanOnly)
    .map(patch => patch.text).join(' '), /绝对击退|蜕变奇美拉/);
});

test('Manual condition ribbons keep their full height when a neighboring OCR strip overlaps', () => {
  const { separateRows } = renderer();
  const condition = { left: 170, top: 745, right: 510, bottom: 777, exact: true };
  const nextRule = { left: 65, top: 760, right: 612, bottom: 815 };
  separateRows([condition, nextRule]);
  assert.equal(condition.bottom, 777);
  assert.equal(nextRule.top, 778);
});

test('Calibrated lines erase only the printed ink, and fit the complete translation in its own slot', () => {
  const masks = [];
  const lines = [];
  const width = 750, height = 1050;
  const paper = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(235) };
  const context = Object.assign(metricsContext(), {
    drawImage() {}, save() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, scale() {}, restore() {},
    getImageData: () => paper,
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image, x, y) => masks.push([x, y, image.width, image.height]),
    fillText: (line) => lines.push(line),
  });
  const text = '迈达斯 3。每次命中造成 4 危险。';
  const { paintCard } = renderer(context);
  assert.equal(paintCard([{
    kind: 'body', text,
    lines: [[900, 7300, 4600, 7610]],
    erase: [[900, 7650, 2800, 7900]],
    slots: [[900, 7300, 9300, 7620]],
  }]), true);
  assert.deepEqual(masks, [[68, 767, 277, 32], [68, 803, 142, 27]]);
  assert.deepEqual(lines, [text]);
});

test('Calibrated cleanup removes tinted letters without tinting their background', () => {
  const { coverText } = renderer();
  const width = 50, height = 40;
  const rect = { left: 8, top: 8, right: 40, bottom: 30 };
  let cleaned;
  const context = {
    createImageData: (width, height) => ({ width, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image) => { cleaned = image; },
  };
  for (const { ink, background, letter } of [
    { ink: 'red', background: [235, 228, 208], letter: [237, 185, 172] },
    { ink: 'light', background: [175, 159, 111], letter: [181, 176, 148] },
  ]) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let offset = 0; offset < data.length; offset += 4) data.set([...background, 255], offset);
    data.set([...letter, 255], (20 * width + 20) * 4);
    coverText(context, { width, height, data }, rect, ink, true);
    const offset = ((20 - rect.top) * cleaned.width + 20 - rect.left) * 4;
    assert.ok(background.every((value, channel) => Math.abs(value - cleaned.data[offset + channel]) <= 4));
  }
});

test('Ribbon cleanup preserves the original texture below an oversized OCR box', () => {
  const { coverText } = renderer();
  const width = 120, height = 60;
  const rect = { left: 8, top: 13, right: 112, bottom: 49 };
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const grain = (x + y * 3) % 9;
      const background = y >= 15 && y < 44 && x >= 4 && x < 116
        ? [172 + grain, 153 + grain, 102 + grain, 255]
        : [234 + grain, 222 + grain, 200 + grain, 255];
      const letter = x >= 32 && x < 49 && y >= 19 && y <= 39;
      const border = (y === 14 || y === 44) && x >= 4 && x < 116;
      data.set(letter ? [254, 246, 216, 255] : border ? [210, 192, 153, 255] : background, (y * width + x) * 4);
    }
  }
  let cleaned;
  const context = {
    createImageData: (width, height) => ({ width, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: image => { cleaned = image; },
  };
  assert.equal(coverText(context, { width, height, data }, rect, 'light', true), true);
  const sample = (x, y) => ((y - rect.top) * cleaned.width + x - rect.left) * 4;
  for (const y of [13, 14, 44, 45, 46, 47, 48]) {
    const start = (y * width + rect.left) * 4;
    assert.deepEqual(cleaned.data.slice(sample(rect.left, y), sample(rect.left, y) + cleaned.width * 4),
      data.slice(start, start + cleaned.width * 4));
  }
  assert.ok(cleaned.data[sample(40, 29) + 2] <= 110);
  const restoredTexture = new Set(Array.from({ length: 16 }, (_, i) => cleaned.data[sample(40, 20 + i) + 2]));
  assert.ok(restoredTexture.size > 2);
});

test('Paper replacement clears pale halos without copying the tint of a nearby label', () => {
  const { coverText } = renderer();
  const width = 32, height = 24;
  const data = new Uint8ClampedArray(width * height * 4);
  const paper = [224, 214, 191, 255];
  for (let offset = 0; offset < data.length; offset += 4) data.set(paper, offset);
  for (let x = 0; x < width; x++) data.set([229, 199, 183, 255], (6 * width + x) * 4);
  data.set([251, 245, 222, 255], (10 * width + 15) * 4);
  data.set([81, 76, 66, 255], (11 * width + 15) * 4);
  let cleaned;
  const context = {
    createImageData: (width, height) => ({ width, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: image => { cleaned = image; },
  };
  coverText(context, { width, height, data }, { left: 8, top: 8, right: 22, bottom: 16 }, 'paper', true);
  assert.ok(cleaned.data.every((value, index) => Math.abs(value - paper[index % 4]) <= 4));
});

test('Imperial Dance flavor stays in the gap between the artwork and the rule ribbon', () => {
  const card = cards['ps/MIDASCORE/MIDASCORE_AI_II_001.jpg'];
  const flavor = card.find(patch => patch.kind === 'flavor');
  const ribbon = card.find(patch => patch.en === 'Closest Titan in sight with');
  const artworkBottom = 5630;
  for (const [, top, , bottom] of [...flavor.lines, ...flavor.slots]) {
    assert.ok(top > artworkBottom);
    assert.ok(bottom < ribbon.slots[0][1]);
  }
});

test('The reported Midas cards wrap at rule boundaries below their printed ribbons', () => {
  const golden = cards['ps/MIDASCORE/MIDASCORE_AI_III_001.jpg'];
  const [hit, survival] = golden.filter(patch => patch.text.startsWith('若'));
  assert.ok(hit.lines[0][0] < 970);
  assert.equal(survival.erase.length, 1);
  assert.equal(survival.slots.length, 2);
  assert.match(hit.text, /9 \[危险\]及迈达斯 5。$/);
  assert.equal(survival.text, '若存活，获得「黄金渴求诅咒」（Goldthirst Curse）苦痛。');

  for (const code of ['I_003', 'II_002', 'III_003']) {
    const card = cards[`ps/MIDASCORE/MIDASCORE_AI_${code}.jpg`];
    const conditions = card.filter(patch => patch.ink === 'light');
    assert.equal(conditions.length, 2);
    assert.ok(conditions[0].lines[0][2] < 4750 && conditions[1].lines[0][0] > 5350);
    const rules = card.filter(patch => patch.slots && patch.ink !== 'light');
    assert.ok(rules.flatMap(patch => patch.lines).every(([, top]) => top >= 7300));
    assert.match(rules[1].text, /^每次命中造成 [34] \[危险\]。$/);
  }

  for (const code of ['I_004', 'II_006']) {
    const card = cards[`ps/MIDASCORE/MIDASCORE_AI_${code}.jpg`];
    const target = card.find(patch => patch.ink === 'red');
    assert.ok(target.lines[0][0] > 2840);
    const rules = card.filter(patch => patch.slots && !patch.ink);
    assert.match(rules[0].text, /4 \[危险\]。$/);
    assert.equal(rules[1].text, '若命中至少两次，你被贯穿。');
  }
});

test('Secret-deck rewards wrap as one block with equipment and adversary icons', () => {
  const patches = cards['ps/DEMIDJINN/DEMIDJINN_BP_III_001.jpg'];
  const rewards = patches.filter(patch => patch.en?.includes('[Adversary icon]'));
  assert.equal(rewards.length, 1);
  const [reward] = rewards;
  assert.equal(reward.text, '获得「愿望之刃」（Wishblade）[装备]卡（秘密卡组 11，第 192 张）[仇敌]。');
  assert.ok(reward.slots.every(([left, , right]) => left < 1000 && right > 9000));
  assert.equal(reward.eraseSymbols.length, 2);
  assert.ok(!patches.some(patch => patch.moveTo || patch.icons?.some(icon => icon?.label === '剧场')));
  const { layoutText } = renderer();
  const strips = [{ left: 0, top: 0, right: 475, bottom: 24 }, { left: 0, top: 24, right: 475, bottom: 48 }];
  const lines = layoutText(metricsContext(), reward, strips, 20);
  assert.match(lines.at(-1).line, /^（秘密卡组 .*）仇敌。$/);
});

test('Judge pairs redraw both pictograms before their labels in one text run', () => {
  for (const [file, text] of [
    ['ps/MIDASCORE/MIDASCORE_AI_III_005.jpg', '[+勇气]／[+意志]。'],
    ['ps/THE_BABELIAN_LUNACY/THE_BABELIAN_LUNACY_AI_I_002.jpg', '[+勇气]／[+智慧]。'],
  ]) {
    const patch = cards[file].find(patch => patch.text === text);
    assert.ok(patch, file);
    assert.equal(patch.slots.length, 1);
    assert.equal(patch.eraseSymbols.length, 2);
  }
});

test('Condition card effects keep the weight printed on the original card', () => {
  const inkblot = cards['ps/DRAGON_OF_PHOBOS/DRAGON_OF_PHOBOS_AI_III_001.jpg'];
  assert.equal(inkblot.find(patch => patch.text === '获得「恐怖」（Terror）状态卡。')?.bold, true);

  const attack = cards['ps/DRAGON_OF_PHOBOS/DRAGON_OF_PHOBOS_AI_I_002.jpg'];
  const regular = attack.find(patch => patch.text?.startsWith('获得「恐怖」（Terror）状态卡。每次命中'));
  assert.ok(regular && !regular.bold);

  const midas = cards['ps/MIDASCORE/MIDASCORE_AI_II_001.jpg'];
  assert.equal(midas.find(patch => patch.text === '获得「强欲」（Covetous）状态卡')?.bold, true);
});

test('The two Overstep cards replace the printed Chinese title above the English title', () => {
  for (const code of ['I_001', 'II_004']) {
    const [patch] = cards[`ps/TITAN_X/TITAN_X_BP_${code}.jpg`];
    assert.equal(patch.text, '越步');
    assert.equal(patch.kind, 'heading');
    assert.ok(patch.slots.length && patch.lines.length);
  }
});

test('Transcription notes for printed graphics stay out of card text', () => {
  const graphicNote = /[\[［【](?:区域图|(?:单|双|全向)光束图标|两行铭文。?)[\]］】]/;
  for (const [source, patches] of Object.entries(cards)) {
    for (const patch of patches) {
      assert.doesNotMatch(patch.text ?? '', graphicNote, source);
    }
  }
});

test('Dahaka next-AI rules use space beside the preserved Instinct ribbons', () => {
  for (const [code, ribbonTop, expectedCount] of [['II_006', 7175, 1], ['III_002', 6882, 2]]) {
    const card = cards[`ps/DAHAKA/DAHAKA_AI_${code}.jpg`];
    const ribbon = card.find(patch => patch.preserve && patch.lines[0][1] === ribbonTop);
    assert.ok(ribbon, code);
    const [, top, , bottom] = ribbon.lines[0];
    const instructions = card.filter(patch => patch.text === '结算下一张 AI 卡。');
    assert.equal(instructions.length, expectedCount, code);
    for (const instruction of instructions) {
      assert.ok(instruction.slots?.length, code);
      for (const [, first, , last] of [...instruction.lines, ...instruction.slots]) {
        assert.ok(last <= top || first >= bottom, code);
      }
    }
  }
});

test('Shadow Economy has separate attack, Fate and three threshold effects', () => {
  const shadow = cards['ps/THE_BABELIAN_LUNACY/THE_BABELIAN_LUNACY_AI_I_006.jpg'];
  assert.equal(shadow.find(patch => patch.kind === 'card-title').text, '影子经济');
  assert.ok(shadow.find(patch => patch.text.startsWith('X 等于')).erase.length);
  assert.equal(shadow.find(patch => patch.text === 'X 翻倍。').ink, 'light');
  const outcomes = shadow.filter(patch => patch.text?.startsWith('获得「'));
  assert.equal(outcomes.length, 3);
  assert.ok(outcomes[0].text.includes('强欲'));
  assert.ok(outcomes[1].text.includes('贪婪'));
  const lastOutcome = shadow.slice(shadow.indexOf(outcomes[2]));
  assert.ok(lastOutcome.some(patch => patch.text.includes('黄金渴求诅咒')));
  assert.ok(outcomes.every(patch => patch.lines[0][0] > 2500));
});

test('Overlays on English cards store their source without affecting rendered text', () => {
  const entries = Object.values(cards).flat();
  const translated = entries.filter(patch => !patch.fanOnly && patch.kind !== 'guard');
  const guards = entries.filter(patch => !patch.fanOnly && patch.kind === 'guard');
  assert.ok(translated.every(patch => Object.hasOwn(patch, 'en') && patch.en.trim()));
  assert.ok(guards.every(patch => patch.en === ''));
  assert.equal(
    cards['ps/MIDASCORE/MIDASCORE_AI_I_001.jpg'][0].en,
    'Right Claw Swipe',
  );
});
