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
  'ﾌﾟﾚｰﾝﾖｰｸﾞﾙﾄ 400g          ※138',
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
  '*ﾎﾟﾃﾄﾁｯﾌﾟｽ ｳｽｼｵ          98',
  '*ﾅｯﾄｳ 3P                 88',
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
  assert.deepEqual(g.unknown.map((u) => [u.name, u.qty]), [['プレーンヨーグルト 400g', 3]]);
  const t = L.parseReceipt(TRIAL, s.presets);
  assert.deepEqual(t.unknown.map((u) => [u.name, u.qty]), [['ポテトチップス ウスシオ', 1], ['ナットウ 3P', 1]]);
});

test('收據：原況文字把價格拆成另一欄時，價格行不會被當成商品', () => {
  const s = L.initialState(id);
  const text = ['国産豚こま切れ', '絹豆腐', 'ﾊﾞﾅﾅ', '¥398', '※98', '198', '-20'].join('\n');
  const r = L.parseReceipt(text, s.presets);
  assert.deepEqual(qtys(r.found), { 豬肉: 1, 豆腐: 1 });
  assert.deepEqual(r.unknown.map((u) => u.name), ['バナナ']);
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
