import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as S from '../js/supplies.js';
import { foodArt } from '../js/art.js';
import { SUPPLY_CATEGORY, DEFAULT_PRESETS } from '../js/defaults.js';

let n = 0;
const id = () => `s${++n}`;
const T = '2027-01-02';
const get = (s, name) => S.findSupply(s, name);

test('舊資料打開：補上日用品和底價本，原本的資料一個都不變', () => {
  const { supplies, prices, ...old } = L.initialState(id);
  old.inventory = [L.itemFromPreset(old.presets[0], T, id)];
  const up = L.upgradeState(old, id);
  assert.ok(up.supplies.length >= 10);
  assert.deepEqual(up.prices, []);
  for (const k of Object.keys(old)) assert.deepEqual(up[k], old[k], k);
  assert.equal(L.upgradeState(up), up, '補過就不再動');
});

test('自己把日用品全刪掉，不會又跑回來', () => {
  const s = { ...L.initialState(id), supplies: [] };
  assert.deepEqual(L.upgradeState(s).supplies, []);
});

test('開封後照設定的天數估；用完一次後改用實際天數', () => {
  let s = L.initialState(id);
  const k = get(s, '洗髮乳').id;
  s = S.openSupply(s, k, '2026-12-03');
  let st = S.supplyStatus(get(s, '洗髮乳'), T);
  assert.deepEqual([st.used, st.left, st.measured, st.low], [30, 30, false, false]);
  s = S.finishSupply(s, k, T, true); // 用了 30 天，開新的
  st = S.supplyStatus(get(s, '洗髮乳'), T);
  assert.deepEqual([st.used, st.left, st.measured], [0, 30, true]);
});

test('估計用最近 3 次的平均；同一天開又用完（按錯）不算', () => {
  let s = L.initialState(id);
  const k = get(s, '衛生紙').id;
  for (const [a, b] of [['2026-01-01', '2026-04-11'], ['2026-05-01', '2026-05-11'], ['2026-06-01', '2026-06-21'], ['2026-07-01', '2026-07-31']]) {
    s = S.finishSupply(S.openSupply(s, k, a), k, b, false);
  }
  assert.equal(S.cycleDays(get(s, '衛生紙')).days, 20);
  s = S.finishSupply(S.openSupply(s, k, T), k, T, false);
  assert.equal(get(s, '衛生紙').history.length, 4);
});

test('快用完才提醒；有備用、或已經在購物清單上就不提醒', () => {
  let s = L.initialState(id);
  const k = get(s, '洗衣精').id;
  s = S.openSupply(s, k, '2026-11-10'); // 60 天，剩 7 天
  assert.deepEqual(S.suppliesToBuy(s, T).map((x) => x.name), ['洗衣精']);
  assert.equal(S.suppliesToBuy(S.restockSupply(s, k, 1), T).length, 0);
  assert.equal(S.suppliesToBuy(L.addShopping(s, { name: '洗衣精' }, id), T).length, 0);
});

test('購物清單勾已買：日用品變成備用，不會跑進冰箱；開封後備用少一個', () => {
  let s = L.initialState(id);
  const k = get(s, '垃圾袋').id;
  s = S.finishSupply(S.openSupply(s, k, '2026-12-01'), k, T, false);
  assert.equal(get(s, '垃圾袋').out, true);
  s = L.addShopping(s, { name: '垃圾袋', qty: 2 }, id);
  const r = L.buyShopping(s, s.shopping[0].id, T, id);
  assert.equal(r.item, null);
  assert.equal(r.state.inventory.length, 0);
  assert.ok(r.state.shopping[0].bought);
  assert.deepEqual([get(r.state, '垃圾袋').spare, get(r.state, '垃圾袋').out], [2, false]);
  assert.equal(get(S.openSupply(r.state, k, T), '垃圾袋').spare, 1);
});

test('排序：用完等買的最前面，再來是剩最少天的；沒開始記的分開', () => {
  let s = L.initialState(id);
  s = S.openSupply(s, get(s, '洗髮乳').id, T);
  s = S.openSupply(s, get(s, '海綿').id, T);
  s = S.finishSupply(S.openSupply(s, get(s, '面紙').id, '2026-12-01'), get(s, '面紙').id, T, false);
  s = S.restockSupply(s, get(s, '牙膏').id, 1);
  const g = S.groupSupplies(s.supplies, T);
  assert.deepEqual(g.tracked.map((x) => x.name), ['面紙', '海綿', '洗髮乳', '牙膏']);
  assert.equal(g.rest.length, s.supplies.length - 4);
});

test('收據：日用品認得出來、進備用不進冰箱，也不會把食物認成日用品', () => {
  const s = L.initialState(id);
  const r = L.parseReceipt(['ﾒﾘｯﾄｼｬﾝﾌﾟｰ 480ml ¥498', 'エリエールトイレットティッシュ 12ロール ¥598', 'ゴミ袋 45L 30枚 ¥198', 'トリートメント ¥398',
    'プリンスメロン ¥498', 'スポンジケーキ ¥298', '食器用洗剤 オレンジ ¥98'].join('\n'), s.presets, s.supplies);
  assert.deepEqual(r.found.map((f) => f.name), ['洗髮乳', '衛生紙', '垃圾袋', '潤髮乳', '布丁', '蛋糕', '洗碗精']);
  const before = L.addShopping(s, { name: '洗髮乳' }, id);
  const out = L.addFromReceipt(before, [{ presetId: r.found[0].presetId, qty: 2 }], T, id);
  assert.equal(out.items.length, 0);
  assert.equal(get(out.state, '洗髮乳').spare, 2);
  assert.ok(out.state.shopping[0].bought);
});

test('收據：教過是哪樣日用品，下次就認得；改學到別處時舊的拿掉', () => {
  let s = L.initialState(id);
  s = L.learnKeyword(s, L.supplyChoice(get(s, '洗衣精').id), 'ナノックス 詰替');
  assert.equal(L.parseReceipt('ナノックス 詰替 ¥298', s.presets, s.supplies).found[0].name, '洗衣精');
  assert.equal(L.recallReceipt(s, 'ナノックス 詰替用').choice, L.supplyChoice(get(s, '洗衣精').id));
  s = L.learnKeyword(s, L.supplyChoice(get(s, '洗碗精').id), 'ナノックス 詰替');
  assert.equal(L.parseReceipt('ナノックス 詰替 ¥298', s.presets, s.supplies).found[0].name, '洗碗精');
});

test('備份：匯出再匯入日用品紀錄還在；舊備份補預設；壞資料不會讓匯入失敗', () => {
  let s = L.initialState(id);
  s = S.finishSupply(S.openSupply(s, get(s, '牙膏').id, '2026-12-01'), get(s, '牙膏').id, T, true);
  const json = JSON.parse(JSON.stringify(s));
  assert.deepEqual(L.parseBackup(json).state.supplies, s.supplies);
  const { supplies, prices, ...old } = json;
  assert.ok(L.parseBackup(old).state.supplies.length >= 10);
  const bad = L.parseBackup({ ...json, supplies: [{ name: '牙膏', spare: 'x', history: 'x', openedOn: '2027-13-40' }, null, {}], prices: [{ name: 'x' }, 3] });
  assert.ok(bad.ok);
  assert.deepEqual([bad.state.supplies.length, bad.state.supplies[0].spare, bad.state.supplies[0].openedOn], [1, 0, null]);
  assert.deepEqual(bad.state.prices, []);
});

test('每樣預設日用品都有自己的圖，名字不跟常買品項重複', () => {
  const s = L.initialState(id);
  const arts = s.supplies.map((x) => foodArt(x.name, SUPPLY_CATEGORY));
  assert.equal(new Set([...arts, foodArt('別的', SUPPLY_CATEGORY)]).size, s.supplies.length + 1);
  assert.ok(!s.supplies.some((x) => DEFAULT_PRESETS.some((p) => p.name === x.name)));
});

test('上傳到試算表的列：只送在記的，日期和狀態正確', () => {
  const mk = (o, id) => S.makeSupply({ name: id, ...o }, id);
  const rows = S.toRows({ supplies: [
    mk({ days: 30, openedOn: '2027-01-02', spare: 1, store: 'trial' }, 'a'), mk({ out: true }, 'b'), mk({ spare: 2 }, 'c'), mk({}, 'd'),
  ] });
  assert.deepEqual(rows, [
    { id: 'a', 品名: 'a', 狀態: '使用中', 開始提醒日: '2027-01-25', 預估用完日: '2027-02-01', 備用: 1, 哪裡買: 'トライアル' },
    { id: 'b', 品名: 'b', 狀態: '要買', 開始提醒日: '', 預估用完日: '', 備用: 0, 哪裡買: '都可以' },
    { id: 'c', 品名: 'c', 狀態: '備用', 開始提醒日: '', 預估用完日: '', 備用: 2, 哪裡買: '都可以' },
  ]);
  assert.deepEqual(Object.keys(rows[0]).slice(1), S.SHEET.cols);
  // 開始提醒日就是 App 開始標「該買」的那天
  const a = mk({ days: 30, openedOn: '2027-01-02' }, 'a');
  assert.equal(S.supplyStatus(a, '2027-01-24').low, false);
  assert.equal(S.supplyStatus(a, '2027-01-25').low, true);
});
