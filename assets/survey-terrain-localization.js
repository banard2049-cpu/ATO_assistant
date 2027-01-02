/*
 * 遭遇步骤「下次战斗特殊板块」三语映射表（民间翻译 / 官方翻译 / English）。
 *
 * 数据来源：
 * - 地形名：ss/terrain-data.js（terrainCardNames）与 assets/ato-terms.js（survey-record，源自 official-assets/terrain-cards/）
 * - 分支中枢与冒险箱名（民间）：story/data/storybook-data.js（C1–C5）
 * - 分支中枢与冒险箱名（官中）：assets/ato-terms.js（survey-record，源自 story/data/storybook-official-data.js，C1–C3；C4–C5 尚无官中时沿用民间译名）
 *
 * 每条格式为 [民间中文]（两者相同时）或 [民间中文, 官中]。
 */
(() => {
  const TERRAINS = {
    "Abandoned Temple": ["废弃神庙"],
    "Ambrosia Cloud": ["神浆云"],
    "Ambrosia Elephant": ["神浆铁象","神浆巨象"],
    "Black Abyss": ["黑暗深渊"],
    "Black Lake": ["黑色冻湖","黑色湖泊"],
    "Cyclops Trap": ["独眼巨人陷阱"],
    "Giant Shell": ["塞壬居壳","巨型贝壳"],
    "Graveyard of the Frail": ["弱者的集落","脆弱者坟场"],
    "Hyperborean Ruins": ["冻土遗迹","北方乐土遗迹"],
    "Irem City": ["伊雷姆城市"],
    "Krypteia Outpost": ["克里普提前哨"],
    "Maze Outcrop": ["迷宫露头","迷阵露头层"],
    "Minos Manos Unit": ["米诺斯劏盘单元","米诺斯建筑单元"],
    "School of Creatures": ["生物群"],
    "Spot of Nothingness": ["虚无点","虚无场地"],
    "Trench": ["海沟"],
    "Trireme Graveyard": ["沉船墓地"],
    "Windblighted Fleet": ["风疫舰队"],
    "Wishstorm": ["愿望风暴"],
  };

  const HUBS = {
    "A Land Thrice-Cursed": ["三重诅咒之地"],
    "Aristotle's Promise": ["亚里士多德的承诺"],
    "Beyond the Law of Bargains": ["超越契约法则"],
    "Can't Go Back": ["无法回头","回头无望"],
    "Children of the Sun": ["太阳之子","烈日之子"],
    "Coming Of Age": ["步入成熟","异时代降临"],
    "Consider the Ant": ["凝视蝼蚁","何为蝼蚁"],
    "Death Before Dishonor": ["宁为玉碎，不为瓦全"],
    "Dreams Laid Bare": ["暴露的梦境","赤裸的梦想"],
    "Equality for All": ["公正惠众"],
    "Fated Conundrum": ["宿命的谜题","宿命的迷境"],
    "From the Ashes": ["尘归尘土归土","死灰复燃"],
    "Half-lives of Truths": ["真理的半衰期"],
    "Hidden in Plain Sight": ["隐匿于众目睽睽之下","暗藏于世"],
    "Intended Purpose": ["初始目标","勿忘初心"],
    "Man of Purpose": ["目标明确的人","心怀目标之人"],
    "Misery Industry": ["痛苦产业","苦难工业"],
    "Of Wax And Promises": ["蜡与承诺"],
    "Parable of the Butterfly": ["蝴蝶寓言"],
    "Pieces and Wholes": ["部分与整体"],
    "Plight of the People": ["人民的困境"],
    "Road Less Travelled": ["鲜为人知的路","未选之路"],
    "Sin of the Fathers": ["父辈们的罪孽","父辈之罪"],
    "Tears of a Minotaur": ["米诺陶洛斯之泪"],
    "The Crescent and the Full Moon": ["新月与满月"],
    "The Flesh Is Weak": ["血肉之躯的软弱"],
    "The Greater Good": ["大义"],
    "The One You Don't": ["你所不选之人"],
    "The Other Thermopylae": ["另一场温泉关之战","别样的温泉关"],
    "The Salt Road": ["盐路"],
    "Truth to Weakness": ["真相映照弱点","弱者的真相"],
    "Uneasy Rests the Head": ["不安的头颅","必承其重"],
    "What We Left Behind": ["我们身后留下的","遗留问题"],
    "Whatever the Cost": ["不惜一切代价"],
    "When the Land Meets the Sea": ["当陆地与海洋相遇","山海之交"],
    "Windfall": ["意外之财"],
  };

  const HUB_ID_TO_EN = {
    "a-land-thrice-cursed": "A Land Thrice-Cursed",
    "aristotles-promise": "Aristotle's Promise",
    "beyond-the-law-of-bargains": "Beyond the Law of Bargains",
    "cant-go-back": "Can't Go Back",
    "children-of-the-sun": "Children of the Sun",
    "coming-of-age": "Coming Of Age",
    "consider-the-ant": "Consider the Ant",
    "death-before-dishonor": "Death Before Dishonor",
    "dreams-laid-bare": "Dreams Laid Bare",
    "equality-for-all": "Equality for All",
    "fated-conundrum": "Fated Conundrum",
    "from-the-ashes": "From the Ashes",
    "halflives-of-truths": "Half-lives of Truths",
    "hidden-in-plain-sight": "Hidden in Plain Sight",
    "intended-purpose": "Intended Purpose",
    "man-of-purpose": "Man of Purpose",
    "misery-industry": "Misery Industry",
    "of-wax-and-promises": "Of Wax And Promises",
    "parable-of-the-butterfly": "Parable of the Butterfly",
    "pieces-and-wholes": "Pieces and Wholes",
    "plight-of-the-people": "Plight of the People",
    "road-less-travelled": "Road Less Travelled",
    "sin-of-the-fathers": "Sin of the Fathers",
    "tears-of-a-minotaur": "Tears of a Minotaur",
    "the-crescent-and-the-full-moon": "The Crescent and the Full Moon",
    "the-flesh-is-weak": "The Flesh Is Weak",
    "the-greater-good": "The Greater Good",
    "the-one-you-dont": "The One You Don't",
    "the-other-thermopylae": "The Other Thermopylae",
    "the-salt-road": "The Salt Road",
    "truth-to-weakness": "Truth to Weakness",
    "uneasy-rests-the-head": "Uneasy Rests the Head",
    "what-we-left-behind": "What We Left Behind",
    "whatever-the-cost": "Whatever the Cost",
    "when-the-land-meets-the-sea": "When the Land Meets the Sea",
    "windfall": "Windfall",
  };

  const BOXES = {
    "... That Knew No Mercy": ["无情终章","……它毫不容情"],
    "A City Made of Riddles": ["谜语之城"],
    "A Drone's Reward": ["无名者的奖赏","蝼蚁的回报"],
    "A Fork in the Road": ["岔路"],
    "A Knife So Sharp": ["锋利的刀","锋利的尖刀"],
    "A Light in the Dark": ["黑暗中的光明","黑夜鬼火"],
    "A Peace for Our Aeon": ["属于我们时代的和平","当代永世的和平"],
    "A Peculiar Vessel": ["奇特的船只","古怪的舰船"],
    "A War Out There": ["外面的战争","战争的序曲"],
    "A Way Back": ["回家的路","归去之路"],
    "A Way Out": ["一条出路"],
    "Absent Hunger": ["缺席的渴望","荒芜的渴求"],
    "Abyss Horizon": ["深渊地平线"],
    "Abyssdwellers": ["深渊居民","深渊居住者"],
    "Against the Wall": ["四面楚歌"],
    "Agōgē": ["斯巴达教育","战育"],
    "Among Broken Pottery and Trampled Grapes": ["在破碎的陶器和被践踏的葡萄中","破碎的瓦片与被践踏的葡萄"],
    "An Oath to Take": ["誓言","立誓"],
    "Any Means Necessary": ["不择手段"],
    "Ariadne's Love": ["阿里阿德涅的爱"],
    "Armorers": ["军械师","兵械工厂"],
    "Ascension": ["晋升","升天"],
    "Ashes of Cydonia": ["昔兰尼的灰烬","基多尼亚的灰烬"],
    "Balance of Power": ["权力平衡","权力之争"],
    "Balance of Terror": ["恐怖的平衡","恐怖的平和"],
    "Beachhead": ["滩头阵地"],
    "Between Two Fires": ["腹背受敌","左右为难"],
    "Birthright": ["与生俱来的权利"],
    "Bitter Seeds": ["苦涩的种子"],
    "Black Veins": ["黑色脉络","黑色血管"],
    "Bloody Butterfly": ["Α 血腥蝴蝶","血色蝴蝶"],
    "Bones of the Past": ["过去的骨骸","往日之骨"],
    "Breath of the Grave": ["坟墓吐息","坟墓之息"],
    "Breathe Sky Again": ["再次呼吸天空"],
    "Burn It Down": ["焚尽一切","燃烧殆尽"],
    "Burn Marks": ["灼烧的痕迹"],
    "Canal Runners": ["运河奔跑者","运河奔行者"],
    "Cancel the Eschaton": ["取消终末灾厄","消除末世"],
    "Challenge the Sun": ["挑战太阳","挑战烈日"],
    "Changing of the Guard": ["卫队交接","新的守卫"],
    "Cicadas Go Silent": ["蝉声寂静"],
    "Closure": ["终结"],
    "Cold": ["寒冷"],
    "Comes a Savior": ["救世主降临"],
    "Coming of Age": ["步入成熟","异时代降临"],
    "Concede to Shadow": ["屈服于阴影","投靠暗影"],
    "Cornerstone of Bones": ["白骨基石","尸骨基石"],
    "Corrective Justice": ["矫正正义"],
    "Cost of Freedom": ["自由的代价"],
    "Cost of Progress": ["进步的代价"],
    "Cracks Beneath Your Feet": ["脚下的裂缝"],
    "Crippled Chrysalis": ["残破蛹壳","残破的蝶蛹"],
    "Crosscurrent": ["逆流","水流交汇"],
    "Cult of the Bull": ["公牛崇拜","公牛教派"],
    "Cult of the Fallen Sun": ["陨落太阳的信徒","陨落烈日教派"],
    "Cultural Liberation": ["文化解放"],
    "Daedalus's Failsafe": ["代达罗斯的故障保护","第达罗斯的保护装置"],
    "Dark Waters": ["Α 黑暗之水","黑水"],
    "Dead Weight": ["无用的负担"],
    "Dead-end Futures": ["死胡同的未来","无望的未来"],
    "Death Seizures": ["死亡的阵痛","亡命抓捕"],
    "Decimation": ["大屠杀","十一抽杀律"],
    "Defeated by Victory": ["胜利的失败","因胜而败"],
    "Deluge of Wishes": ["愿望洪流"],
    "Discarded": ["遗弃"],
    "Distributive Injustice": ["分配不公"],
    "Divine Law": ["神圣律法","神界的律法"],
    "Doomed Pasts": ["注定的过去"],
    "Downed": ["击落"],
    "Drag of Years": ["岁月的拖累"],
    "Dream of the Maw": ["吞噬之渊的梦","巨口之梦"],
    "Erasing History": ["抹去历史","抹除历史"],
    "Eternal Vow": ["永恒的誓言"],
    "Eviction": ["驱逐"],
    "Face of the Enemy": ["敌之面目","敌人的面目"],
    "False Prophet": ["假先知"],
    "Father Fear": ["恐惧之父"],
    "Fertile Ashes": ["肥沃的灰烬"],
    "Fishers of Mortals": ["凡人的渔夫"],
    "Flashback": ["闪回"],
    "Food Farm": ["食物农场"],
    "Forced Perspective": ["强制透视","透视错觉技巧"],
    "Forgiving Child": ["宽恕的孩子","宽容的孩子"],
    "Forsaken Aegises": ["被遗弃的神盾","荒弃的神盾"],
    "Friend of Theseus": ["忒修斯之友","忒修斯的旧友"],
    "Gatekeepers": ["守门人"],
    "Gears of Progress": ["进步的齿轮","前进的齿轮"],
    "Gilded Cage": ["镀金的牢笼","镀金囚笼"],
    "Gilded Fundament": ["镀金根基"],
    "Good Deeds": ["善行"],
    "Graveyard of Finite Chances": ["有限机会的坟墓","有限机遇的坟场"],
    "He Who Is Without Sin": ["无罪之人"],
    "Headwind": ["逆风"],
    "Helios's Halo": ["赫利俄斯的光环","赫利俄斯的光晕"],
    "Heroes Mandate": ["英雄的使命"],
    "Homefront": ["后方","后方的前线"],
    "Hooves and Saints": ["蹄与圣徒","牛蹄与圣徒"],
    "Hyperborean Apocrypha": ["冻土人伪经","北方乐土伪经"],
    "In Too Deep": ["深陷其中"],
    "Indivisible": ["不可分割"],
    "Inevitable": ["不可避免","无可辩驳"],
    "Infinite Rope": ["无限的绳索"],
    "Innocent As Serpents": ["如蛇般纯真"],
    "Invaluable Nothings": ["无价的虚无"],
    "Inviable Salvation": ["不可行的救赎"],
    "Justice of War": ["战争的正义"],
    "Kiln of Nations": ["民族的熔炉"],
    "Konstantinos": ["康斯坦丁诺斯"],
    "Last Stand": ["最后一战","背水一战"],
    "Last and Holiest of Knights": ["最后与最神圣的骑士"],
    "Law Writ in Stone": ["铭刻于石的律法"],
    "Leaded Ceiling": ["铅制天花板"],
    "Lesser Evil": ["较小的邪恶"],
    "Lie of the Labyrinth": ["迷宫的谎言"],
    "Life of Theseus": ["忒修斯的一生","忒修斯的生平"],
    "Living Fossils": ["活化石"],
    "Market Forces": ["6 市场力量","市场力量"],
    "Matter of Survival": ["生存问题"],
    "Maws of Byzantion": ["4 拜占庭之颚","拜占庭巨口"],
    "Mazed Forest": ["迷宫森林","迷阵森林"],
    "Mazed Hull": ["迷宫化的船体","船体上的迷阵"],
    "Mazed Tree": ["迷宫之树","迷阵之树"],
    "Merchants of Death": ["死神掮客","死亡商人"],
    "Merchants of Hope": ["希望的商人","希望商人"],
    "Minotaurites": ["米诺陶洛斯信徒"],
    "Moon in the Palm of Their Hand": ["他们手中的月亮"],
    "Moonflowers": ["月亮花"],
    "Mouthpiece": ["代言人"],
    "Nation of Ships": ["船之国度","船上的国家"],
    "Needs of the Many": ["众人的需要"],
    "Night Dive": ["夜潜"],
    "Night Trade": ["夜晚交易","黑夜贸易"],
    "No More Tales": ["不再有故事"],
    "Numbers Game": ["数字游戏"],
    "Olive Branches": ["橄榄枝"],
    "Olympian Commandment": ["奥林匹亚戒律","奥林匹斯诫条"],
    "Oracles Go Silent": ["神谕沉默","沉默的神谕者"],
    "Orphaned by the Minotaur": ["米诺陶洛斯的孤儿","米诺陶洛斯的遗孤"],
    "Path of Regret": ["悔恨之路"],
    "Path of the Truthsayer": ["真相诉说者之路"],
    "Peace of Mind": ["心灵的平静","内心的安宁"],
    "People of Burden": ["负重之人","负重的民族"],
    "People of the Herds": ["牧群之人","游牧民族"],
    "Phantom Pain": ["幻痛"],
    "Pitiful of the Sun": ["太阳的怜悯","悲悯烈日"],
    "Point of No Return": ["不归路"],
    "Poseidon's Gift": ["波塞冬的礼物"],
    "Price of a Promise": ["承诺的代价"],
    "Primacy": ["首要地位"],
    "Prisoners": ["囚徒"],
    "Prodigal Father": ["浪子回头","浪荡的父亲"],
    "Ridge of Wishes": ["愿望山脊"],
    "Right to Life": ["生存权"],
    "Rise and Fall": ["兴衰","飞天和坠落"],
    "Rites and Wrongs": ["仪式与错误","是非仪式"],
    "Rule of Nations": ["治国之道","国家法则"],
    "Runs Deep": ["深入虎穴","旧恨难消"],
    "Salvific Measures": ["救赎措施"],
    "Sand and Stone": ["沙与石"],
    "Scales": ["天秤"],
    "Secretkeeper": ["秘密守护者"],
    "Senseless Chain": ["无谓的枷锁"],
    "Shadowplay": ["影中之戏","暗影诡计"],
    "Siege Eternal": ["永恒之围","永恒围城"],
    "Sigh of the World": ["世界的叹息"],
    "Sky Lantern": ["天灯"],
    "Slaves of War": ["战争奴隶"],
    "So Spoke the Truthsayer": ["真相诉说者如是说"],
    "Son of His Father": ["吾父之子","父与子"],
    "Sowing": ["播种"],
    "Sowing and Reaping": ["播种与收获","种瓜得瓜，种豆得豆"],
    "Stalked by the Maze": ["迷宫的追捕","迷阵的追击"],
    "Stealing the Wind": ["窃风"],
    "Stewards": ["管家","理事会"],
    "Submission and Assent": ["服从与同意","迫从与赞成"],
    "Surface": ["表面"],
    "Synoikismos": ["共同体","塞诺西辛"],
    "Tekton": ["泰克同"],
    "Terror Theory": ["恐惧理论","恐惧管理理论"],
    "That Dragon": ["那条巨龙"],
    "Thaw and Frost": ["解冻与冰霜","霜融与霜冻"],
    "The Alluring Call": ["诱人的召唤","诱人的呼唤"],
    "The Babylonian Conquest": ["巴比伦征服"],
    "The Catch": ["捕获","网中物"],
    "The Code of Kroisos": ["克罗伊索斯法典"],
    "The Dim": ["黯淡","阴霾"],
    "The Drowned Truth": ["溺亡的真相"],
    "The Fairness Instinct": ["公平本能"],
    "The Feast": ["盛宴","饕餮"],
    "The Flute Player": ["吹笛人"],
    "The Ghost People": ["幽灵人"],
    "The Golden Mean": ["黄金平均"],
    "The Grand Exchange": ["2 盛大交易"],
    "The Great Hunt": ["伟大的狩猎"],
    "The Great Need": ["伟大的需求"],
    "The Hand You Were Dealt": ["你被发到的牌"],
    "The Hand You're Dealt": ["命定之手","手中的牌"],
    "The Hand that Feeds": ["供养之手","供养之人"],
    "The Hands of Minos": ["米诺斯之手"],
    "The Insider": ["内线"],
    "The Just War": ["正义之战","正义的战争"],
    "The Last Goodbye": ["最后的告别","最后的道别"],
    "The Last Great People": ["最后的伟人","最后的伟大民族"],
    "The Living and the Dead": ["生者与死者"],
    "The Long Dark": ["漫漫长夜","黑海茫茫"],
    "The Minos-branded": ["被米诺斯烙印的人","米诺斯的烙印"],
    "The Old Shepherd": ["老牧羊人"],
    "The Once Was An Empire...": ["昔日帝国","曾经，有个帝国……"],
    "The Pilgrimage": ["朝圣之旅"],
    "The Push and Pull": ["推与拉"],
    "The Sea Recedes": ["海退"],
    "The Siege of Babylon": ["巴比伦之围"],
    "The Song of Seisachtheia": ["解负令之歌"],
    "The Spirit Is Willing": ["精神是愿意的"],
    "The Taking": ["掠夺","收获"],
    "The Thousandth Ship": ["千帆之城","倾国红颜"],
    "The Wasting": ["衰竭"],
    "The Weight of Obligations": ["义务的重担"],
    "The Wind Changes": ["风向转变"],
    "Theseus's Light": ["忒修斯之光"],
    "Theseus's Shadow": ["忒修斯之影"],
    "Those Who Are Broken": ["那些破碎之人"],
    "Those Who Live": ["生者","活着的人们"],
    "Thoughts to Things": ["思想化为现实"],
    "Till Death": ["至死方休","至死不渝"],
    "To Right All Wrongs": ["纠正所有错误","拨乱反正"],
    "To Walk a Mile": ["跬步之路","感同身受"],
    "Towers of Silence": ["寂静之塔"],
    "Tragedy of Kath": ["卡思的悲剧"],
    "Trial by Bull": ["公牛审判","公牛的审判"],
    "Truth to Power": ["真相映照权力","强者的真相"],
    "Truth to Weakness": ["真相映照弱点","弱者的真相"],
    "Turf Laws": ["地盘之争","地盘法"],
    "Ungraspable Immensity": ["难以把握的巨大"],
    "Unshackled": ["解脱束缚","解除桎梏"],
    "Uprooting": ["连根拔起"],
    "Virgins for the Horned": ["角之少女","牛角下的孩童"],
    "Waning of the Light": ["光之衰退","消逝的光芒"],
    "War Games": ["战争游戏"],
    "War Within": ["内战","内部战争"],
    "Waste Not": ["物尽其用"],
    "Wayward": ["任性","寄人篱下"],
    "We Are Forever": ["我们永恒"],
    "Weaponized Misery": ["武器化的苦难","苦难武器"],
    "When All the Walls Have Fallen": ["当所有城墙倒塌时"],
    "Whence the Wind Blows": ["风从何来"],
    "Where All the Ships Go": ["所有船只的归宿"],
    "Wild at Heart": ["狂野之心"],
    "Withered Tree": ["枯萎之树","凋零的家谱"],
    "Witness of Minos": ["米诺斯的目击者"],
    "Words of Love": ["爱的言语","情书"],
    "Wreck": ["残骸"],
    "Zero Praxis": ["零实践"],
  };

  const HUB_BOXES = {
    "Death Before Dishonor": { "Changing of the Guard": ["卫队换防"] },
    "Dreams Laid Bare": { "Changing of the Guard": ["卫队交接","新的守卫"] },
  };

  function pickPair(pair, mode) {
    if (!pair) return "";
    return mode === "official" ? (pair[1] || pair[0]) : pair[0];
  }

  function localizeZone(rawZone, mode) {
    const zone = String(rawZone || "").trim();
    if (!zone) return "";
    if (mode === "en") return ` ${zone}`;
    const inner = zone.match(/^\(Inner\s+(\d+)\)$/i);
    if (inner) return `（内圈${inner[1]}）`;
    const outer = zone.match(/^\(Outer\s+(\d+)\)$/i);
    if (outer) return `（外圈${outer[1]}）`;
    if (/^\((?:IX4|1[x×]4)\)$/i.test(zone)) return "（1×4）";
    return ` ${zone}`;
  }

  function localizeTerrain(rawTerrain, mode = "fan") {
    const text = String(rawTerrain || "").trim();
    if (!text) return "";
    if (mode === "en") return text;
    const match = text.match(/^(.*?)\s*(\([^)]*\))\s*$/);
    const base = (match ? match[1] : text).trim();
    const zone = match ? match[2] : "";
    const pair = TERRAINS[base];
    const localizedBase = pair ? pickPair(pair, mode) : base;
    return `${localizedBase}${localizeZone(zone, mode)}`;
  }

  function resolveHubEn(hub, hubId) {
    const direct = String(hub || "").trim();
    if (direct && HUBS[direct]) return direct;
    const byId = HUB_ID_TO_EN[String(hubId || "").trim()];
    return byId || direct;
  }

  function localizeHub(hub, hubId = "", mode = "fan") {
    const en = resolveHubEn(hub, hubId);
    if (!en) return "";
    if (mode === "en") return en;
    const pair = HUBS[en];
    return pair ? pickPair(pair, mode) : en;
  }

  function localizeBoxTitle(rawTitle, hubEn = "", mode = "fan") {
    const title = String(rawTitle || "").trim();
    if (!title) return "";
    if (mode === "en") return title;
    const scoped = hubEn && HUB_BOXES[hubEn]?.[title];
    const pair = scoped || BOXES[title];
    return pair ? pickPair(pair, mode) : title;
  }

  function localizeSource(rawSource, hub = "", hubId = "", mode = "fan") {
    const source = String(rawSource || "").trim();
    if (!source) return "";
    if (mode === "en") return source;
    const hubEn = resolveHubEn(hub, hubId);
    const parts = source.split(" · ").map((part) => part.trim()).filter(Boolean);
    if (!parts.length) return "";
    if (parts.length === 1) return localizeBoxTitle(parts[0], hubEn, mode);
    const last = parts.pop();
    return [...parts, localizeBoxTitle(last, hubEn, mode)].join(" · ");
  }

  function formatForMode(record, mode) {
    const terrainText = localizeTerrain(record?.terrain, mode);
    if (!terrainText) return "";
    const hubText = localizeHub(record?.hub, record?.hubId, mode);
    const sourceText = localizeSource(record?.source, record?.hub, record?.hubId, mode);
    const origin = [hubText, sourceText].filter(Boolean).join(" · ");
    if (mode === "en") {
      return `${terrainText}${origin ? `, Source: ${origin}` : ""}.`;
    }
    return `${terrainText}${origin ? `，来源：${origin}` : ""}。`;
  }

  function formatNextBattleTerrainReminder(record) {
    return {
      fan: formatForMode(record, "fan"),
      official: formatForMode(record, "official"),
      en: formatForMode(record, "en"),
    };
  }

  window.ATO_SURVEY_TERRAIN_LOCALIZATION = {
    TERRAINS,
    HUBS,
    HUB_ID_TO_EN,
    BOXES,
    HUB_BOXES,
    localizeTerrain,
    localizeHub,
    localizeBoxTitle,
    localizeSource,
    formatNextBattleTerrainReminder,
  };
})();
