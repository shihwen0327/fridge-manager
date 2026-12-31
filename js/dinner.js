// 「今晚煮什麼」：依冰箱現有的食材挑菜。只讀取庫存，不會改資料。

import { DEFAULT_PRESETS } from './defaults.js';
import { inStock, urgency, unboughtShopping, addShopping, shoppingFromItem } from './logic.js';
import { RECIPES } from './recipes.js';

export const PICK = 3; // 一次給幾道

const STAPLES = ['米']; // 當作家裡都有，不算缺
const MINOR = ['蔥', '薑', '大蒜', '奶油']; // 缺了影響比較小，排序時只算半樣
const FROZEN_MEAT = '冷凍肉'; // 看不出是哪種肉
const MEATS = ['雞肉', '豬肉', '牛肉', '絞肉'];
const SWAPS = { 烏龍麵: ['冷凍烏龍麵'], 冷凍烏龍麵: ['烏龍麵'], 叉燒: ['火腿'] };
const FISH_WORDS = { 鮭魚: /鮭|さけ|サケ|サーモン/, 鱈魚: /鱈|たら|タラ/ };

const PRESET_NAMES = new Set(DEFAULT_PRESETS.map((p) => p.name));

/**
 * 庫存這一筆是哪種食材。內建名稱照原名；自己取的名字（例如「國產豬肉」）找同分類裡包含的內建名稱，
 * 取最長的，所以「紫洋蔥」是洋蔥、不是蔥。
 */
function kindOf(item) {
  const name = item.name.trim();
  if (PRESET_NAMES.has(name)) return name;
  const bare = name.replace(/^冷凍/, '');
  if (PRESET_NAMES.has(bare)) return bare;
  const inside = DEFAULT_PRESETS.filter((p) => p.category === item.category && name.includes(p.name))
    .map((p) => p.name).sort((x, y) => y.length - x.length);
  return inside[0] || name;
}

const isIngredient = (item, name) => kindOf(item) === name;

/** 找最快到期的那一筆；同名的先找，沒有才找可以代替的。 */
function findFor(name, items) {
  const first = (test) => items.filter(test).sort((a, b) => (a.expiry < b.expiry ? -1 : 1))[0];
  const same = first((i) => isIngredient(i, name));
  if (same) return { item: same };
  for (const swap of SWAPS[name] || []) {
    const item = first((i) => isIngredient(i, swap));
    if (item) return { item, note: swap === '火腿' ? '用火腿代替叉燒' : '' };
  }
  if (MEATS.includes(name)) {
    const item = first((i) => i.name === FROZEN_MEAT);
    if (item) return { item, note: `確認冷凍肉是不是${name}`, unsure: true };
  }
  return null;
}

/** 拿一道菜跟庫存比對；主角不在冰箱就回傳 null。items 只放沒過期的。 */
function checkRecipe(recipe, items, today) {
  const have = [];
  const missing = [];
  const notes = [];
  let unsure = false;
  for (const [idx, name] of recipe.ingredients.entries()) {
    const hit = findFor(name, items);
    if (!hit) {
      if (idx === 0) return null;
      if (!STAPLES.includes(name)) missing.push(name);
      continue;
    }
    have.push({ name, soon: urgency(hit.item.expiry, today) === 'soon' });
    if (hit.note) notes.push(hit.note);
    if (hit.unsure) unsure = true;
    if (name === '魚' && recipe.fish && !FISH_WORDS[recipe.fish].test(`${hit.item.name}${hit.item.label || ''}`)) {
      notes.push(`這道用${recipe.fish}`);
    }
    if (name === '麵條') notes.push('要用炒麵用的麵（蒸し中華麺）');
  }
  return { recipe, have, missing, notes, unsure, soon: have.filter((h) => h.soon).map((h) => h.name) };
}

const missingScore = (names) => names.reduce((n, x) => n + (MINOR.includes(x) ? 0.5 : 1), 0);

/**
 * 依庫存排出能煮的菜。過期的食材不拿來推薦。
 * 順序：用掉越多快到期的食材 → 缺越少 → 不用猜是哪種肉 → 時間越短 → 菜單編號。
 */
export function suggestDinner(inventory, today, recipes = RECIPES) {
  const items = inStock(inventory).filter((i) => urgency(i.expiry, today) !== 'expired');
  return recipes
    .map((r) => checkRecipe(r, items, today))
    .filter(Boolean)
    .sort((a, b) => b.soon.length - a.soon.length
      || missingScore(a.missing) - missingScore(b.missing)
      || a.unsure - b.unsure
      || a.recipe.minutes - b.recipe.minutes
      || a.recipe.id - b.recipe.id);
}

/** 第 page 組的 3 道（換到最後會從頭開始）。 */
export function dinnerPage(list, page) {
  const pages = Math.max(1, Math.ceil(list.length / PICK));
  const start = (page % pages) * PICK;
  return { start, picks: list.slice(start, start + PICK) };
}

/** 缺的食材裡，還沒在購物清單上的。 */
export function notOnList(shopping, names) {
  const on = new Set(unboughtShopping(shopping).map((s) => s.name));
  return names.filter((n) => !on.has(n));
}

/** 把缺的食材加進購物清單（帶入常買品項的數量和店家；已經在清單上的不重複加）。 */
export function addMissing(state, names) {
  return names.reduce((s, name) => addShopping(s, shoppingFromItem({ name }, s.presets)), state);
}
