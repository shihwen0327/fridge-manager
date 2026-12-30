import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayJST, addDays, daysBetween, shortDate, isValidDate } from '../js/date.js';
import * as L from '../js/logic.js';

let n = 0;
const id = () => `id${++n}`;
const TODAY = '2026-12-28';

test('日本時間：UTC 12/28 15:30 已經是日本 12/29', () => {
  assert.equal(todayJST(new Date('2026-12-28T15:30:00Z')), '2026-12-29');
  assert.equal(todayJST(new Date('2026-12-28T14:59:00Z')), '2026-12-28');
});

test('日期加減、跨月跨年', () => {
  assert.equal(addDays('2026-12-28', 5), '2027-01-02');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(daysBetween('2026-12-28', '2027-01-02'), 5);
  assert.equal(shortDate('2027-01-02'), '1/2');
  assert.ok(isValidDate('2026-02-28'));
  assert.ok(!isValidDate('2026-02-30'));
});

test('顏色：過期紅、剩 0～2 天橘', () => {
  assert.equal(L.urgency('2026-12-27', TODAY), 'expired');
  assert.equal(L.urgency('2026-12-28', TODAY), 'soon');
  assert.equal(L.urgency('2026-12-30', TODAY), 'soon');
  assert.equal(L.urgency('2026-12-31', TODAY), 'ok');
});

test('預設常買品項：天數和位置照規格', () => {
  const s = L.initialState(id);
  const get = (name) => L.findPreset(s.presets, name);
  assert.equal(s.presets.length, 55);
  assert.equal(s.presetsVersion, L.PRESETS_VERSION);
  assert.deepEqual([get('雞肉').days, get('雞肉').location], [2, 'fridge']);
  assert.equal(get('雞蛋').days, 14);
  assert.equal(get('高麗菜').days, 10);
  assert.deepEqual([get('洋蔥').days, get('洋蔥').location], [14, 'room']);
  assert.deepEqual([get('冷凍肉').days, get('冷凍肉').location], [30, 'freezer']);
  assert.ok(s.presets.every((p) => p.store === 'any' && p.qty === 1));
});

test('點常買品項入庫：自動帶期限', () => {
  const s = L.initialState(id);
  const item = L.itemFromPreset(L.findPreset(s.presets, '雞蛋'), TODAY, id);
  assert.equal(item.expiry, '2027-01-11');
  assert.equal(item.purchaseDate, TODAY);
  assert.equal(item.status, 'in');
});

test('冰箱排序與篩選', () => {
  let s = L.initialState(id);
  const mk = (name, expiry, location) => ({ id: id(), name, category: '其他', qty: 1, unit: '個', location, purchaseDate: TODAY, expiry, status: 'in', endDate: null });
  s = L.addItem(s, mk('B', '2027-01-05', 'fridge'));
  s = L.addItem(s, mk('A', '2026-12-26', 'freezer'));
  s = L.addItem(s, mk('C', '2026-12-29', 'fridge'));
  assert.deepEqual(L.visibleInventory(s.inventory).map((i) => i.name), ['A', 'C', 'B']);
  assert.deepEqual(L.visibleInventory(s.inventory, 'fridge').map((i) => i.name), ['C', 'B']);
  const cId = s.inventory.find((i) => i.name === 'C').id;
  s = L.endItem(s, cId, 'used', TODAY);
  assert.deepEqual(L.visibleInventory(s.inventory).map((i) => i.name), ['A', 'B']);
  assert.equal(s.inventory.find((i) => i.id === cId).endDate, TODAY);
});

test('同品項已在冰箱：找得到；用完後就找不到', () => {
  let s = L.initialState(id);
  const item = L.itemFromPreset(L.findPreset(s.presets, '雞肉'), TODAY, id);
  s = L.addItem(s, item);
  assert.equal(L.findInStock(s.inventory, '雞肉').length, 1);
  assert.equal(L.findInStock(s.inventory, '雞胸肉').length, 0);
  s = L.endItem(s, item.id, 'used', TODAY);
  assert.equal(L.findInStock(s.inventory, '雞肉').length, 0);
});

test('肉類冷藏→冷凍改成 30 天，冷凍→冷藏改成 2 天，其他不變', () => {
  const meat = { category: '肉類', location: 'fridge', expiry: '2026-12-30' };
  assert.equal(L.expiryAfterMove(meat, 'freezer', TODAY), '2027-01-27');
  assert.equal(L.expiryAfterMove({ ...meat, location: 'freezer' }, 'fridge', TODAY), '2026-12-30');
  assert.equal(L.expiryAfterMove({ ...meat, location: 'freezer', expiry: '2027-02-01' }, 'fridge', TODAY), '2026-12-30');
  assert.equal(L.expiryAfterMove({ ...meat, category: '蔬菜' }, 'freezer', TODAY), '2026-12-30');
  assert.equal(L.expiryAfterMove(meat, 'fridge', TODAY), '2026-12-30');
});

test('購物清單：不重複加入、帶入店家', () => {
  let s = L.initialState(id);
  s = L.savePreset(s, { ...L.findPreset(s.presets, '雞蛋'), store: 'trial' });
  const req = L.shoppingFromItem({ name: '雞蛋' }, s.presets);
  assert.deepEqual(req, { name: '雞蛋', qty: 1, store: 'trial' });
  s = L.addShopping(s, req, id);
  s = L.addShopping(s, req, id);
  assert.equal(s.shopping.length, 1);
  assert.deepEqual(L.shoppingFromItem({ name: '咖哩塊' }, s.presets), { name: '咖哩塊', qty: 1, store: 'any' });
});

test('勾已買：移入冰箱並帶期限；非常買品項冷藏 5 天', () => {
  let s = L.initialState(id);
  s = L.addShopping(s, { name: '豆腐', qty: 2, store: 'gyomu' }, id);
  s = L.addShopping(s, { name: '咖哩塊', qty: 1, store: 'any' }, id);
  const tofu = s.shopping[0].id;
  let r = L.buyShopping(s, tofu, TODAY, id);
  s = r.state;
  assert.equal(r.item.expiry, '2027-01-02');
  assert.equal(r.item.qty, 2);
  assert.equal(r.item.unit, '盒');
  assert.ok(s.shopping[0].bought);
  r = L.buyShopping(s, s.shopping[1].id, TODAY, id);
  assert.deepEqual([r.item.location, r.item.expiry, r.item.category], ['fridge', '2027-01-02', '其他']);
  assert.ok(L.stockNames(r.state.inventory).has('咖哩塊'));
  assert.equal(L.clearBought(r.state).shopping.length, 0);
  // 已買的再勾一次不會重複入庫
  assert.equal(L.buyShopping(r.state, tofu, TODAY, id).item, null);
});

test('常買品項：新增、修改、刪除、排序', () => {
  let s = L.initialState(id);
  const first = s.presets[0].id;
  const second = s.presets[1].id;
  s = L.movePreset(s, second, -1);
  assert.equal(s.presets[0].id, second);
  assert.equal(L.movePreset(s, second, -1), s); // 已經最上面
  s = L.savePreset(s, { name: '納豆', category: '蛋奶豆製品', unit: '盒', qty: 1, location: 'fridge', days: 7, store: 'gyomu' }, id);
  assert.equal(s.presets.at(-1).name, '納豆');
  s = L.savePreset(s, { id: first, name: '雞腿肉' });
  assert.equal(s.presets.find((p) => p.id === first).name, '雞腿肉');
  s = L.deletePreset(s, first);
  assert.ok(!s.presets.some((p) => p.id === first));
});

test('匯入備份：正確檔案可讀、錯誤檔案拒絕', () => {
  let s = L.initialState(id);
  s = L.addItem(s, L.itemFromPreset(s.presets[0], TODAY, id));
  const back = L.parseBackup(JSON.parse(JSON.stringify(s)));
  assert.ok(back.ok);
  assert.equal(back.state.inventory.length, 1);
  assert.ok(!L.parseBackup({ hello: 1 }).ok);
  assert.ok(!L.parseBackup(null).ok);
  const bad = JSON.parse(JSON.stringify(s));
  bad.inventory[0].expiry = 'abc';
  assert.ok(!L.parseBackup(bad).ok);
});

test('收據：日文品名對應到常買品項，牛乳不會被當成牛肉', () => {
  const s = L.initialState(id);
  const receipt = [
    'トライアル ○○店',
    '2026年12月28日',
    '国産若鶏もも肉        398',
    '牛乳 1000ml           198',
    '豪州産牛こま切落し    498',
    'タマゴ Mサイズ10個    258',
    'キャベツ              158',
    '冷凍ブロッコリー ×2   396',
    'ポテトチップス        128',
    '小計                 2034',
    '合計                 2197',
    'お釣り                 3',
  ].join('\n');
  const r = L.matchReceipt(receipt, s.presets);
  const got = Object.fromEntries(r.map((x) => [x.name, x.qty]));
  assert.deepEqual(got, { 雞肉: 1, 牛奶: 1, 牛肉: 1, 雞蛋: 1, 高麗菜: 1, 冷凍蔬菜: 2, 零食: 1 });
});

test('收據：同一品項出現兩行各自一筆（不加總）；全形半形、片假名平假名都認得', () => {
  const s = L.initialState(id);
  const r = L.matchReceipt('ﾄﾘﾑﾈ肉 298\n若鶏ささみ ×2\nたまねぎ 3玉', s.presets);
  assert.deepEqual(r.map((x) => [x.name, x.qty]), [['雞肉', 1], ['雞肉', 2], ['洋蔥', 1]]);
});

test('收據：自訂叫法可以用；勾選入庫並把購物清單標成已買', () => {
  let s = L.initialState(id);
  s = L.savePreset(s, { name: '納豆', category: '蛋奶豆製品', unit: '盒', qty: 1, location: 'fridge', days: 7, store: 'gyomu', keywords: ['なっとう', '納豆'] }, id);
  s = L.addShopping(s, { name: '納豆', qty: 1, store: 'gyomu' }, id);
  const r = L.matchReceipt('おかめ納豆 3P', s.presets);
  assert.equal(r[0].name, '納豆');
  const out = L.addFromReceipt(s, [{ presetId: r[0].presetId, qty: 2 }], TODAY, id);
  assert.equal(out.items.length, 1);
  assert.deepEqual([out.items[0].qty, out.items[0].expiry], [2, '2027-01-04']);
  assert.ok(out.state.shopping[0].bought);
});

test('收據：舊資料沒有叫法欄位時，用內建叫法', () => {
  const p = { name: '雞肉', category: '肉類' };
  assert.ok(L.presetKeywords(p).includes(L.normalizeText('鶏')));
  assert.deepEqual(L.matchReceipt('', [p]), []);
});

test('更多食材：有甜點、水果、主食分類，名字不重複', () => {
  const s = L.initialState(id);
  const get = (name) => L.findPreset(s.presets, name);
  assert.deepEqual([get('布丁').category, get('布丁').location], ['甜點', 'fridge']);
  assert.deepEqual([get('冰淇淋').category, get('冰淇淋').location], ['甜點', 'freezer']);
  assert.equal(get('香蕉').category, '水果');
  assert.equal(get('吐司').category, '主食');
  assert.equal(get('番茄').category, '蔬菜');
  assert.equal(new Set(s.presets.map((p) => p.name)).size, s.presets.length);
});

test('舊資料自動補一次新食材：同名的不重複、不改，自己的品項保留', () => {
  const old = L.initialState(id);
  delete old.presetsVersion;
  old.presets = old.presets.slice(0, 15).filter((p) => p.name !== '魚');
  old.presets[0] = { ...old.presets[0], days: 9 }; // 自己改過的雞肉
  old.presets.push({ id: 'x', name: '布丁', category: '其他', unit: '個', qty: 2, location: 'fridge', days: 3, store: 'any', keywords: [] });
  const up = L.upgradeState(old);
  assert.equal(up.presetsVersion, L.PRESETS_VERSION);
  assert.equal(L.findPreset(up.presets, '雞肉').days, 9);
  assert.equal(L.findPreset(up.presets, '布丁').qty, 2);
  assert.equal(up.presets.filter((p) => p.name === '布丁').length, 1);
  assert.ok(L.findPreset(up.presets, '香蕉'));
  assert.equal(L.findPreset(up.presets, '魚'), null); // 原本就有的舊品項刪掉了，不會跑回來
  assert.deepEqual(up.presets.slice(0, old.presets.length), old.presets); // 原本的順序不變
});

test('補過一次之後，自己刪掉的新食材不會再跑回來', () => {
  const s = L.initialState(id);
  s.presets = s.presets.filter((p) => p.name !== '香蕉');
  assert.equal(L.upgradeState(s), s);
});

test('匯入備份時保留「已經補過」的記號', () => {
  const s = L.initialState(id);
  s.presets = s.presets.filter((p) => p.name !== '香蕉');
  const r = L.parseBackup(JSON.parse(JSON.stringify(s)));
  assert.ok(r.ok);
  assert.equal(L.findPreset(r.state.presets, '香蕉'), null);
  const oldBackup = L.parseBackup({ inventory: [], shopping: [], presets: s.presets.slice(0, 3) });
  assert.ok(L.findPreset(oldBackup.state.presets, '香蕉')); // 舊版備份：補上新食材
});

test('看得出手機裡存的資料有沒有補過新食材', () => {
  assert.equal(L.storedPresetsVersion(JSON.stringify({ presetsVersion: 2 })), 2);
  assert.equal(L.storedPresetsVersion(JSON.stringify({ presets: [] })), null);
  assert.equal(L.storedPresetsVersion('壞掉的資料'), null);
});
