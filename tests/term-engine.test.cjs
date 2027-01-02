/*
 * 术语引擎本身的回归（assets/term-language.js）。
 *
 * 引擎按「从左往右最长命中」套用术语，而且只作用于原文：一条术语写进去的译文不会再被
 * 别的条目改写。以前是「按 from 长度倒序逐条 split/join」，于是短条目会把长条目刚写出来
 * 的官方名再改一遍——这份测试把当时踩到的几处都钉住：
 *   Market Forces 的官方名「市场力量」被「力量 => 狂怒」改成「市场狂怒」；
 *   Cyclops Trap 的官方名「独眼巨人陷阱」被「独眼巨人 => 无眼巨人」改成「无眼巨人陷阱」；
 *   主线 C3 的「阿尔戈号命运耗尽」被「阿尔戈号命运 => 阿尔戈命运」改掉；
 *   航行时间线的「循环纪 III」被「循环 => 故事集」改成「故事集纪 III」；
 *   「赫尔墨斯弩炮枪」被「弩炮 => 弩炮枪」加成「赫尔墨斯弩炮枪枪枪」。
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { createEngine } = require('./helpers/term-language.cjs');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const sandbox = { window: {} };
require('node:vm').runInNewContext(read('assets/ato-terms.js'), sandbox);
const terms = sandbox.window.ATO_TERMS;

const surveyScope = '[data-term-scope~="survey-record"]';
const stepScope = '[data-term-scope~="step-constants"]';
// 与 assets/english-terms.js 的 scoped 条目同一组宿敌选择器；作用域名要和词表里
// 写的那一整串一致，引擎才会在 closest() 命中后启用这组条目。
const bossScope = '#enemyTracks, .boss-search-results, #boss-title';
const engine = createEngine(terms);

test('轮回术语采用故事集 III 官方译名，民间译名仍可保留', () => {
  const fan = createEngine(terms, false);
  for (const [source, official] of [
    ['轮回长度', '轮回时长'], ['轮回端点', '轮回结束'],
    ['凝固时光', '冰封时间'], ['时光筒仓', '时间筒仓'],
    ['轮回生存', '轮回求生'], ['时间之帆', '时光船帆'],
    ['高级时间对策', '高级时间方案'], ['时间对策', '时间方案'],
  ]) {
    assert.equal(engine.translate(source), official);
    assert.equal(fan.translate(source), source);
  }
});

test('官方外交关系采用记录表卡面译名且只影响外交显示', () => {
  const scope='.diplomacy-row, .exploration-faction-status, .exploration-settle';
  const fan=createEngine(terms,false);
  for(const [source,official] of [
    ['开战(-3)','交战(-3)'],['恶劣(-2)','敌对(-2)'],['交恶(-1)','不和(-1)'],
    ['中立(0)','中立(0)'],['友善(+1)','友好(+1)'],['结盟(+2)','结盟(+2)'],
    ['At War · 开战','交战'],['Denounced · 谴责','敌对'],['Unfriendly · 不友善','不和'],
    ['Neutral · 中立','中立'],['Friendly · 友善','友好'],['Allied · 结盟','结盟'],
    ['隐藏(-1)','隐匿(-1)'],['怀疑(0)','猜忌(0)'],
  ]) {
    assert.equal(engine.translate(source,[scope]),official);
    assert.equal(fan.translate(source,[scope]),source);
  }
  assert.equal(engine.translate('恶劣天气下开战'), '恶劣天气下开战');
  assert.equal(engine.translate('归顺(-3)',[scope]),'归顺(-3)');
  assert.equal(engine.translate('隐藏线索，怀疑动机'),'隐藏线索，怀疑动机');
});

test('译文不会被别的条目二次改写', () => {
  assert.equal(engine.translate('Market Forces', [surveyScope]), '市场力量');
  assert.equal(engine.translate('Cyclops Trap', [surveyScope]), '独眼巨人陷阱');
  assert.equal(engine.translate('阿尔戈号命运失败', [stepScope]), '阿尔戈号命运耗尽');
  assert.equal(engine.translate('赫尔墨斯弩炮'), '赫尔墨斯弩炮枪');
  assert.equal(engine.translate('命运守护者'), '命运保险器');
  assert.equal(engine.translate('永恒誓言'), '永恒誓约');
});

test('派系名「独眼巨人」不会被宿敌旧名顶成「无眼巨人」', () => {
  // 官方 App 1.1.22 里是两个词：f_cyclopes 派系 = 独眼巨人，core_cyclonus 宿敌 =
  // 无眼巨人（见 assets/english-terms.js）。旧名替换只进宿敌区域（#enemyTracks），
  // 地图/记录表/AIBP 的派系标签、「独眼巨人的…」形容词和独眼巨人装备都得保持原样。
  assert.equal(engine.translate('独眼巨人'), '独眼巨人');
  assert.equal(engine.translate('独眼巨人', [bossScope]), '无眼巨人');
  assert.equal(engine.translate('独眼巨人：同盟（+2 或更好）'), '独眼巨人：同盟（+2 或更好）');
  assert.equal(engine.translate('独眼巨人的许珀里翁神殿'), '独眼巨人的许珀里翁神殿');
  assert.equal(engine.translate('独眼巨人的，神器'), '独眼巨人的，神器');
  assert.equal(engine.translate('独眼巨人装备'), '独眼巨人装备');
  // 宿敌自己的条目、以及科技树条件与核心资源名，照旧用官名。
  assert.equal(engine.translate('独眼巨人核心'), '无眼巨人核心');
  assert.equal(engine.translate('独眼巨人 等级 2'), '无眼巨人 等级 2');
  assert.equal(engine.translate('等级 2 的独眼巨人战斗'), '等级 2 的无眼巨人战斗');
  assert.equal(engine.translate('核心 · 独眼巨人'), '核心 · 无眼巨人');
});

test('航行时间线保留「循环纪」', () => {
  // .date-track-panel 里有一条 循环 => 循环 的同名条目，新引擎下它是空操作；
  // 关键是被顶掉的全局「循环 => 故事集」不会再回头改写刚写好的「循环纪」。
  assert.equal(engine.translate('Cycle III 航行时间表', ['.date-track-panel']), '循环纪 III 航行时间线');
  assert.equal(engine.translate('循环', ['.date-track-panel']), '循环');
  assert.equal(engine.translate('循环'), '故事集');
});

test('逐字最长命中：长条目优先，短条目不会抢走它的前缀', () => {
  // Sowing 与 Sowing and Reaping 都各自有官方名，长的必须先命中。
  assert.equal(engine.translate('Sowing and Reaping', [surveyScope]), '种瓜得瓜，种豆得豆');
  assert.equal(engine.translate('Sowing', [surveyScope]), '播种');
  assert.equal(engine.translate('Good Deeds', [surveyScope]), '善行');
});

test('轮末步骤采用官方译名，地图操作按钮保留「标记已探索」', () => {
  const scope = '[data-term-scope~="step-name"]';
  assert.equal(engine.translate('轮末', [scope]), '轮末步骤');
  assert.equal(engine.translate('完成轮末', [scope]), '完成轮末步骤');
  assert.equal(engine.translate('轮末结算'), '轮末结算');
  assert.equal(engine.translate('标记已探索'), '标记已探索');
  assert.equal(createEngine(terms, false).translate('轮末', [scope]), '轮末');
  const dashboard = read('index.html');
  assert.match(dashboard, /<span data-term-scope="step-name"/);
  assert.doesNotMatch(dashboard, /<div class="step-title"[^>]*data-term-scope="step-name"/);
});

test('各页面使用同一个 term-language.js 缓存版本', () => {
  const files = [
    'index.html', 'map/index.html', 'hero/index.html', 'record/index.html',
    'ss/index.html', 'technology/index.html', 'story/index.html', 'aibp/index.html', 'briefing/index.html',
  ];
  const versions = new Set();
  for (const file of files) {
    const match = read(file).match(/term-language\.js\?v=([^"']+)/);
    assert.ok(match, `${file} 没有引入 term-language.js`);
    versions.add(match[1]);
  }
  assert.equal(versions.size, 1, `各页面的版本号不一致：${[...versions].join('、')}`);
});

test('探索卡官方中文：卡名、卡面条件与结算区外交词统一且无词条误替换', () => {
  const expScope = '.exploration-tools, .exploration-drawn-card, .exploration-card-rules, .exploration-translation, .exploration-card-preview, .exploration-trade-dialog, .step-track-reminder.exploration-card';
  const dipScope = '.diplomacy-row, .exploration-faction-status, .exploration-settle';
  const both = [dipScope, expScope];

  // 卡面规则区与结算区外交词一致
  for (const [source, official] of [
    ['友善或更佳', '友好或更佳'], ['恶劣或更差', '敌对或更差'],
    ['交恶', '不和'], ['恶劣', '敌对'], ['开战', '交战'], ['结盟', '结盟'],
  ]) {
    assert.equal(engine.translate(source, [expScope]), official);
    assert.equal(engine.translate(source, both), official);
  }

  // 核对 C1–C3 官方中文卡面标题与剧情事件名
  for (const [source, official] of [
    ['坏日子', '酷暑难当'], ['角誓者舰队', '断角誓从舰队'], ['迷宫徒轮船', '迷宫教徒舰队'],
    ['战船残骸', '三列桨座战船残骸'], ['军需库', '武器藏匿点'], ['造船厂', '船坞'],
    ['百臂陷阱', '百手陷阱'], ['咯咯笑', '怪笑'], ['忒修斯的宝藏', '忒修斯的藏匿点'],
    ['底比斯商人', '底比斯交易商'], ['吞域兽恐惧储存层', '卫域畏惧含水层'],
    ['帕里罗亚战船', '海潮舰队三列桨座战船'], ['山门', '柱门'], ['三幅节系统', '三曲盘系统'],
    ['神浆泄漏', '神浆溢出'], ['黑色淤泥', '黑色污泥'], ['走私者', '走私贩'],
    ['代达罗斯考古工坊', '第达罗斯大工匠铺'], ['塞壬的许珀里翁神殿', '海妖的许珀里翁神庙'],
    ['暮光开拓者', '日暮寻路者'], ['赫利俄斯圣裁', '赫利俄斯神圣裁决者'],
    ['快进', '时间快进'], ['倒带', '时间倒流'], ['努比亚商人', '努比亚交易商'],
    ['粗暴的苏醒', '粗暴觉醒'], ['明日的边缘', '明日边缘'], ['宿命的谜题', '宿命的迷境'],
  ]) {
    assert.equal(engine.translate(source, [expScope]), official);
    assert.equal(engine.translate(source, both), official);
  }

  // 防止叠词与串联误替换
  assert.equal(engine.translate('获得 1 枚进展指示物。', [expScope]), '获得 1 枚进度标记。');
  assert.equal(engine.translate('同盟联络员', both), '同盟联络员');
  assert.equal(engine.translate('被遗弃的船骇', both), '被遗弃的船骇');
  assert.equal(engine.translate('隐藏真相：按猜忌结算', both), '隐藏真相：按猜忌结算');
  assert.equal(engine.translate('隐藏的真相', both), '隐藏的真相');
});
