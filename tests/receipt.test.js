import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

let n = 0;
const id = () => `r${++n}`;
const TODAY = '2026-12-28';
const qtys = (found) => Object.fromEntries(found.map((x) => [x.name, x.qty]));

// 業務スーパー常見：件數印在品名的下一行（2コX単158）、價格後面有 ※ 軽減稅率記號
const GYOMU = [
  '業務スーパー ○○店',
  '福岡県福岡市○○区1-2-3',
  'TEL 092-000-0000',
  '2026年12月28日(月) 18:42  レジ0003',
  '登録番号 T1234567890123',
  '国産若鶏ムネ肉 2kg        ※798',
  '冷凍ほうれん草 500g       ※316',
  '  2コX単158',
  'ｺｰﾝﾌﾚｰｸ 400g             ※138',
  '  3コX単46',
  'たまねぎ 3玉              ※198',
  '小計                     1588',
  '(内税8%対象             1588)',
  '合計                    ¥1588',
  'お預り                  ¥2000',
  'お釣り                   ¥412',
  '買上点数 7点',
].join('\n');

// トライアル常見：@單價×件數、半形片假名、行首有記號
const TRIAL = [
  'TRIAL',
  'スーパーセンタートライアル ○○店',
  '2026/12/28 19:05  No.1234 責:012',
  '*ﾀﾏｺﾞ MS10ｺ             258',
  '*ｷｬﾍﾞﾂ                  158',
  '*ｷﾞｭｳﾆｭｳ 1000ML          396',
  '   @198 X 2',
  '*ﾏﾖﾈｰｽﾞ ﾊｰﾌ              98',
  '*ｺｰﾋｰ ﾌﾞﾗｯｸ 3P           88',
  '   値引                  -20',
  '合計 6点               ¥978',
  'PayPay                 ¥978',
].join('\n');

test('收據：業務スーパー下一行的「2コX単158」會算成 2 件', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt(GYOMU, s.presets);
  assert.deepEqual(qtys(r.found), { 雞肉: 1, 冷凍蔬菜: 2, 洋蔥: 1 });
  assert.equal(r.store, 'gyomu');
});

test('收據：トライアル的「@198 X 2」會算成 2 件，牛乳不會變牛肉', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt(TRIAL, s.presets);
  assert.deepEqual(qtys(r.found), { 雞蛋: 1, 高麗菜: 1, 牛奶: 2 });
  assert.equal(r.store, 'trial');
});

test('收據：認不出來的商品會列出來（含件數），店名、日期、合計、值引不會', () => {
  const s = L.initialState(id);
  const g = L.parseReceipt(GYOMU, s.presets);
  assert.deepEqual(g.unknown.map((u) => [u.name, u.qty]), [['コーンフレーク 400g', 3]]);
  const t = L.parseReceipt(TRIAL, s.presets);
  assert.deepEqual(t.unknown.map((u) => [u.name, u.qty]), [['マヨネーズ ハーフ', 1], ['コーヒー ブラック 3P', 1]]);
});

test('收據：原況文字把價格拆成另一欄時，價格行不會被當成商品', () => {
  const s = L.initialState(id);
  const text = ['国産豚こま切れ', '絹豆腐', 'ｺｰﾋｰ', '¥398', '※98', '198', '-20'].join('\n');
  const r = L.parseReceipt(text, s.presets);
  assert.deepEqual(qtys(r.found), { 豬肉: 1, 豆腐: 1 });
  assert.deepEqual(r.unknown.map((u) => u.name), ['コーヒー']);
});

test('收據：其他件數寫法也認得', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt([
    '若鶏ささみ 2個X単98   196', // 同一行
    'キャベツ', '(2個 × 単価 158)', // 下一行、括號
    '人参 3本', '198円×2点', // 下一行、円×点
    '玉子10個入            258', // 10個入 是一盒裡的數量，不算
  ].join('\n'), s.presets);
  assert.deepEqual(qtys(r.found), { 雞肉: 2, 高麗菜: 2, 紅蘿蔔: 2, 雞蛋: 1 });
});

test('收據：把認不出來的寫法記到常買品項，下次就認得', () => {
  let s = L.initialState(id);
  const egg = s.presets.find((p) => p.name === '雞蛋');
  s = L.learnKeyword(s, egg.id, 'ｴｯｸﾞ L');
  s = L.learnKeyword(s, egg.id, 'えっぐ'); // 只差平假名片假名，也算重複
  const kw = s.presets.find((p) => p.id === egg.id).keywords;
  assert.equal(kw.filter((w) => L.normalizeText(w) === 'えっぐ').length, 1);
  assert.equal(L.learnKeyword(s, egg.id, 'ﾀﾏｺﾞ'), s, '已經認得的不再加');
  assert.ok(kw.includes('卵'), '原本的叫法還在');
  // 舊資料沒有 keywords 欄位：從內建叫法開始加
  const old = { ...s, presets: s.presets.map((p) => (p.name === '洋蔥' ? { id: p.id, name: '洋蔥' } : p)) };
  const onion = old.presets.find((p) => p.name === '洋蔥');
  const after = L.learnKeyword(old, onion.id, '新たまねぎ').presets.find((p) => p.id === onion.id).keywords;
  assert.ok(after.includes('玉ねぎ') && after.includes('新たまねぎ'));
  // 沒有意義的字不記
  assert.equal(L.learnKeyword(s, egg.id, ' 1 '), s);
});

test('收據：舊資料存過的叫法清單，也認得半形片假名的讀音（ｷﾞｭｳﾆｭｳ）', () => {
  const s = L.initialState(id);
  const old = { ...s, presets: s.presets.map((p) => ({ ...p, keywords: p.name === '牛奶' ? ['牛乳'] : p.keywords })) };
  assert.deepEqual(qtys(L.matchReceipt('ｷﾞｭｳﾆｭｳ\nｷﾞｭｳｺﾏ', old.presets)), { 牛奶: 1, 牛肉: 1 });
});

test('收據：學到的寫法取商品名的核心，去掉容量、件數', () => {
  assert.equal(L.receiptWord('プレーンヨーグルト 400g'), 'プレーンヨーグルト');
  assert.equal(L.receiptWord('ナットウ 3P'), 'ナットウ');
  assert.equal(L.receiptWord('バナナ'), 'バナナ');
});

test('收據：不在常買品項的東西也可以一起入庫（冷藏 5 天）', () => {
  const s = L.initialState(id);
  const chicken = s.presets.find((p) => p.name === '雞肉');
  const out = L.addFromReceipt(s, [{ presetId: chicken.id, qty: 1 }, { name: 'ヨーグルト', qty: 3 }], TODAY, id);
  assert.equal(out.items.length, 2);
  const y = out.items[1];
  assert.deepEqual([y.name, y.qty, y.location, y.expiry], ['ヨーグルト', 3, 'fridge', '2027-01-02']);
});

// 業務スーパー實際收據（AI 書き起こし）：每個商品前一行是 JAN 條碼，品名前面有部門代碼（000300＊）；
// AI 有時把品名拆成兩行、把店家資訊放在後面。店名、電話、登録番号、卡號等都已換掉或拿掉。
const GYOMU_AI = [
  '4571228942497JAN', '', '000226', 'レジ袋4円', '¥4',
  '4560122840138JAN', '', '000051*小松菜', '¥159',
  '4902705099838JAN', '', '000300＊アンパンマンの朝の¥158', '',
  '4942355267768JAN', '', '000405＊ハッシュドポテト', '¥278',
  '4901516022608JAN', '', '000300＊九州乳業', 'くじゅう ¥178', '',
  '4902705126558JAN', '', '000300 ＊明治乳業', 'おいしい¥270', '',
  'プロの品質とプロの価格', '業務スーパー', '○○店', '000-000-0000', '登録番号：T0000000000000',
  '株式会社○○スーパーマート', '毎度ありがとうございます', '営業時間は9:00～21:002026年12月13日（日）17:58', 'です', 'レジ0011',
  '貴No00001111会計機11', 'スNo000000220M', 'スキャンレジ0002 スキャンNo8268',
  '小計', '¥1,047', '税率8％課税対象額', '¥1,126', '合計', 'クレジット', '¥1,130', '*0', 'お釣り', '（消費税等', '¥83）',
].join('\n');

test('收據：業務スーパー實際格式——條碼行、部門代碼、店家資訊不會變成商品', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt(GYOMU_AI, s.presets);
  assert.equal(r.store, 'gyomu');
  assert.deepEqual(qtys(r.found), { 葉菜: 1, 冷凍炸物: 1 });
  assert.equal(r.found[0].lines[0], '000051*小松菜');
  assert.deepEqual(r.unknown.map((u) => u.name), [
    'アンパンマンの朝の', '九州乳業 くじゅう', '明治乳業 おいしい',
  ]);
});

test('收據：品名被拆成兩行時接回去，學到的寫法下次就認得', () => {
  let s = L.initialState(id);
  const milk = s.presets.find((p) => p.name === '牛奶');
  const first = L.parseReceipt(GYOMU_AI, s.presets).unknown.find((u) => u.name.startsWith('明治'));
  s = L.learnKeyword(s, milk.id, first.name);
  const again = L.parseReceipt(GYOMU_AI, s.presets);
  assert.deepEqual(qtys(again.found), { 葉菜: 1, 冷凍炸物: 1, 牛奶: 1 });
});

test('收據：業務スーパー只買一樣東西時（只有一行部門代碼），也照同樣格式處理', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt(['業務スーパー', '○○店', '4902705126558JAN', '000300 ＊明治乳業', 'おいしい¥270', '合計 ¥270'].join('\n'), s.presets);
  assert.deepEqual(r.unknown.map((u) => u.name), ['明治乳業 おいしい']);
});

test('收據：AI 把 JAN 條碼和品名寫在同一行時，還是抓品名', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt([
    '業務スーパー',
    '4571228942497JAN 000226 レジ袋4円 ¥4',
    '4560122840138JAN 000051＊小松菜 ¥159',
    '4942355267768 JAN 000405 ＊ ハッシュドポテト ¥278',
    '4902705126558JAN 000300＊明治乳業 おいしい ¥270',
    '4901516022608JAN 000300＊九州乳業',
    'くじゅう ¥178',
    '合計 ¥889',
  ].join('\n'), s.presets);
  assert.deepEqual(qtys(r.found), { 葉菜: 1, 冷凍炸物: 1 });
  assert.deepEqual(r.unknown.map((u) => u.name), ['明治乳業 おいしい', '九州乳業 くじゅう']);
});

test('收據：新食材的日文叫法認得到，而且不會搶走別的品項', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt([
    '豚ひき肉 ¥398', 'ベーコン ¥198', 'ミニトマト ¥258', 'もやし ¥29', 'バナナ ¥178', '食パン ¥128',
    '冷凍うどん ¥198', 'プリン ¥98', 'アイスクリーム ¥158', '厚揚げ ¥88', '玉ねぎ ¥198', '牛乳 ¥218',
    'アンパンマンの朝の ¥158', '米国産牛肩ロース ¥598',
  ].join('\n'), s.presets);
  assert.deepEqual(qtys(r.found), {
    絞肉: 1, 培根: 1, 番茄: 1, 豆芽菜: 1, 香蕉: 1, 吐司: 1, 冷凍烏龍麵: 1, 布丁: 1, 冰淇淋: 1, 油豆腐: 1, 洋蔥: 1, 牛奶: 1, 牛肉: 1,
  });
  assert.deepEqual(r.unknown.map((u) => u.name), ['アンパンマンの朝の']);
});

/* ---------- 收據記憶 ---------- */

test('記憶：選過「當成新東西」，下次同樣的寫法自動帶入新名字', () => {
  let s = L.initialState(id);
  assert.equal(L.recallReceipt(s, 'コーンフレーク 400g'), null);
  s = L.rememberReceipt(s, 'コーンフレーク 400g', 'new', '玉米片');
  assert.deepEqual(L.recallReceipt(s, 'ｺｰﾝﾌﾚｰｸ 500g'), { choice: 'new', name: '玉米片', similar: false });
});

test('記憶：相似的名字也帶入（教過的叫法、新東西都算）', () => {
  let s = L.initialState(id);
  const milk = s.presets.find((p) => p.name === '牛奶');
  s = L.learnKeyword(s, milk.id, '九州乳業 くじゅう');
  s = L.rememberReceipt(s, 'アンパンマンの朝の', 'new', '麵包');
  assert.deepEqual(L.recallReceipt(s, '九州乳業 くじゅう 低脂肪'), { choice: milk.id, name: undefined, similar: true });
  assert.deepEqual(L.recallReceipt(s, 'アンパンマンの朝のパン'), { choice: 'new', name: '麵包', similar: true });
});

test('記憶：只是有一點像的不會亂帶，內建叫法也不拿來猜', () => {
  let s = L.initialState(id);
  const milk = s.presets.find((p) => p.name === '牛奶');
  s = L.learnKeyword(s, milk.id, '九州乳業 くじゅう');
  assert.equal(L.recallReceipt(s, '九州乳業 ヨーグルト'), null);
  assert.equal(L.recallReceipt(s, 'ハムスター'), null); // 內建的「ハム」不做相似比對
});

test('記憶：建議被改成「不要」就記住，下次不再建議；改選常買品項就忘掉舊記憶', () => {
  let s = L.initialState(id);
  s = L.rememberReceipt(s, 'アンパンマンの朝の', 'new', '麵包');
  assert.equal(L.rememberReceipt(s, 'レジ袋', '', '', false), s); // 本來就沒建議、留「不要」：不用記
  s = L.rememberReceipt(s, 'アンパンマンの朝のパン', '', '', true);
  assert.deepEqual(L.recallReceipt(s, 'アンパンマンの朝のパン'), { choice: '', name: undefined, similar: false });
  const bread = s.presets.find((p) => p.name === '吐司');
  s = L.rememberReceipt(s, 'アンパンマンの朝の', bread.id, '');
  assert.equal(s.receiptMemory['あんぱんまんの朝の'], undefined);
});

test('記憶：最多記 300 筆，太舊的先忘', () => {
  let s = L.initialState(id);
  for (let i = 0; i < 305; i++) s = L.rememberReceipt(s, `しょうひん${String.fromCharCode(0x4e00 + i)}`, 'new', `東西${i}`);
  const keys = Object.keys(s.receiptMemory);
  assert.equal(keys.length, 300);
  assert.equal(L.recallReceipt(s, `しょうひん${String.fromCharCode(0x4e00)}`)?.similar ?? true, true); // 最舊的已經忘了（頂多相似）
});

test('記憶：備份匯出再匯入還在；壞掉的記憶資料不會讓匯入失敗', () => {
  let s = L.initialState(id);
  s = L.rememberReceipt(s, 'コーンフレーク', 'new', '玉米片');
  const r = L.parseBackup(JSON.parse(JSON.stringify(s)));
  assert.equal(L.recallReceipt(r.state, 'コーンフレーク').name, '玉米片');
  const bad = L.parseBackup({ ...JSON.parse(JSON.stringify(s)), receiptMemory: 'x' });
  assert.ok(bad.ok);
  assert.deepEqual(bad.state.receiptMemory, {});
});

/* ---------- 同種類分開、每項可以改 ---------- */

test('分開：同一個種類出現在不同行，各自一筆、各自的數量', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt(['明治おいしい牛乳 ¥270', '九州乳業 牛乳 ¥178', '  2コX単178', 'ほうれん草 ¥98'].join('\n'), s.presets);
  assert.deepEqual(r.found.map((f) => [f.name, f.qty, f.lines[0]]), [
    ['牛奶', 1, '明治おいしい牛乳 ¥270'], ['牛奶', 2, '九州乳業 牛乳 ¥178'], ['葉菜', 1, 'ほうれん草 ¥98'],
  ]);
});

test('入庫：同種類分開成兩筆；品項名、位置、期限照使用者改的', () => {
  const s = L.initialState(id);
  const milk = s.presets.find((p) => p.name === '牛奶');
  const pork = s.presets.find((p) => p.name === '豬肉');
  const out = L.addFromReceipt(s, [
    { presetId: milk.id, qty: 1, label: '明治' },
    { presetId: milk.id, qty: 2, label: '  ' },
    { presetId: pork.id, qty: 1, location: 'freezer', expiry: '2027-02-01' },
    { name: '玉米片', qty: 1, label: 'Kellogg', location: 'room', expiry: '2027-03-01' },
  ], TODAY, id);
  assert.deepEqual(out.items.map((i) => [i.name, i.label ?? null, i.qty, i.location, i.expiry]), [
    ['牛奶', '明治', 1, 'fridge', '2027-01-02'],
    ['牛奶', null, 2, 'fridge', '2027-01-02'],
    ['豬肉', null, 1, 'freezer', '2027-02-01'],
    ['玉米片', 'Kellogg', 1, 'room', '2027-03-01'],
  ]);
});

test('入庫：改壞的位置、期限不採用，照預設', () => {
  const s = L.initialState(id);
  const milk = s.presets.find((p) => p.name === '牛奶');
  const out = L.addFromReceipt(s, [{ presetId: milk.id, qty: 1, location: 'moon', expiry: '2027-02-30' }], TODAY, id);
  assert.deepEqual([out.items[0].location, out.items[0].expiry], ['fridge', '2027-01-02']);
});

test('顯示名稱：種類・品項名；沒有品項名就只顯示種類', () => {
  assert.equal(L.itemTitle({ name: '牛奶', label: '明治' }), '牛奶・明治');
  assert.equal(L.itemTitle({ name: '牛奶', label: '' }), '牛奶');
  assert.equal(L.itemTitle({ name: '牛奶' }), '牛奶');
});

test('學錯了改回來：同一個寫法改學到別的品項，舊品項的這個寫法要拿掉', () => {
  let s = L.initialState(id);
  const chicken = s.presets.find((p) => p.name === '雞肉');
  const pork = s.presets.find((p) => p.name === '豬肉');
  s = L.learnKeyword(s, chicken.id, '豚こま切れ'); // 選錯成雞肉
  assert.equal(L.parseReceipt('豚こま切れ ¥398', s.presets).found[0].name, '雞肉');
  s = L.learnKeyword(s, pork.id, '豚こま切れ'); // 改回豬肉
  assert.equal(L.parseReceipt('豚こま切れ ¥398', s.presets).found[0].name, '豬肉');
  assert.ok(!s.presets.find((p) => p.id === chicken.id).keywords.includes('豚こま切れ'));
});

test('品項名自動帶入：收據上的名字去掉代碼、價格、容量，半形片假名變全形', () => {
  assert.equal(L.receiptLabel('明治おいしい牛乳 ¥270'), '明治おいしい牛乳');
  assert.equal(L.receiptLabel('000300＊明治乳業 おいしい ¥270'), '明治乳業 おいしい');
  assert.equal(L.receiptLabel('国産若鶏もも肉 2kg ※798'), '国産若鶏もも肉');
  assert.equal(L.receiptLabel('*ｷﾞｭｳﾆｭｳ 1000ML 198'), 'ギュウニュウ');
  const s = L.initialState(id);
  const f = L.parseReceipt('4902705126558JAN 000300＊明治乳業 おいしい牛乳 ¥270', s.presets).found[0];
  assert.equal(L.receiptLabel(f.text), '明治乳業 おいしい牛乳');
});
