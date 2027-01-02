import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as P from '../js/prices.js';

let n = 0;
const id = () => `p${++n}`;
const T = '2027-01-02';
const s0 = L.initialState(id);
const read = (text) => {
  const r = L.parseReceipt(text, s0.presets, s0.supplies);
  return Object.fromEntries([...r.found, ...r.unknown].map((x) => [x.name, x.price]));
};
const price = (o) => ({ name: '雞肉', store: 'trial', price: 100, tax: 'in', rate: 8, amount: 100, unit: 'g', date: T, ...o });

test('從收據抓一個多少錢：行尾價格、@單價×件數、2コX単158', () => {
  assert.deepEqual(read(['国産若鶏ムネ肉 2kg        ※798', '冷凍ほうれん草 500g       ※316', '  2コX単158', 'たまねぎ 3玉 ※198',
    '*ｷﾞｭｳﾆｭｳ 1000ML          396', '   @198 X 2', 'キャベツ 198円', 'プリン 2個X単98   196', 'もやし ¥1,029'].join('\n')),
  { 雞肉: 798, 冷凍蔬菜: 158, 洋蔥: 198, 牛奶: 198, 高麗菜: 198, 布丁: 98, 豆芽菜: 1029 });
});

test('件數行的 @ 被認成數字（6198 X 2）時，用商品行的價格除以件數', () => {
  assert.deepEqual(read('牛乳 396\n6198 X 2'), { 牛奶: 198 });
});

test('價格在下一行就接上；整欄拆開對不起來、值引、部門代碼都不亂猜', () => {
  assert.deepEqual(read('000051*小松菜\n¥159\n000405＊ハッシュドポテト\n¥278'), { 葉菜: 159, 冷凍炸物: 278 });
  assert.deepEqual(read('牛乳\nキャベツ\nバナナ\n¥198\n¥158\n¥98'), { 牛奶: null, 高麗菜: null, 香蕉: null });
  assert.deepEqual(read('牛乳\nバナナ\n¥98'), { 牛奶: null, 香蕉: null });
  assert.deepEqual(read('牛乳\n-20'), { 牛奶: null });
  assert.deepEqual(read('牛乳\n000226'), { 牛奶: null });
});

test('容量：g、kg、ml、L、個、枚；100g当り 和買幾個不算', () => {
  const t = (x) => { const r = P.parseSize(x); return r && `${r.amount}${r.unit}`; };
  assert.deepEqual(['鶏むね 2kg', 'ｷﾞｭｳﾆｭｳ 1000ML', '油 1.5L', 'タマゴ Mサイズ10個', '*ﾀﾏｺﾞ MS10ｺ', 'ゴミ袋 45L 30枚', 'ヨーグルト 400g', 'ナットウ 3P', '豚バラ 100g当り', 'ささみ 2個X単98', 'キャベツ', 'おいしい牛乳 4.0'].map(t),
    ['2000g', '1000ml', '1500ml', '10pc', '10pc', '30pc', '400g', '3pc', null, null, null, null]);
});

test('未稅／含稅：小計和合計差 8% 是未稅、一樣是含稅，再來看外税、内税', () => {
  const d = (x) => P.detectTax(L.normalizeText(x));
  assert.equal(d('小計\n¥1,047\n税率8％課税対象額\n¥1,126\n合計\nクレジット\n¥1,130'), 'ex');
  assert.equal(d('小計 1588\n(内税8%対象 1588)\n合計 ¥1588'), 'in');
  assert.equal(d('牛乳 198\n外税8%'), 'ex');
  assert.equal(d('牛乳 198'), null);
});

test('日期用收據上的；未來或太舊的用今天', () => {
  assert.equal(P.receiptDate('2026年12月28日(月) 18:42', T), '2026-12-28');
  assert.equal(P.receiptDate('2027/1/1 19:05', T), '2027-01-01');
  assert.equal(P.receiptDate('2028/1/1', T), T);
  assert.equal(P.receiptDate('沒有日期', T), T);
});

test('換算每 100g 含稅單價；未稅的先加稅（食品 8%、日用品 10%）', () => {
  assert.equal(P.unitPrice(price({ price: 798, amount: 2000 })).toFixed(2), '39.90');
  assert.equal(Math.round(P.unitPrice(price({ price: 100, tax: 'ex' }))), 108);
  assert.equal(Math.round(P.unitPrice(price({ price: 100, tax: 'ex', rate: 10 }))), 110);
  assert.equal(P.unitPriceText(price({ price: 798, amount: 2000 })), '100g ¥39.9');
});

test('比價：用每家最近一次比；差不到 3% 不說誰便宜；底價是最便宜的一次', () => {
  let s = P.addPrices(s0, [price({ price: 50, date: '2026-10-01' }), price({ price: 90, date: '2026-12-01' }), price({ price: 100, store: 'gyomu' })], id).state;
  let x = P.summarize(s.prices, '雞肉');
  assert.deepEqual([x.winner.store, x.winner.percent, x.floor.price], ['trial', 10, 50]);
  s = P.addPrices(s, [price({ price: 99 })], id).state;
  assert.equal(P.summarize(s.prices, '雞肉').winner, null);
  assert.equal(P.summarize(s.prices, '牛肉'), null);
});

test('比價：沒寫容量的不跟每 100g 的比', () => {
  const { state: s } = P.addPrices(s0, [price({}), price({ store: 'gyomu', price: 5, amount: null })], id);
  const x = P.summarize(s.prices, '雞肉');
  assert.deepEqual([x.basis, x.latest.length, x.winner, x.count], ['g', 1, null, 2]);
  assert.equal(P.compareToFloor(s.prices, price({ price: 120 })).percent, 20);
  assert.equal(P.compareToFloor(s.prices, price({ unit: 'ml' })), null);
});

test('同一張收據貼兩次不重複記；壞的不收；太多時忘掉最舊的', () => {
  const a = P.addPrices(s0, [price({}), price({ price: 0 }), price({ name: '' })], id);
  assert.equal(a.added, 1);
  assert.equal(P.addPrices(a.state, [price({})], id).added, 0);
  const many = Array.from({ length: P.PRICES_MAX + 5 }, (_, i) => price({ price: i + 1, date: i < 5 ? '2026-01-01' : T }));
  const list = P.addPrices(s0, many, id).state.prices;
  assert.equal(list.length, P.PRICES_MAX);
  assert.ok(!list.some((p) => p.date === '2026-01-01'));
});

test('備份：價格匯出再匯入還在', () => {
  const s = P.addPrices(s0, [price({})], id).state;
  assert.deepEqual(L.parseBackup(JSON.parse(JSON.stringify(s))).state.prices, s.prices);
});
