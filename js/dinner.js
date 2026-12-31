// 「今晚煮什麼」：依冰箱現有的食材挑菜。只讀取庫存，不會改資料。

import { DEFAULT_PRESETS } from './defaults.js';
import { inStock, urgency, unboughtShopping, addShopping, shoppingFromItem } from './logic.js';
import { RECIPES } from './recipes.js';

export const PICK = 3; // 一次給幾道

const STAPLES = ['米']; // 當作家裡都有，不算缺
const MINOR = ['蔥', '薑', '大蒜', '奶油']; // 缺了影響比較小，算缺幾樣時只算半樣
const VEG_MAINS = ['高麗菜', '馬鈴薯', '茄子']; // 沒有肉也能煮的菜，排在有肉、魚、蛋的後面一點
const DEFAULT_MINUTES = 15; // 廚師影片沒寫要煮多久，排序時當作 15 分鐘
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
  let main = '';
  for (const [idx, name] of recipe.ingredients.entries()) {
    const hit = findFor(name, items);
    if (!hit) {
      if (idx === 0) return null;
      if (!STAPLES.includes(name)) missing.push(name);
      continue;
    }
    if (idx === 0) main = kindOf(hit.item);
    have.push({ name, soon: urgency(hit.item.expiry, today) === 'soon' });
    if (hit.note) notes.push(hit.note);
    if (hit.unsure) unsure = true;
    if (name === '魚' && recipe.fish && !FISH_WORDS[recipe.fish].test(`${hit.item.name}${hit.item.label || ''}`)) {
      notes.push(`這道用${recipe.fish}`);
    }
    if (name === '麵條') notes.push('要用炒麵用的麵（蒸し中華麺）');
  }
  return { recipe, main, have, missing, notes, unsure, soon: have.filter((h) => h.soon).map((h) => h.name) };
}

const isMinor = (name) => MINOR.includes(name) || STAPLES.includes(name);
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);

/** 這道菜本身的分數（越低越好）：缺的少最重要，再來是能多用一點現有食材。 */
const baseCost = (x) => sum(x.missing, (m) => (isMinor(m) ? 0.5 : 1))
  - 0.1 * x.have.filter((h) => !isMinor(h.name)).length
  + (x.unsure ? 0.25 : 0)
  + (VEG_MAINS.includes(x.recipe.ingredients[0]) ? 0.4 : 0);

/** 每天不同的小變化（0～0.3）：條件差不多的菜輪流排前面，同一天打開順序不變。 */
function dailyShift(id, today) {
  let h = 2166136261;
  for (const c of `${today}#${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (((h ^ (h >>> 13)) >>> 0) / 4294967296) * 0.3;
}

const minutesOf = (x) => x.recipe.minutes || DEFAULT_MINUTES;

/** 用菜名找其他廚師的影片（YouTube、TikTok、抖音的搜尋頁）。 */
export function searchLinks(name) {
  const q = encodeURIComponent(name);
  return {
    youtube: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} 做法`)}`,
    tiktok: `https://www.tiktok.com/search?q=${q}`,
    douyin: `https://www.douyin.com/search/${q}`,
  };
}

/** 跟同一組已經挑好的菜重複多少：同一個主角、同一種煮法、同樣的配菜都扣分。 */
function repeatCost(x, group) {
  return sum(group, (g) => (g.main === x.main ? 2 : 0)
    + (g.recipe.method === x.recipe.method ? 1 : 0)
    + 0.5 * x.have.slice(1).filter((h) => !isMinor(h.name) && g.have.some((y) => y.name === h.name)).length);
}

/**
 * 依全部現有的食材排出菜色，每 3 道一組，組內的主角、煮法盡量不同。
 * 條件差不多的菜每天輪流排前面。快到期不影響順序（食材大多冷凍），只在畫面上標示；過期的不拿來推薦。
 */
export function suggestDinner(inventory, today, recipes = RECIPES) {
  const items = inStock(inventory).filter((i) => urgency(i.expiry, today) !== 'expired');
  const rest = recipes
    .map((r) => checkRecipe(r, items, today))
    .filter(Boolean)
    .map((x) => ({ ...x, cost: baseCost(x) + dailyShift(x.recipe.id, today) }))
    .sort((a, b) => a.cost - b.cost || minutesOf(a) - minutesOf(b) || a.recipe.id - b.recipe.id);
  const out = [];
  while (rest.length) {
    const group = out.slice(out.length - (out.length % PICK));
    let best = 0;
    let bestCost = Infinity;
    rest.forEach((x, i) => {
      const cost = x.cost + repeatCost(x, group);
      if (cost < bestCost - 1e-9) { best = i; bestCost = cost; }
    });
    out.push(rest.splice(best, 1)[0]);
  }
  return out;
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
