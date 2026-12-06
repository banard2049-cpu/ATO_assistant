(() => {
  'use strict';

  const margin = 8;
  const gap = 6;
  const groupGap = 24;
  const cardWidth = 180;
  const cardWidthMm = 41;
  const cardHeightMm = 63;
  const metersPerUnit = cardWidthMm / 1000 / cardWidth;
  const cardHeight = cardWidth * cardHeightMm / cardWidthMm;
  const printDpi = 350;
  const maxCanvasSide = 4096;
  const textInset = 8;
  const textWidth = cardWidth - textInset * 2;
  const font = 'system-ui, "Microsoft YaHei", sans-serif';
  const noteFont = `16px ${font}`;
  const noteLineHeight = 22;

  async function loadArt(src) {
    try {
      const url = new URL(src, document.baseURI);
      if (url.origin !== location.origin) return null;
      const image = new Image();
      image.src = url.href;
      await image.decode();
      return image;
    } catch {
      return null;
    }
  }

  async function setPngDensity(blob, pixelsPerMeter) {
    const physicalSize = 0x70485973; // pHYs
    const imageData = 0x49444154; // IDAT
    const chunk = new Uint8Array(21);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, 9);
    view.setUint32(4, physicalSize);
    view.setUint32(8, pixelsPerMeter);
    view.setUint32(12, pixelsPerMeter);
    chunk[16] = 1; // pixels per meter

    let crc = 0xffffffff;
    for (const byte of chunk.subarray(4, 17)) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    view.setUint32(17, crc ^ 0xffffffff);

    // PNG stores print density ahead of its image data. Replace any density supplied by the canvas encoder.
    let offset = 8;
    let replacedLength = 0;
    while (offset + 8 <= blob.size) {
      const header = new DataView(await blob.slice(offset, offset + 8).arrayBuffer());
      const type = header.getUint32(4);
      const chunkLength = header.getUint32(0) + 12;
      if (type === physicalSize) {
        replacedLength = chunkLength;
        break;
      }
      if (type === imageData) break;
      offset += chunkLength;
    }
    return new Blob([blob.slice(0, offset), chunk, blob.slice(offset + replacedLength)], { type: 'image/png' });
  }

  function wrapNotes(ctx, text) {
    const lines = [];
    for (const paragraph of text.split(/\r\n?|\n/)) {
      let line = '';
      for (const word of paragraph.trimEnd().match(/\S+|\s+/gu) || []) {
        if (ctx.measureText(line + word).width <= textWidth) {
          line += word;
          continue;
        }
        if (line.trim()) lines.push(line.trimEnd());
        line = '';
        for (const character of word.trimStart()) {
          if (line && ctx.measureText(line + character).width > textWidth) {
            lines.push(line);
            line = '';
          }
          line += character;
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  function layoutPanel(cards) {
    const paired = cards.filter(card => card.below).length;
    const columns = Math.ceil((cards.length + paired) / 2);
    let singleSlots = columns - paired;
    const top = [];
    const overflow = [];
    for (const card of cards) {
      if (card.below) top.push(card);
      else if (singleSlots > 0) {
        top.push(card);
        singleSlots -= 1;
      } else overflow.push(card.top);
    }
    let next = 0;
    // Portrait notes and back faces reserve the cell directly below their first face.
    const bottom = top.map(card => card.below || overflow[next++]);
    return { top: top.map(card => card.top), bottom, width: columns * cardWidth + (columns - 1) * gap };
  }

  async function download({ title, hero, groups }) {
    const skillIcons = hero?.skills.map(skill => skill.icon) || [];
    const cardFaces = groups.flatMap(group => group.flatMap(card => [card.front, card.back]));
    const sources = new Set([hero?.src, ...skillIcons, ...cardFaces].filter(Boolean));
    const images = new Map(await Promise.all([...sources].map(async src => [src, await loadArt(src)])));
    const sections = groups.map(group => group.map(card => {
      const front = images.get(card.front);
      const back = images.get(card.back);
      if (!front && !back) return null;
      if (card.spread && !back && front && front.naturalWidth > front.naturalHeight) {
        const seam = Math.floor(front.naturalWidth / 2);
        return {
          top: { image: front, crop: [0, 0, seam, front.naturalHeight] },
          below: { image: front, crop: [seam, 0, front.naturalWidth - seam, front.naturalHeight] },
        };
      }
      return { top: { image: front || back }, below: front && back ? { image: back } : null };
    }).filter(Boolean));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法生成图片。');
    ctx.font = noteFont;
    const notes = hero?.notes ? wrapNotes(ctx, hero.notes) : [];
    if (hero) {
      sections[0].unshift({
        top: { image: images.get(hero.src), name: hero.name, skills: hero.skills },
        below: notes.length ? { notes } : null,
      });
    }
    const panels = sections.filter(cards => cards.length).map(layoutPanel);
    if (!panels.length) throw new Error('没有可导出的配装内容。');

    const width = margin * 2 + panels.reduce((total, panel) => total + panel.width, 0) + (panels.length - 1) * groupGap;
    const secondRow = panels.some(panel => panel.bottom.some(Boolean));
    const bottomHeight = Math.max(cardHeight, notes.length * noteLineHeight + textInset * 2);
    const height = margin * 2 + cardHeight + (secondRow ? gap + bottomHeight : 0);
    const pixelsPerMeter = Math.floor(Math.min(Math.round(printDpi / 0.0254), maxCanvasSide / (Math.max(width, height) * metersPerUnit)));
    const scale = pixelsPerMeter * metersPerUnit;
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    ctx.scale(scale, scale);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width / scale, canvas.height / scale);
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#241f1a';

    function drawCell(cell, x, y) {
      if (!cell) return;
      const { image, crop, name, skills, notes } = cell;
      let imageHeight = 0;
      if (image && name) {
        const ratio = Math.min(cardWidth / image.naturalWidth, (cardHeight - 82) / image.naturalHeight);
        const w = image.naturalWidth * ratio;
        imageHeight = image.naturalHeight * ratio;
        ctx.drawImage(image, x + (cardWidth - w) / 2, y, w, imageHeight);
      } else if (crop) {
        ctx.drawImage(image, ...crop, x, y, cardWidth, cardHeight);
      } else if (image) {
        ctx.drawImage(image, x, y, cardWidth, cardHeight);
      }
      if (name) {
        ctx.font = `bold 20px ${font}`;
        ctx.textAlign = 'center';
        const nameY = y + imageHeight + textInset;
        ctx.fillText(name, x + cardWidth / 2, nameY, textWidth);
        ctx.font = `13px ${font}`;
        ctx.textAlign = 'left';
        const skillWidth = cardWidth / 3;
        const iconSize = 21;
        skills.forEach((skill, index) => {
          const column = index % 3;
          const row = Math.floor(index / 3);
          const icon = images.get(skill.icon);
          const iconWidth = icon ? iconSize + 3 : 0;
          const maxText = skillWidth - iconWidth - 4;
          const labelWidth = Math.min(ctx.measureText(skill.label).width, maxText);
          const left = x + column * skillWidth + (skillWidth - labelWidth - iconWidth) / 2;
          const top = nameY + 24 + row * 24;
          if (icon) ctx.drawImage(icon, left, top, iconSize, iconSize);
          ctx.fillText(skill.label, left + iconWidth, top + 4, maxText);
        });
      }
      if (notes) {
        ctx.font = noteFont;
        ctx.textAlign = 'left';
        notes.forEach((line, index) => ctx.fillText(line, x + textInset, y + textInset + index * noteLineHeight, textWidth));
      }
    }

    let left = margin;
    for (const [index, panel] of panels.entries()) {
      if (index > 0) {
        ctx.fillStyle = '#99918a';
        ctx.fillRect(left - groupGap / 2 - 1, margin, 2, height - margin * 2);
        ctx.fillStyle = '#241f1a';
      }
      panel.top.forEach((cell, column) => drawCell(cell, left + column * (cardWidth + gap), margin));
      panel.bottom.forEach((cell, column) => drawCell(cell, left + column * (cardWidth + gap), margin + cardHeight + gap));
      left += panel.width + groupGap;
    }

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('图片生成失败，请重试。');
    const printable = await setPngDensity(blob, pixelsPerMeter);
    const url = URL.createObjectURL(printable);
    const link = document.createElement('a');
    link.href = url;
    const filename = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().replace(/[. ]+$/, '');
    link.download = `${filename || '配装'}.png`;
    document.body.append(link);
    try { link.click(); }
    finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }

  window.ATO_LOADOUT_IMAGE = { download };
})();
