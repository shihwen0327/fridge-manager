import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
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

test('菜單：159 道，編號、菜名、影片都不重複', () => {
  assert.equal(RECIPES.length, 159);
  for (const key of ['id', 'name', 'url']) assert.equal(new Set(RECIPES.map((r) => r[key])).size, RECIPES.length, key);
  for (const r of RECIPES) {
    if (r.source === 'TikTok') {
      assert.match(r.url, /^https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d{19}$/);
      assert.ok(r.chef && r.serves >= 0, r.name);
      continue;
    }
    if (r.source === 'YouTube') {
      assert.match(r.url, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
      assert.match(r.length, /^\d+:\d\d$/);
      continue;
    }
    assert.match(r.url, /^https:\/\/delishkitchen\.tv\/recipes\/\d{18}$/);
    assert.ok(r.minutes >= 5 && r.minutes <= 20 && r.serves >= 1, r.name);
  }
});

test('菜單：食材名稱都對得上常買品項（少數不在內建清單的要明列）', () => {
  const known = new Set([...DEFAULT_PRESETS.map((p) => p.name), '白菜', '泡菜', '叉燒', '蘆筍', '木耳', '蒜苗', '韭菜', '冬粉']);
  for (const r of RECIPES) for (const i of r.ingredients) assert.ok(known.has(i), `${r.name}：${i}`);
});

test('推薦：沒有主角、冰箱空的，都不推薦', () => {
  assert.deepEqual(D.suggestDinner([], TODAY), []);
  assert.deepEqual(D.suggestDinner([item('青椒'), item('洋蔥')], TODAY), []);
});

test('推薦：過期和用完的食材不算', () => {
  assert.deepEqual(D.suggestDinner([item('豬肉', '2026-12-30'), item('雞肉', '2027-01-05', { status: 'used' })], TODAY), []);
  assert.ok(D.suggestDinner([item('豬肉', TODAY)], TODAY).length > 0, '今天到期還可以用');
});

const freezer = ['豬肉', '雞肉', '牛肉', '魚', '蝦', '絞肉'].map((n) => [n, '2027-01-28']);
const side = [['高麗菜', '2027-01-08'], ['洋蔥', '2027-01-12'], ['雞蛋', '2027-01-10'], ['冷凍烏龍麵', '2027-01-28']];
const stock = (list) => list.map(([name, d]) => item(name, d));

test('推薦：每一次 3 道的主角和煮法都不同（食材夠多時，前 3 組）', () => {
  const list = D.suggestDinner(stock([...freezer, ...side]), TODAY);
  for (const page of [0, 1, 2]) {
    const { picks } = D.dinnerPage(list, page);
    assert.equal(new Set(picks.map((x) => x.main)).size, 3, `第 ${page + 1} 組主角`);
    assert.equal(new Set(picks.map((x) => x.recipe.method)).size, 3, `第 ${page + 1} 組煮法`);
  }
});

test('推薦：快到期不影響順序，只標示', () => {
  const names = (l) => D.suggestDinner(stock(l), TODAY).map((x) => x.recipe.name);
  const urgent = [['豬肉', '2027-01-01'], ...freezer.slice(1), ...side];
  assert.deepEqual(names(urgent), names([...freezer, ...side]));
  assert.ok(D.suggestDinner(stock(urgent), TODAY).some((x) => x.soon.includes('豬肉')));
});

test('推薦：第一道不缺主要食材；不會為了換花樣推缺一堆的菜', () => {
  const list = D.suggestDinner(stock([['豬肉', '2027-01-28'], ['高麗菜', '2027-01-08'], ['雞蛋', '2027-01-10']]), TODAY);
  assert.deepEqual(list[0].missing, []);
  assert.ok(D.dinnerPage(list, 0).picks.every((x) => x.missing.length <= 2));
});

test('推薦：同一天順序固定；連續幾天第一組會換；換了也不推缺主要食材的菜', () => {
  const items = stock([...freezer, ...side]);
  const top = (day) => D.dinnerPage(D.suggestDinner(items, day), 0).picks;
  assert.deepEqual(top(TODAY), top(TODAY));
  const days = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'];
  assert.ok(new Set(days.map((d) => top(d).map((x) => x.recipe.id).join())).size >= 4);
  for (const d of days) for (const x of top(d)) assert.ok(x.missing.length <= 1, `${d} ${x.recipe.name}`);
});

test('推薦：每道菜只出現一次', () => {
  const list = D.suggestDinner(stock([...freezer, ...side]), TODAY);
  assert.equal(new Set(list.map((x) => x.recipe.id)).size, list.length);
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

test('推薦：只有蔬菜時也有菜，但有肉時肉的菜在前面', () => {
  assert.equal(D.suggestDinner([item('高麗菜')], TODAY)[0].recipe.ingredients[0], '高麗菜');
  assert.equal(D.suggestDinner([item('高麗菜'), item('豬肉')], TODAY)[0].main, '豬肉');
});

test('找其他廚師：YouTube、TikTok、抖音搜尋網址', () => {
  const l = D.searchLinks('番茄炒蛋');
  assert.ok(new URL(l.youtube).searchParams.get('search_query').startsWith('番茄炒蛋'));
  assert.equal(new URL(l.tiktok).searchParams.get('q'), '番茄炒蛋');
  assert.equal(decodeURIComponent(new URL(l.douyin).pathname), '/search/番茄炒蛋');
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
  for (const f of readdirSync(new URL('../js/', import.meta.url))) assert.ok(sw.includes(`./js/${f}'`), f);
});
