(function () {
  "use strict";

  // Layouts only. Both the background and inline symbols come from the
  // English card already displayed by AIBP, including its cropped variants.
  const base = new URL("level-panels/", document.currentScript.src);
  const panels = new Map();
  async function load(id) {
    const response = await fetch(new URL(id + ".json?v=2", base));
    if (!response.ok) throw new Error("Missing panel layout");
    return response.json();
  }

  function prepare(id) {
    if (!panels.has(id)) {
      const entry = {};
      entry.pending = load(id).then(panel => { entry.panel = panel; })
        .catch(() => { /* Original scan and its local patches remain available. */ })
        .finally(() => { entry.pending = null; });
      panels.set(id, entry);
    }
    return panels.get(id).pending;
  }

  // Identify ink on the scan, extending the mask by two source pixels to
  // include antialiasing. Reuse nearby paper without flattening the whole box.
  function clearInk(ctx, { box: [x, y, right, bottom], light, threshold }) {
    const w = 2 * (right - x), h = 2 * (bottom - y);
    const patch = ctx.getImageData(x * 2, y * 2, w, h);
    const pixels = patch.data;
    const mask = new Uint8Array(w * h);
    const histogram = new Uint32Array(256);
    const green = i => pixels[4 * i + 1];
    for (let i = 0; i < mask.length; i++) histogram[green(i)]++;
    let tone = 0, count = 0;
    for (; tone < 255; tone++) {
      count += histogram[tone];
      if (count > mask.length * (light ? .27 : .77)) break;
    }
    const limit = threshold ?? tone + (light ? 33 : -34);
    for (let i = 0; i < mask.length; i++) {
      if (light ? green(i) <= limit : green(i) >= limit) continue;
      const col = i % w, row = Math.floor(i / w);
      for (let v = Math.max(0, row - 2); v <= Math.min(h - 1, row + 2); v++) {
        mask.fill(1, v * w + Math.max(0, col - 2), v * w + Math.min(w, col + 3));
      }
    }
    const paper = [];
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] && Math.abs(green(i) - tone) < 16) paper.push(i);
    }
    if (!paper.length) throw new Error("No clean paper found");
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      let source = paper[(Math.imul(i, 2654435761) >>> 0) % paper.length];
      for (let k = 1; k <= 10; k++) {
        const col = i % w + ((i * 71 + k * 5) % 11) - 5;
        const row = Math.floor(i / w) + (k % 2 ? -2 : 2) * k;
        if (col >= 0 && row >= 0 && col < w && row < h && !mask[row * w + col]) {
          source = row * w + col;
          break;
        }
      }
      pixels.copyWithin(4 * i, 4 * source, 4 * source + 3);
    }
    ctx.putImageData(patch, x * 2, y * 2);
  }

  // Artwork coordinates are source pixels. Text baselines and erase boxes
  // are measured on a half-size copy so that half pixels remain representable.
  function drawLine(ctx, source, glyphs, x, y, text, family) {
    const parts = text.split(/(~[a-z]|(?:始徒轮|泰坦轮|泰坦回合|你的回合|战斗)(?:开始|结束)时?：|额外设置：|失败：|攀登：|等离子态：)/);
    for (const [index, part] of parts.entries()) {
      if (!part) continue;
      if (part.startsWith("~")) {
        const [sx, sy, w, h] = glyphs[part[1]];
        ctx.drawImage(source, sx, sy, w, h, x + 1, y - h / 4, w / 2, h / 2);
        x += w / 2 + 2;
      } else {
        ctx.font = (index % 2 ? "700 " : "400 ") + "13.5px " + family;
        ctx.fillText(part, x, y);
        x += ctx.measureText(part).width;
      }
    }
  }

  // Some older fan packs and the official pack use the same paths and even
  // identical thumbnail dimensions. Compare small patches of the artwork so
  // those scans can keep their original, independent text coordinates.
  function matchesScan(ctx, panel) {
    const w = Math.round(panel.width * .014), h = Math.round(1650 * .014);
    return panel.samples.every(([x, y, expected]) => {
      const { data } = ctx.getImageData(Math.round(x * panel.width / 100 - w / 2),
        Math.round(y * 16.5 - h / 2), w, h);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += .299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2];
      }
      return Math.abs(sum / (w * h) - expected) < 35;
    });
  }

  function paint(id, image, canvas, family, language) {
    const panel = panels.get(id)?.panel;
    if (!panel) return false;
    const translate = language === "official" && window.ATO_THEATRE_TERMS?.bossNameTranslator?.(language);
    try {
      canvas.width = panel.width;
      canvas.height = 1650;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, panel.width, 1650);
      if (!matchesScan(ctx, panel)) return null;
      // Copy symbols before cleaning the source text. A small strip suffices.
      const strip = document.createElement("canvas");
      strip.width = 64 * Math.max(1, Object.keys(panel.glyphs).length);
      strip.height = 40;
      const icons = strip.getContext("2d");
      const glyphs = {};
      let slot = 0;
      for (const [key, [x, y, w, h]] of Object.entries(panel.glyphs)) {
        icons.drawImage(canvas, x, y, w, h, slot, 0, w, h);
        // White icons sit on textured illustration. Only transfer the ink,
        // otherwise the source rectangle casts a visible rectangular shadow.
        if (panel.regions.some(r => r.light && r.lines.some(line => line[2].includes("~" + key)))) {
          const stamp = icons.getImageData(slot, 0, w, h);
          const pixels = stamp.data;
          for (let i = 0; i < pixels.length; i += 4) {
            pixels[i + 3] = (pixels[i + 1] - 190) * 4;
            pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
          }
          icons.putImageData(stamp, slot, 0);
        }
        glyphs[key] = [slot, 0, w, h];
        slot += 64;
      }
      ctx.scale(2, 2);
      ctx.textBaseline = "middle";
      const label = [];
      for (const region of panel.regions) {
        clearInk(ctx, region);
        const { light, hit, box: [x, y] } = region;
        ctx.font = (hit ? "700 " : "400 ") + "13.5px " + family;
        ctx.textAlign = hit ? "center" : "left";
        ctx.fillStyle = hit ? "#272322" : light ? "#fffef8" : "#292720";
        ctx.shadowColor = light ? "#1c1816" : "transparent";
        ctx.shadowBlur = light ? 3 : 0;
        if (hit) ctx.fillText("每次命中", x + 41, y + 10);
        for (const [left, center, line] of region.lines) {
          const text = translate ? translate(line) : line;
          drawLine(ctx, strip, glyphs, left, center, text, family);
          label.push(text.replace(/~[a-z]/g, ""));
        }
      }
      canvas.setAttribute("aria-label", label.join(" "));
      return true;
    } catch {
      return false;
    }
  }

  window.AibpLevelPanels = { prepare, paint };
})();
