(() => {
  'use strict';

  const catalog = [
    { id: "odys", en: "Odys Zero", zh: "奥德修斯·零", portrait: "argonaut_01_odys.png" },
    { id: "circe", en: "Circegard", zh: "喀耳刻卫", portrait: "argonaut_02_circe.png" },
    { id: "phenelope", en: "Phenelope", zh: "珀涅罗珀", portrait: "argonaut_03_phenelope.png" },
    { id: "telebac", en: "Telebacchus", zh: "忒勒巴科斯", portrait: "argonaut_04_telebac.png" },
    { id: "herakleides", en: "Herakleides", zh: "赫拉克莱德斯", portrait: "argonaut_05_herakleides.png" },
    { id: "olympia", en: "Olympia", zh: "奥林匹亚", portrait: "argonaut_06_olympia.png" },
    { id: "leocules", en: "Leocules", zh: "莱奥库勒斯", portrait: "argonaut_07_leocules.png" },
    { id: "raz", en: "Raz", zh: "拉兹", portrait: "argonaut_08_raz.png" },
    { id: "fisher", en: "Fisher", zh: "费舍尔", portrait: "argonaut_09_fisher.png" },
    { id: "hypatia", en: "Hypatia", zh: "希帕提亚", portrait: "argonaut_17_hypatia.png" },
    { id: "anakreon", en: "Anakreon", zh: "阿纳克里翁", portrait: "argonaut_18_anakreon.png" },
    { id: "anathea", en: "Anathea", zh: "安纳忒亚", portrait: "argonaut_19_anathea.png" },
    { id: "orphan", en: "Orphan", zh: "DMT的孤儿", portrait: "argonaut_20_orphan.png" },
    { id: "aster", en: "Aster", zh: "阿斯特", portrait: "argonaut_21_aster.png" },
    { id: "dastan", en: "Dastan", zh: "达斯坦", portrait: "argonaut_22_dastan.png" },
    { id: "aktisaeos", en: "Aktisaeos", zh: "阿克提赛俄斯", portrait: "argonaut_23_aktisaeos.png" },
    { id: "oleander", en: "Oleander", zh: "欧利安德", portrait: "argonaut_24_oleander.png" },
    { id: "omorfos", en: "Omorfos", zh: "欧莫弗斯", portrait: "argonaut_25_omorfos.png" },
    // 未命名头像仍可在记录表中选择，再为英雄自定义名称。
    { id: "blank10", en: "Unnamed Slot 10", zh: "未命名 10", unnamed: true, portrait: "argonaut_10_blank.png" },
    { id: "blank11", en: "Unnamed Slot 11", zh: "未命名 11", unnamed: true, portrait: "argonaut_11_blank.png" },
    { id: "blank12", en: "Unnamed Slot 12", zh: "未命名 12", unnamed: true, portrait: "argonaut_12_blank.png" },
    { id: "blank13", en: "Unnamed Slot 13", zh: "未命名 13", unnamed: true, portrait: "argonaut_13_blank.png" },
    { id: "blank14", en: "Unnamed Slot 14", zh: "未命名 14", unnamed: true, portrait: "argonaut_14_blank.png" },
    { id: "blank15", en: "Unnamed Slot 15", zh: "未命名 15", unnamed: true, portrait: "argonaut_15_blank.png" },
    { id: "blank16", en: "Unnamed Slot 16", zh: "未命名 16", unnamed: true, portrait: "argonaut_16_blank.png" },
  ];
  const byId = new Map(catalog.map(argonaut => [argonaut.id, argonaut]));
  const directory = new URL('assets/', document.currentScript.src);

  window.ATO_ARGONAUT_PORTRAITS = {
    catalog,
    src(id, customPortrait) {
      if (byId.get(id)?.unnamed && typeof customPortrait === 'string'
          && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(customPortrait)) {
        return customPortrait;
      }
      const portrait = byId.get(id)?.portrait;
      return portrait ? new URL(portrait, directory).href : '';
    },
    displayName(hero) {
      return hero.customName || byId.get(hero.argonaut)?.zh || hero.playerName || '新英雄';
    },
  };
})();
