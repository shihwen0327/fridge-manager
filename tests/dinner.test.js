import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../js/logic.js';
import * as D from '../js/dinner.js';
import { RECIPES } from '../js/recipes.js';
import { DEFAULT_PRESETS } from '../js/defaults.js';

const TODAY = '2026-12-31';
let n = 0;
const item = (name, expiry = '2027-01-20', extra = {}) => {
  const p = DEFAULT_PRESETS.find((x) => x.name === name);
  return { id: `i${++n}`, name, category: p ? p.category : '其他', qty: 1, unit: '包', location: 'fridge', purchaseDate: TODAY, expiry, status: 'in', endDate: null, ...extra };
};
const find = (list, name) => list.find((x) => x.recipe.name === name);

test('菜單：80 道，編號、菜名、影片都不重複，20 分鐘內', () => {
  assert.equal(RECIPES.length, 80);
  for (const key of ['id', 'name', 'url']) assert.equal(new Set(RECIPES.map((r) => r[key])).size, 80, key);
  for (const r of RECIPES) {
    assert.match(r.url, /^https:\/\/delishkitchen\.tv\/recipes\/\d{18}$/);
    assert.ok(r.minutes >= 5 && r.minutes <= 20 && r.serves >= 1, r.name);
  }
});

test('菜單：食材名稱都對得上常買品項（少數不在內建清單的要明列）', () => {
  const known = new Set([...DEFAULT_PRESETS.map((p) => p.name), '白菜', '泡菜', '叉燒', '蘆筍', '木耳']);
  for (const r of RECIPES) for (const i of r.ingredients) assert.ok(known.has(i), `${r.name}：${i}`);
});

test('推薦：沒有主角、冰箱空的，都不推薦', () => {
  assert.deepEqual(D.suggestDinner([], TODAY), []);
  assert.deepEqual(D.suggestDinner([item('高麗菜'), item('洋蔥')], TODAY), []);
});

test('推薦：過期和用完的食材不算', () => {
  assert.deepEqual(D.suggestDinner([item('豬肉', '2026-12-30'), item('雞肉', '2027-01-05', { status: 'used' })], TODAY), []);
  assert.ok(D.suggestDinner([item('豬肉', TODAY)], TODAY).length > 0, '今天到期還可以用');
});

test('推薦：快到期的優先，再來是缺的少', () => {
  const list = D.suggestDinner([item('雞肉'), item('豬肉', '2027-01-01'), item('高麗菜', '2027-01-02')], TODAY);
  assert.deepEqual(list[0].soon, ['豬肉', '高麗菜']);
  assert.deepEqual(list[0].missing, []);
  const firstChicken = list.findIndex((x) => x.recipe.ingredients[0] === '雞肉' && !x.soon.length);
  assert.ok(list.slice(firstChicken).every((x) => !x.soon.length));
});

test('推薦：列出缺的；米不算缺', () => {
  const r = find(D.suggestDinner([item('雞肉'), item('雞蛋')], TODAY), '親子丼');
  assert.deepEqual(r.missing, ['洋蔥']);
});

test('推薦：冷凍肉要提醒確認；有真的豬肉就不用', () => {
  const frozen = find(D.suggestDinner([item('冷凍肉')], TODAY), '薑燒豬肉');
  assert.deepEqual(frozen.notes, ['確認冷凍肉是不是豬肉']);
  assert.deepEqual(find(D.suggestDinner([item('冷凍肉'), item('豬肉')], TODAY), '薑燒豬肉').notes, []);
});

test('推薦：烏龍麵可以互換、火腿代替叉燒', () => {
  const list = D.suggestDinner([item('豬肉'), item('烏龍麵'), item('雞蛋'), item('火腿')], TODAY);
  assert.ok(!find(list, '蔥鹽豬肉炒烏龍').missing.includes('冷凍烏龍麵'));
  assert.deepEqual(find(list, '叉燒蛋炒飯').notes, ['用火腿代替叉燒']);
});

test('推薦：魚的種類不確定時提醒，品項名看得出來就不提醒', () => {
  assert.deepEqual(find(D.suggestDinner([item('魚')], TODAY), '奶油煎鮭魚').notes, ['這道用鮭魚']);
  assert.deepEqual(find(D.suggestDinner([item('魚', undefined, { label: '生さけ切身' })], TODAY), '奶油煎鮭魚').notes, []);
});

test('推薦：自己取的名字也認得，但不會把甜點當食材', () => {
  assert.ok(D.suggestDinner([item('國產豬肉', undefined, { category: '肉類' })], TODAY).length);
  assert.deepEqual(D.suggestDinner([item('雞蛋糕', undefined, { category: '甜點' })], TODAY), []);
});

test('推薦：洋蔥不是蔥、魚板不是魚、油豆腐不是豆腐', () => {
  const list = D.suggestDinner([item('雞肉'), item('洋蔥')], TODAY);
  assert.deepEqual(find(list, '蔥鹽雞腿').missing, ['蔥']);
  assert.deepEqual(D.suggestDinner([item('魚板'), item('油豆腐')], TODAY), []);
  const red = D.suggestDinner([item('牛肉'), item('紫洋蔥', undefined, { category: '蔬菜' })], TODAY);
  assert.deepEqual(find(red, '微波牛丼').missing, []);
});

test('推薦：每種內建食材只會被當成自己（可互換的除外）', () => {
  const swaps = { 冷凍肉: ['雞肉', '豬肉', '牛肉', '絞肉'], 烏龍麵: ['冷凍烏龍麵'], 冷凍烏龍麵: ['烏龍麵'], 火腿: ['叉燒'] };
  for (const p of DEFAULT_PRESETS) {
    for (const name of new Set(RECIPES.flatMap((r) => r.ingredients))) {
      const probe = [{ ...RECIPES[0], ingredients: [name] }];
      const hit = D.suggestDinner([item(p.name)], TODAY, probe).length > 0;
      assert.equal(hit, p.name === name || (swaps[p.name] || []).includes(name), `${p.name} → ${name}`);
    }
  }
});

test('換 3 道：依序換，到最後從頭開始', () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual([0, 1, 2, 3].map((p) => D.dinnerPage(list, p).picks), [[1, 2, 3], [4, 5, 6], [7], [1, 2, 3]]);
});

test('缺的加入購物清單：帶入店家、不重複，庫存不變', () => {
  let s = L.initialState();
  s = L.savePreset(s, { ...L.findPreset(s.presets, '洋蔥'), store: 'gyomu' });
  s = L.addShopping(s, { name: '高麗菜' });
  const next = D.addMissing(s, ['洋蔥', '高麗菜', '泡菜']);
  assert.deepEqual(next.shopping.map((x) => [x.name, x.store]), [['高麗菜', 'any'], ['洋蔥', 'gyomu'], ['泡菜', 'any']]);
  assert.equal(next.inventory, s.inventory);
  assert.deepEqual(D.notOnList(next.shopping, ['洋蔥', '番茄']), ['番茄']);
});

test('離線：js 資料夾裡的程式都有放進離線清單', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const f of ['dinner', 'recipes']) assert.ok(sw.includes(`./js/${f}.js`), f);
});
