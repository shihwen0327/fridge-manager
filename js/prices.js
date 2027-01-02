// 底價本的資料規則（不碰畫面）：從收據抓價格和容量，換算成每 100g（或 100ml、1 個）多少錢來比。

import { isValidDate, daysBetween } from './date.js';

export const PRICES_MAX = 1000; // 最多記幾筆（太舊的先忘）
export const FOOD_TAX = 8;
export const SUPPLY_TAX = 10;
export const PRICE_STORES = [
  { id: 'trial', label: 'トライアル' },
  { id: 'gyomu', label: '業務スーパー' },
  { id: 'other', label: '其他店' },
];
export const SIZE_UNITS = [{ id: 'g', label: 'g' }, { id: 'ml', label: 'ml' }, { id: 'pc', label: '個・枚' }];
const SAME = 0.03; // 差不到 3% 當成一樣

/* ---------- 從收據抓 ---------- */

const toYen = (s) => {
  const t = String(s).replace(/,/g, '');
  const n = Number(t);
  return /^[1-9]\d*$/.test(t) && n <= 99999 ? n : null; // 0 開頭是部門代碼，不是價格
};

/** 商品那一行最後面的價格（整理過的文字：半形、小寫）。沒有就是 null。 */
export function linePrice(norm) {
  const marked = norm.match(/[¥\\※]\s*([\d,]+)\s*円?\s*[※*軽外内]*\s*$/) || norm.match(/(?:^|[^\d,])([\d,]+)\s*円\s*[※*軽外内]*\s*$/);
  if (marked) return toYen(marked[1]);
  const bare = norm.match(/\s([\d,]{2,})\s*[※*軽外内]*\s*$/);
  return bare ? toYen(bare[1]) : null;
}

/** 件數那一行印的單價：2コX単158、@198 X 2、198円×2点。 */
export function qtyLinePrice(norm) {
  const m = norm.match(/(?:単価?|@)\s*[¥\\]?\s*([\d,]+)/)
    || norm.match(/[¥\\]?([\d,]+)\s*円\s*[x×*]/)
    || norm.match(/[x×*]\s*[¥\\]?\s*([\d,]{2,})/);
  return m ? toYen(m[1]) : null;
}

/** 一個多少錢。total：商品那行的價格；printed：件數行印的單價（拍照可能認錯，所以兩個互相檢查）。 */
export function onePrice(total, qty, printed = null) {
  if (!total) return printed;
  if (qty <= 1 || printed === total) return total;
  return Math.round(total / qty);
}

/** 品名裡的容量：500g、1.5L、30枚。有「枚、個」又有公升（ゴミ袋 45L 30枚）時用枚數。沒寫就是 null。 */
export function parseSize(name) {
  const s = String(name ?? '').normalize('NFKC').toLowerCase()
    .replace(/100\s*g\s*(?:当|あた)\S*/g, ' ') // 100g当り 是單價，不是容量
    .replace(/\d{1,2}\s*(?:こ|コ|個)\s*[x×*].*$/, ' '); // 2個X単98 是買幾個
  const pc = s.match(/(\d{1,4})\s*(?:枚|個|コ|こ|ケ|本|玉|粒|ロール|組|パック|p(?![a-z]))/);
  const vol = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|cc)(?![a-z])/);
  const size = (amount, unit) => (amount > 0 ? { amount, unit } : null);
  if (pc && (!vol || vol[2] === 'l')) return size(Number(pc[1]), 'pc');
  if (!vol) return null;
  const n = Number(vol[1]);
  const round = (x) => Math.round(x * 10) / 10;
  if (vol[2] === 'kg') return size(round(n * 1000), 'g');
  if (vol[2] === 'l') return size(round(n * 1000), 'ml');
  return size(n, vol[2] === 'g' ? 'g' : 'ml');
}

const ONLY_PRICE = /^[(\s]*[¥\\]?\s*[\d,]+\s*円?\s*[※*軽外内]*[)\s]*$/;

/** 收據上「小計」「合計」後面的金額；金額可能被拆到下面幾行。 */
function amountAfter(lines, re) {
  const i = lines.findIndex((l) => re.test(l));
  if (i < 0) return null;
  const here = linePrice(lines[i]);
  if (here) return here;
  const next = lines.slice(i + 1, i + 4).find((l) => ONLY_PRICE.test(l));
  return next ? toYen(next.replace(/[^\d,]/g, '')) : null;
}

/** 收據上的商品價格是未稅（'ex'）還是含稅（'in'）；看不出來是 null。norm 是整理過的全文。 */
export function detectTax(norm) {
  const lines = norm.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sub = amountAfter(lines, /小計/);
  const total = amountAfter(lines, /^[^小]*合計/);
  if (sub && total && total >= sub) {
    if (total / sub > 1.05 && total / sub < 1.11) return 'ex';
    if (total === sub) return 'in';
  }
  if (/外税/.test(norm)) return 'ex';
  if (/内税|内消費税|税込/.test(norm)) return 'in';
  return null;
}

/** 收據日期；看不懂、在未來、或超過一年前就用今天。 */
export function receiptDate(norm, today) {
  const m = norm.match(/(20\d{2})\s*[年/.\-]\s*(\d{1,2})\s*[月/.\-]\s*(\d{1,2})/);
  if (!m) return today;
  const d = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return isValidDate(d) && d <= today && daysBetween(d, today) <= 366 ? d : today;
}

/* ---------- 價格紀錄 ---------- */

/** 檢查一筆價格，順便整理欄位；不能用就回傳 null。 */
function okPrice(p) {
  if (!p || typeof p.name !== 'string' || !p.name.trim() || !(Number(p.price) > 0) || !isValidDate(p.date)) return null;
  const sized = Number(p.amount) > 0 && SIZE_UNITS.some((u) => u.id === p.unit);
  return {
    id: p.id,
    name: p.name.trim(),
    label: String(p.label ?? '').trim(),
    store: PRICE_STORES.some((s) => s.id === p.store) ? p.store : 'other',
    price: Number(p.price),
    tax: p.tax === 'ex' ? 'ex' : 'in',
    rate: p.rate === SUPPLY_TAX ? SUPPLY_TAX : FOOD_TAX,
    amount: sized ? Number(p.amount) : null,
    unit: sized ? p.unit : null,
    date: p.date,
  };
}

/** 備份或手機裡的價格：壞掉的丟掉，不讓整份資料失敗。 */
export function okPrices(list, makeId) {
  if (!Array.isArray(list)) return [];
  return list.map(okPrice).filter(Boolean).map((p) => ({ ...p, id: typeof p.id === 'string' && p.id ? p.id : makeId() }));
}

const sameRecord = (a, b) => ['name', 'label', 'store', 'price', 'tax', 'amount', 'unit', 'date'].every((k) => a[k] === b[k]);

/** 記價格；同一張收據再貼一次不會重複記。回傳 { state, added }。 */
export function addPrices(state, entries, makeId) {
  const list = [...(state.prices || [])];
  let added = 0;
  for (const e of entries) {
    const p = okPrice(e);
    if (!p || list.some((x) => sameRecord(x, p))) continue;
    list.push({ ...p, id: makeId() });
    added++;
  }
  if (!added) return { state, added };
  const kept = list.length > PRICES_MAX
    ? [...list].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-PRICES_MAX) : list;
  return { state: { ...state, prices: kept }, added };
}

export function removePrice(state, id) {
  return { ...state, prices: state.prices.filter((p) => p.id !== id) };
}

/* ---------- 換算、比較 ---------- */

/** 用什麼單位比：g、ml、pc（個、枚），沒寫容量就是一份（pack）。單位不同的不能互相比。 */
export const basisOf = (p) => (Number(p.amount) > 0 && p.unit ? p.unit : 'pack');
export const BASIS_LABEL = { g: '100g', ml: '100ml', pc: '1 個', pack: '一份' };

/** 換算後的含稅單價。 */
export function unitPrice(p) {
  const yen = p.tax === 'ex' ? p.price * (1 + (p.rate || FOOD_TAX) / 100) : p.price;
  const b = basisOf(p);
  if (b === 'pack') return yen;
  return b === 'pc' ? yen / p.amount : (yen / p.amount) * 100;
}

/** 顯示用：100g ¥43。小於 100 元留一位小數。 */
export function unitPriceText(p) {
  const v = unitPrice(p);
  return `${BASIS_LABEL[basisOf(p)]} ¥${v < 100 ? Math.round(v * 10) / 10 : Math.round(v).toLocaleString('en-US')}`;
}

// 新的在前面；同一天的，後來記的在前面
const newestFirst = (list) => list.map((p, i) => ({ p, i }))
  .sort((a, b) => (a.p.date === b.p.date ? b.i - a.i : a.p.date < b.p.date ? 1 : -1)).map((x) => x.p);

/**
 * 一種東西的比價：每家店最近一次的單價、底價（最便宜的一次）、哪家比較便宜。
 * 用最近一筆有容量的單位來比；全部都沒容量才用「一份」比。沒紀錄就是 null。
 */
export function summarize(prices, name) {
  const all = newestFirst(prices.filter((p) => p.name === name));
  if (!all.length) return null;
  const basis = basisOf(all.find((p) => basisOf(p) !== 'pack') || all[0]);
  const list = all.filter((p) => basisOf(p) === basis);
  const latest = PRICE_STORES.map((s) => list.find((p) => p.store === s.id)).filter(Boolean);
  const floor = list.reduce((a, b) => (unitPrice(b) < unitPrice(a) ? b : a));
  const sorted = [...latest].sort((a, b) => unitPrice(a) - unitPrice(b));
  let winner = null;
  if (sorted.length > 1) {
    const save = 1 - unitPrice(sorted[0]) / unitPrice(sorted[1]);
    if (save >= SAME) winner = { store: sorted[0].store, percent: Math.round(save * 100), price: sorted[0] };
  }
  return { name, basis, latest, floor, winner, count: all.length, all, lastDate: all[0].date };
}

/** 底價本：每種東西一筆，最近買過的在前面。 */
export function priceBook(prices) {
  return [...new Set(prices.map((p) => p.name))].map((n) => summarize(prices, n))
    .sort((a, b) => (a.lastDate === b.lastDate ? 0 : a.lastDate < b.lastDate ? 1 : -1));
}

/** 現在看到的價格跟底價比。回傳 { percent（正的是比較貴）, floor }；沒得比就是 null。 */
export function compareToFloor(prices, candidate) {
  const p = okPrice({ date: '2000-01-01', ...candidate });
  if (!p) return null;
  const list = prices.filter((x) => x.name === p.name && basisOf(x) === basisOf(p));
  if (!list.length) return null;
  const floor = list.reduce((a, b) => (unitPrice(b) < unitPrice(a) ? b : a));
  return { percent: Math.round((unitPrice(p) / unitPrice(floor) - 1) * 100), floor };
}
