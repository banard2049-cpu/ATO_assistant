(function () {
  'use strict';

  const sourceUrl = new URL('tech_card_translations.json', document.currentScript.src);
  const preferenceKey = 'ato-tech-card-language';
  const languageEvent = 'ato-tech-card-language-change';
  const termPatterns = [
    String.raw`[\uE000-\uE0FF](?:交涉。|\s*[+−-]\d+)|[+−-]?\d+\s*[\uE000-\uE0FF]`,
    String.raw`(?:「[^」\n]+」|“[^”\n]+”)`,
    String.raw`［[^］\n]+］|(?:大恐怖|恐慌|恐惧|恐怖|剖腹|重度创伤卡|泰坦饲育|泰坦培育|巨型柱廊|真相机器|金缮法洛斯载荷|西西弗斯之泪|深海宁芙)?（[A-Za-z][^（）\n]*）`,
    String.raw`（最低为\s*0）|循环\s+[IV]+\b(?:\s*凡人资源)?|外交\s+\d+\+\s*检定|(?:顶推|拉近|强度重投)\s*(?:X|\d+)`,
    String.raw`(?:阿尔戈号命运|巴比伦债务|闪避重投|闪避加成)(?:\s*[+−-]\d+)?|播种标记\s*\d+\+：|[+−-]?\d+(?:[+−–-]\d+|\+)?(?:\s*(?:张|架|份|颗|枚|点|个|名|根|具|天|格|轮|次|页))?`,
    '西西弗斯(?:之泪|装备卡)?|阿尔戈英雄|阿尔戈号|亚特兰提斯仪器|亚特兰蒂斯|基克拉泽斯|涅墨西斯号|协力池|伊雷姆塔',
    '战斗版图|地图板块|已探索|冒险中枢总表|飞空战船|潜航战船|泰坦柱廊|回忆仓储|德尔菲种属培育|时间表(?:上)?|内蕴奥德赛|等量',
    '(?:机会|火焰|进展|空挡|希望|出血|痛苦|神浆|以太|氧气|迈达斯|绝望)?指示物|下潜|上浮|始徒|神浆',
  ];
  const protectedTerms = lineTerms();
  const thumbnailImages = new Map();
  let translations;
  let language;
  let thumbnailObserver;

  function lineTerms(titles = []) {
    const escaped = titles.map(title => title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`(${[...escaped, ...termPatterns].join('|')})`, 'u');
  }

  async function loadIconAtlas(atlas) {
    if (!atlas?.image || !atlas.sprites) return null;
    const image = new Image();
    image.src = new URL(atlas.image, sourceUrl).href;
    try { await image.decode(); }
    catch { return null; }
    return { image, sprites: atlas.sprites };
  }

  function loadTranslations() {
    if (!translations) {
      translations = fetch(sourceUrl, { cache: 'no-cache' }).then(response => response.ok ? response.json() : null).then(async data => {
        if (data?.version !== 1 || !data.cards) return null;
        const cards = new Map(Object.values(data.cards).map(card => [new URL(card.image, sourceUrl).pathname, card]));
        return { cards, atlas: await loadIconAtlas(data.iconAtlas) };
      }).catch(() => null);
    }
    return translations;
  }

  function cardLanguage() {
    if (language === undefined) {
      try { language = localStorage.getItem(preferenceKey); }
      catch { language = null; }
    }
    if (language === 'en' || language === 'zh') return language;
    return document.documentElement.dataset.atoLanguage === 'en' ? 'en' : 'zh';
  }

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  }

  function textReference(face) {
    const reference = element('details', 'tech-card-reference');
    reference.append(element('summary', '', '中英对照'));
    for (const lang of ['zh', 'en']) {
      const block = element('div', 'tech-card-reference-text');
      block.lang = lang === 'zh' ? 'zh-CN' : 'en';
      block.append(element('strong', '', face.title[lang]));
      if (face.flavor) block.append(element('em', 'tech-card-reference-flavor', face.flavor[lang]));
      for (const part of face.sections) {
        const value = part.value == null ? '' : `${lang === 'zh' ? '：' : ': '}${part.value}`;
        const text = part[lang] ?? part.en;
        const paragraph = element('p');
        const runs = window.ATOCardOverlayInk?.emphasisRuns(text, part.emphasis?.[lang], undefined, part.italics?.[lang])
          ?? [{ text }];
        for (const run of runs) {
          const inner = run.italic ? element('em', '', run.text) : run.text;
          if (run.weight === 700) {
            const strong = element('strong');
            strong.append(inner);
            paragraph.append(strong);
          } else paragraph.append(inner);
        }
        paragraph.append(value);
        block.append(paragraph);
      }
      reference.append(block);
    }
    return reference;
  }

  function bilingualExchange(part) {
    const english = part.en.split('\n').filter(line => /\s(?:»|↔|<>)\s/u.test(line));
    const chinese = part.zh.split('\n');
    const rows = chinese.slice(chinese.length - english.length);
    if (!english.length || rows.length !== english.length || !rows.every(line => /[→↔]/u.test(line))) return null;
    return {
      intro: chinese.slice(0, -rows.length).join('\n').trim(),
      rows: rows.map((zh, index) => ({ zh, en: english[index].trim().replace(/\s<>\s/gu, ' ↔ ') })),
      box: part.box,
    };
  }

  // A few white symbols (e.g. the black Power die) only exist on the scan.
  // Sample them before erasing the rules. Keep the shared atlas unchanged.
  function withPrintedIcons(atlas, original, crops) {
    if (!crops) return atlas;
    const entries = Object.entries(crops);
    const image = document.createElement('canvas');
    const top = atlas?.image.height || 0;
    image.width = Math.max(atlas?.image.width || 0, entries.reduce((n, [, box]) => n + box[2], 0));
    image.height = top + Math.max(...entries.map(([, box]) => box[3]));
    const context = image.getContext('2d');
    if (atlas) context.drawImage(atlas.image, 0, 0);
    const sprites = { ...atlas?.sprites };
    let left = 0;
    for (const [name, [x, y, width, height]] of entries) {
      const tile = context.createImageData(width, height);
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          const at = ((y + row) * original.width + x + col) * 4;
          const offset = (row * width + col) * 4;
          tile.data.fill(255, offset, offset + 3);
          tile.data[offset + 3] = (original.data[at + 1] - 65) * 1.5;
        }
      }
      context.putImageData(tile, left, top);
      sprites[name] = [left, top, width, height];
      left += width;
    }
    return { image, sprites };
  }

  function drawCard(canvas, image, face, ink, atlas) {
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height || !ink || (face.size && (width !== face.size[0] || height !== face.size[1]))) return '';
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return '';
    context.drawImage(image, 0, 0);
    const original = context.getImageData(0, 0, width, height);
    atlas = withPrintedIcons(atlas, original, face.iconCrops);
    const shortSide = Math.min(width, height);
    const titlePainted = Boolean(face.titleBox) && ink.paintTitle(context, original, face.title.zh, {
      title: face.titleBox, maxScale: 850, alignBottom: false,
    });
    const painted = [titlePainted];
    const originals = face.sections.filter(part => part.kind === 'heading' || part.kind === 'original').map(part => part.box);
    const translations = face.sections.filter(part => !part.kind);
    const exchanges = new Map(translations.map(part => [part, bilingualExchange(part)]));
    const exchangeColumns = [...exchanges.values()].filter(exchange => exchange && !exchange.intro);
    if (face.flavor) translations.unshift(face.flavor);
    for (const part of translations) {
      if (!part.box) {
        painted.push(false);
        continue;
      }
      const italic = part === face.flavor;
      const masks = part.masks || [part.box];
      const protectedAreas = originals.filter(([left, top, right, bottom]) => [part.box, ...masks].some(box =>
        box[0] < right && left < box[2] && box[1] < bottom && top < box[3]));
      const box = [...part.box];
      // Make each text row full width below any English label that crosses the top edge.
      for (const [left, top, right, bottom] of protectedAreas) {
        if (top <= box[1] && bottom > box[1] && left < box[2] && right > box[0]) box[1] = bottom;
      }
      const maxSize = Math.min(part.fontSize ?? Math.floor(shortSide * (italic ? .039 : .043)),
        Math.floor((box[3] - box[1]) * .79));
      const minSize = Math.min(maxSize, Math.max(10, Math.floor(shortSide * .020)));
      const titles = part.italics?.zh?.filter(phrase => /\p{Script=Han}/u.test(phrase));
      const exchange = exchanges.get(part);
      const layout = { protectedTerms: titles?.length ? lineTerms(titles) : protectedTerms, alignTop: part.alignTop,
        emphasis: part.emphasis?.zh, italics: part.italics?.zh, icons: part.icons, atlas, exchange,
        exchangeColumns: exchange && !exchange.intro ? exchangeColumns : null };
      painted.push(ink.paintText(context, original, part.zh, box, masks, maxSize, minSize, part.light,
        italic ? 400 : part.weight, part.erase || [8, 13], protectedAreas, italic, layout));
    }
    for (const [left, top, right, bottom] of [face.titleBox, ...originals]) {
      context.putImageData(original, 0, 0, left, top, right - left, bottom - top);
    }
    for (const part of face.sections.filter(item => item.kind === 'heading')) {
      painted.push(ink.paintCaption(context, original, part.zh, part.caption, part.captionSize ?? Math.floor(shortSide * .032)));
    }
    return painted.every(Boolean) ? 'complete' : painted.some(Boolean) ? 'partial' : '';
  }

  async function mount(img, caption) {
    if (!img || img.closest('.tech-card-localization')) return;
    const data = await loadTranslations();
    if (!data || !img.isConnected || img.closest('.tech-card-localization')) return;
    const source = new URL(img.currentSrc || img.src).pathname;
    const face = data.cards.get(source);
    if (!face) return;

    const wrapper = element('div', 'tech-card-localization');
    const controls = element('div', 'tech-card-localization-controls');
    const toggle = element('button', '', '原图');
    toggle.type = 'button';
    toggle.hidden = true;
    const notice = element('span', '', '完整译文见中英对照');
    notice.hidden = true;
    const stage = element('div', 'tech-card-localization-stage');
    const canvas = element('canvas', 'tech-card-localization-canvas');
    canvas.hidden = true;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${face.title.zh} · 中文卡面`);
    const reference = textReference(face);

    img.before(wrapper);
    controls.append(toggle, notice);
    if (caption) {
      caption.classList.add('tech-card-localization-heading');
      caption.append(controls);
    } else {
      wrapper.append(controls);
    }
    wrapper.append(stage, reference);
    stage.append(img, canvas);

    function placeCanvas() {
      canvas.style.left = `${img.offsetLeft}px`;
      canvas.style.top = `${img.offsetTop}px`;
      canvas.style.width = `${img.offsetWidth}px`;
      canvas.style.height = `${img.offsetHeight}px`;
    }

    let status = null;
    function refresh() {
      const chinese = cardLanguage() === 'zh';
      if (chinese && status === null && img.naturalWidth) {
        try { status = drawCard(canvas, img, face, window.ATOCardOverlayInk, data.atlas); }
        catch { status = ''; }
      }
      const showing = chinese && Boolean(status);
      if (showing) placeCanvas();
      canvas.hidden = !showing;
      if (status) canvas.dataset.techOverlay = status;
      if (showing) {
        img.style.visibility = 'hidden';
        img.setAttribute('aria-hidden', 'true');
      } else {
        img.style.removeProperty('visibility');
        img.removeAttribute('aria-hidden');
      }
      toggle.hidden = status === '';
      toggle.textContent = showing ? '原图' : '中文卡面';
      toggle.setAttribute('aria-pressed', String(showing));
      notice.hidden = !chinese || status === null || status === 'complete';
    }

    toggle.addEventListener('click', () => {
      language = cardLanguage() === 'zh' ? 'en' : 'zh';
      try { localStorage.setItem(preferenceKey, language); } catch { /* The in-page choice still works. */ }
      document.querySelectorAll('.tech-card-localization').forEach(card => card.dispatchEvent(new Event(languageEvent)));
    });
    wrapper.addEventListener(languageEvent, refresh);
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => {
        if (!wrapper.isConnected) observer.disconnect();
        else if (!canvas.hidden) placeCanvas();
      });
      observer.observe(img);
    }
    try { await img.decode(); }
    catch { status = ''; }
    if (wrapper.isConnected) refresh();
  }

  async function localizeThumbnail(img) {
    const data = await loadTranslations();
    if (!data || !img.isConnected) return;
    const source = new URL(img.currentSrc || img.src).pathname;
    const face = data.cards.get(source);
    if (!face) return;

    let preview = thumbnailImages.get(source);
    if (!preview) {
      try {
        await img.decode();
        if (!img.isConnected) return;
        const card = document.createElement('canvas');
        if (drawCard(card, img, face, window.ATOCardOverlayInk, data.atlas) !== 'complete') return;

        const smaller = document.createElement('canvas');
        const scale = Math.min(1, 320 / Math.min(card.width, card.height));
        smaller.width = Math.round(card.width * scale);
        smaller.height = Math.round(card.height * scale);
        const context = smaller.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(card, 0, 0, smaller.width, smaller.height);
        preview = smaller.toDataURL('image/webp', .89);
        thumbnailImages.set(source, preview);
      } catch {
        return;
      }
    }
    img.style.aspectRatio = face.size.join(' / ');
    img.src = preview;
    img.alt = `${face.title.zh} · 中文卡面`;
    img.dataset.techThumbnail = 'zh';
  }

  function mountThumbnails(images) {
    thumbnailObserver?.disconnect();
    if (!images.length || document.documentElement.dataset.atoLanguage === 'en') return;
    if (typeof IntersectionObserver !== 'function') {
      for (const img of images) void localizeThumbnail(img);
      return;
    }
    thumbnailObserver ??= new IntersectionObserver((entries, observer) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting && target.isConnected) continue;
        observer.unobserve(target);
        if (target.isConnected) void localizeThumbnail(target);
      }
    }, { rootMargin: '100px' });
    for (const img of images) thumbnailObserver.observe(img);
  }

  window.ATOTechCardLocalization = { mount, mountThumbnails };
})();
