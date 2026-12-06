(() => {
  'use strict';

  const margin = 32;
  const gap = 12;
  const cardWidth = 200;
  const cardHeight = 230;
  const font = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';

  async function loadArt(src) {
    try {
      const url = new URL(src, document.baseURI);
      if (url.origin !== location.origin) return null;
      const image = new Image();
      image.src = url.href;
      await image.decode();
      return image;
    } catch {
      // Keep the equipment caption when the optional card image is missing.
      return null;
    }
  }

  async function download({ title, titan, groups }) {
    await document.fonts?.ready;
    const sources = new Set(groups.flatMap(group => group.cards.map(card => card.src)).filter(Boolean));
    const images = new Map(await Promise.all([...sources].map(async src => [src, await loadArt(src)])));
    const columns = Math.min(4, Math.max(2, ...groups.map(group => group.cards.length)));
    const width = margin * 2 + cardWidth * columns + gap * (columns - 1);
    const rows = group => Math.ceil(group.cards.length / columns);
    const height = groups.reduce((total, group) => total + 50
      + (rows(group) ? rows(group) * (cardHeight + gap) : 32), 142);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1.5, 8192 / height, Math.sqrt(15000000 / (width * height)));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法生成图片。');
    ctx.scale(canvas.width / width, canvas.height / height);

    function block(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }

    function text(value, x, y, maxWidth, size, color, weight = 500) {
      ctx.font = weight + ' ' + size + 'px ' + font;
      ctx.fillStyle = color;
      ctx.fillText(value, x, y, maxWidth);
    }

    block(0, 0, width, height, '#f5f1e8');
    block(0, 0, width, 100, '#263b35');
    text(title, margin, 45, width - margin * 2, 32, '#fff5e1', 700);
    text(titan, margin, 77, width - margin * 2, 19, '#e7d8b4');
    let y = 130;
    for (const group of groups) {
      text(group.name, margin, y, width - margin * 2, 22, '#263b35', 700);
      y += 14;
      for (const [index, card] of group.cards.entries()) {
        const x = margin + (index % columns) * (cardWidth + gap);
        const top = y + Math.floor(index / columns) * (cardHeight + gap);
        block(x, top, cardWidth, cardHeight, '#fffaf1');
        const image = images.get(card.src);
        if (image) {
          const ratio = Math.min((cardWidth - 20) / image.naturalWidth, 174 / image.naturalHeight);
          const w = image.naturalWidth * ratio;
          const h = image.naturalHeight * ratio;
          ctx.drawImage(image, x + (cardWidth - w) / 2, top + 10 + (174 - h) / 2, w, h);
        } else {
          block(x + 10, top + 10, cardWidth - 20, 174, '#e6dfd0');
          text('暂无卡图', x + 20, top + 106, cardWidth - 40, 18, '#635b4e');
        }
        text(card.name, x + 10, top + 205, cardWidth - 20, 17, '#292721', 650);
        text(card.id, x + 10, top + 222, cardWidth - 20, 13, '#635b4e');
      }
      if (!group.cards.length) text('未分配装备', margin, y + 14, width - margin * 2, 17, '#635b4e');
      y += 36 + (rows(group) ? rows(group) * (cardHeight + gap) : 32);
    }

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('图片生成失败，请重试。');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ATO-' + title + '.png';
    document.body.append(link);
    try { link.click(); }
    finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }

  window.ATO_LOADOUT_IMAGE = { download };
})();
