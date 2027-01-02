// 資料規則（不碰畫面），方便用自動測試檢查。
// 所有函式都不直接改舊資料，而是回傳新的資料。

import { addDays, daysBetween, isValidDate } from './date.js';
import {
  DEFAULT_PRESETS, DEFAULT_KEYWORDS, READINGS, FALLBACK, MEAT_CATEGORY, FREEZE_DAYS, THAW_DAYS, SOON_DAYS,
  LOCATIONS, STORES, CATEGORIES, DEFAULT_SUPPLIES,
} from './defaults.js';
import { defaultSupplies, okSupplies, findSupply, restockSupply, saveSupply } from './supplies.js';
import { linePrice, qtyLinePrice, onePrice, parseSize, okPrices } from './prices.js';

export const DATA_VERSION = 1;
// 預設常買品項的版本：加了新的預設食材就加 1，舊資料打開時會自動補一次
export const PRESETS_VERSION = 2;

export function newId() {
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function initialState(makeId = newId) {
  return {
    version: DATA_VERSION,
    inventory: [],
    presets: DEFAULT_PRESETS.map((p) => ({ id: makeId(), ...p })),
    shopping: [],
    lastBackup: null,
    presetsVersion: PRESETS_VERSION,
    receiptMemory: {},
    supplies: defaultSupplies(makeId),
    prices: [],
  };
}

/** 存在手機裡的資料是哪一版的預設食材（讀不出來就當成 null）。 */
export function storedPresetsVersion(raw) {
  try { return JSON.parse(raw).presetsVersion ?? null; } catch { return null; }
}

/**
 * 舊資料補上新版的東西（只補一次）：日用品清單、底價本，還有預設食材。
 * 預設食材已經有同名的不重複、不改；補過之後自己刪掉的也不會再跑回來。不用補就回傳原本那份資料。
 */
export function upgradeState(old, makeId = newId) {
  if (!old) return old;
  let state = old;
  if (!Array.isArray(state.supplies)) state = { ...state, supplies: defaultSupplies(makeId) };
  if (!Array.isArray(state.prices)) state = { ...state, prices: [] };
  if ((state.presetsVersion || 1) >= PRESETS_VERSION) return state;
  const have = new Set(state.presets.map((p) => p.name));
  const added = DEFAULT_PRESETS.slice(15).filter((p) => !have.has(p.name)).map((p) => ({ id: makeId(), ...p }));
  return { ...state, presets: [...state.presets, ...added], presetsVersion: PRESETS_VERSION };
}

/* ---------- 期限 ---------- */

export function daysLeft(expiry, today) {
  return daysBetween(today, expiry);
}

/** 'expired'（紅）、'soon'（橘，剩 0～2 天）、'ok' */
export function urgency(expiry, today) {
  const d = daysLeft(expiry, today);
  if (d < 0) return 'expired';
  if (d <= SOON_DAYS) return 'soon';
  return 'ok';
}

/* ---------- 冰箱 ---------- */

export function inStock(inventory) {
  return inventory.filter((i) => i.status === 'in');
}

/** 在庫的品項，依期限排序，可依位置篩選（'all' 代表全部）。 */
export function visibleInventory(inventory, location = 'all') {
  return inStock(inventory)
    .filter((i) => location === 'all' || i.location === location)
    .sort((a, b) => (a.expiry === b.expiry ? a.name.localeCompare(b.name, 'zh-Hant') : a.expiry < b.expiry ? -1 : 1));
}

/** 找冰箱裡同名、還在庫的品項（品名完全一樣才算）。 */
export function findInStock(inventory, name) {
  const key = name.trim();
  return visibleInventory(inventory).filter((i) => i.name === key);
}

export function findPreset(presets, name) {
  const key = name.trim();
  return presets.find((p) => p.name === key) || null;
}

/** 畫面上顯示的名字：種類・品項名（品項名是使用者自己加的，可以沒有）。 */
export function itemTitle(item) {
  const label = String(item.label ?? '').trim();
  return label ? `${item.name}・${label}` : item.name;
}

/** 用常買品項做出一筆庫存。 */
export function itemFromPreset(preset, today, makeId = newId) {
  return {
    id: makeId(),
    name: preset.name,
    category: preset.category,
    qty: preset.qty,
    unit: preset.unit,
    location: preset.location,
    purchaseDate: today,
    expiry: addDays(today, preset.days),
    status: 'in',
    endDate: null,
  };
}

export function addItem(state, item) {
  return { ...state, inventory: [...state.inventory, item] };
}

export function updateItem(state, id, changes) {
  return { ...state, inventory: state.inventory.map((i) => (i.id === id ? { ...i, ...changes } : i)) };
}

/** 標記用完（'used'）或丟掉（'discarded'）。 */
export function endItem(state, id, status, today) {
  return updateItem(state, id, { status, endDate: today });
}

/**
 * 改位置時，算出新的期限。
 * 只有「肉類」：冷藏→冷凍 改成今天起 30 天；冷凍→冷藏 改成今天起 2 天。
 * 其他情況期限不變。
 */
export function expiryAfterMove(item, newLocation, today) {
  if (item.category !== MEAT_CATEGORY || item.location === newLocation) return item.expiry;
  if (newLocation === 'freezer') return addDays(today, FREEZE_DAYS);
  if (item.location === 'freezer' && newLocation === 'fridge') return addDays(today, THAW_DAYS);
  return item.expiry;
}

/* ---------- 購物清單 ---------- */

export function unboughtShopping(shopping) {
  return shopping.filter((s) => !s.bought);
}

/** 加入購物清單；同名而且還沒買的已經在清單上，就不重複加。 */
export function addShopping(state, { name, qty = 1, store = 'any' }, makeId = newId) {
  const key = name.trim();
  if (!key) return state;
  if (unboughtShopping(state.shopping).some((s) => s.name === key)) return state;
  return { ...state, shopping: [...state.shopping, { id: makeId(), name: key, qty, store, bought: false }] };
}

/** 用完後要加入購物清單時，帶入常買品項的數量和店家。 */
export function shoppingFromItem(item, presets) {
  const p = findPreset(presets, item.name);
  return { name: item.name, qty: p ? p.qty : 1, store: p ? p.store : 'any' };
}

export function removeShopping(state, id) {
  return { ...state, shopping: state.shopping.filter((s) => s.id !== id) };
}

export function clearBought(state) {
  return { ...state, shopping: unboughtShopping(state.shopping) };
}

/** 勾「已買」：標成已買，並移入冰箱（期限照常買品項，沒有的話冷藏 5 天）。日用品不進冰箱，改成備用加 1。 */
export function buyShopping(state, id, today, makeId = newId) {
  const s = state.shopping.find((x) => x.id === id);
  if (!s || s.bought) return { state, item: null };
  const supply = findPreset(state.presets, s.name) ? null : findSupply(state, s.name);
  if (supply) {
    const marked = { ...state, shopping: state.shopping.map((x) => (x.id === id ? { ...x, bought: true } : x)) };
    return { state: restockSupply(marked, supply.id, s.qty), item: null, supply };
  }
  const p = findPreset(state.presets, s.name) || { ...FALLBACK, name: s.name };
  const item = itemFromPreset({ ...p, qty: s.qty }, today, makeId);
  const next = {
    ...state,
    shopping: state.shopping.map((x) => (x.id === id ? { ...x, bought: true } : x)),
    inventory: [...state.inventory, item],
  };
  return { state: next, item };
}

/** 冰箱還有的品名（給購物清單標「家裡還有」）。 */
export function stockNames(inventory) {
  return new Set(inStock(inventory).map((i) => i.name));
}

/* ---------- 常買品項 ---------- */

export function savePreset(state, preset, makeId = newId) {
  if (preset.id && state.presets.some((p) => p.id === preset.id)) {
    return { ...state, presets: state.presets.map((p) => (p.id === preset.id ? { ...p, ...preset } : p)) };
  }
  return { ...state, presets: [...state.presets, { ...preset, id: makeId() }] };
}

export function deletePreset(state, id) {
  return { ...state, presets: state.presets.filter((p) => p.id !== id) };
}

/** 排序：dir = -1 往上、+1 往下。 */
export function movePreset(state, id, dir) {
  const list = [...state.presets];
  const i = list.findIndex((p) => p.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return state;
  [list[i], list[j]] = [list[j], list[i]];
  return { ...state, presets: list };
}

/* ---------- 收據（レシート） ---------- */

/** 讓比對不分全形半形、大小寫、片假名平假名。 */
export function normalizeText(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

// 不是商品的行：合計、找零、稅金、付款方式、店名地址電話、日期收銀機編號、值引……
// （比對的是 normalizeText 之後的字：片假名已經變成平假名、英文變小寫）
const NOT_ITEM = new RegExp([
  '合計', '小計', '釣', 'おつり', '預り', '預か', '税', '%', 'ぽいんと', 'くれじっと', 'かーど', '領収', '現金',
  '割引', '値引', '引き', 'くーぽん', '電話', 'tel', 'fax', '登録番号', '対象', '点数', '買上', 'ありがと', '来店',
  'れじ', '責', '担当', 'no\\.', '〒', '支払', 'でんしまねー', 'paypay', 'ぺいぺい', 'ばーこーど', '返品', '会員',
  '丁目', '番地', '[都道府県].{0,6}[市区町村]', '株式会社', '有限会社', '営業時間', 'no\\.?\\s*\\d', '^です$',
  '\\d{4}\\s*[年/.\\-]\\s*\\d{1,2}', '\\d{1,2}月\\d{1,2}日', '\\d{1,2}:\\d{2}',
  '(?:とらいある|業務すーぱー|trial).*店', '^(?:とらいある|すーぱーせんたーとらいある|業務すーぱー|trial)$',
].join('|'));

// 只有價格的行（原況文字有時會把價格那一欄拆到別的行）
const PRICE_ONLY = /^[(\s]*[-−]?\s*[¥\\]?\s*[-−]?[\d,]+\s*円?\s*[※*軽外内]*[)\s]*$/;

// 印在品名下一行的件數：「2コX単158」「(2個 × 単価 158)」「@198 X 2」「198円×2点」
const QTY_LINE = [
  /^[(\s]*(\d{1,2})\s*(?:こ|個|点|本|袋|p|ぱっく)?\s*[x×*]\s*(?:単価?|@)?\s*[¥\\]?\s*[\d,]+/,
  /^[(\s]*(?:単価?|@)\s*[¥\\]?\s*[\d,]+\s*円?\s*[x×*]\s*(\d{1,2})(?!\d)/,
  /^[(\s]*[¥\\]?[\d,]+\s*円\s*[x×*]\s*(\d{1,2})(?!\d)/,
  // 只有「價格 X 件數」：拍照認字常把 @ 認成數字（@198 X 2 → 6198 X 2）
  /^[(\s]*[@¥\\]?\s*[\d,]{2,}\s*[x×*]\s*(\d{1,2})\s*(?:こ|個|点)?[)\s]*$/,
];

// 商品條碼（JAN）一整行：4571228942497JAN
const BARCODE = /^\d{8,14}\s*(?:jan)?$/;
// 前面有部門代碼的商品行（業務スーパー）：000300＊明治乳業
const CODE_ITEM = /^\d{3,6}\s*[*＊]/;
// 行尾有價格：¥158、158※
const ENDS_PRICE = /(?:[¥\\]\s*[\d,]+|\d{2,})\s*[)※*軽外内]*$/;

const okQty = (n) => (n >= 1 && n <= 20 ? n : 1);

function lineQty(norm) {
  // 只看「×2」「2点」「2個X単98」這種明確的件數；「10個入」「3P」是一包裡的數量，不算
  const m = norm.match(/(\d{1,2})\s*(?:こ|個)\s*[x×*]/)
    || norm.match(/[×x*]\s*(\d{1,2})(?!\d)/)
    || norm.match(/(\d{1,2})\s*点/);
  return m ? okQty(Number(m[1])) : 1;
}

function qtyLine(norm) {
  for (const re of QTY_LINE) {
    const m = norm.match(re);
    if (m) return okQty(Number(m[1]));
  }
  return 0;
}

const LETTERS = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}a-z]/giu;

/** 收據上的品名：轉成一般寫法，去掉行首記號、商品代碼、行尾價格和稅率記號。 */
function cleanName(line) {
  return line.normalize('NFKC')
    .replace(/^[\s*＊※◎●○・#]+/, '')
    .replace(/^\d{3,6}\s*[*＊]\s*/, '')
    .replace(/^\d{6,}\s+/, '')
    .replace(/\s*[¥\\]?\s*[-−]?[\d,]+\s*円?\s*[※*軽外内]*\s*$/, '')
    .replace(/\s*[※*軽]+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// 日文字（漢字、平假名、片假名、半形片假名、長音、濁點）
const JP = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\u30fc\\u3005\\uff66-\\uff9f]';
const JP_GAP = new RegExp(`(${JP}) (?=${JP})`, 'gu');

/** 整理手機認字（Tesseract）的結果：日文字之間多出來的單一空格拿掉、連續空格變一個、空行拿掉。 */
export function cleanOcrText(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\u3000]+/g, (m) => (m.length > 1 ? '  ' : ' '))
      .replace(JP_GAP, '$1')
      .replace(/ {2,}/g, ' ')
      .trim())
    .filter(Boolean)
    .join('\n');
}

/** 收據寫法的核心（拿來記成「收據上的叫法」）：去掉容量、件數、包裝這些。 */
export function receiptWord(name) {
  const word = String(name ?? '').normalize('NFKC')
    .split(' ')
    .filter((w) => !/^[\d.,]+\s*(g|kg|ml|l|p|個|こ|コ|本|枚|袋|玉|入|パック|ケ|ｹ|cm|%)?(入)?$/i.test(w))
    .join(' ')
    .trim();
  return word || String(name ?? '').trim();
}

/** 收據上的一行 → 品項名：去掉代碼、記號、價格、容量，半形片假名變全形。 */
export function receiptLabel(line) {
  return receiptWord(cleanName(line).normalize('NFKC'));
}

/** 認得收據是哪一家。 */
export function detectStore(text) {
  const norm = normalizeText(text);
  if (/とらいある|trial/.test(norm)) return 'trial';
  if (/業務すーぱー/.test(norm)) return 'gyomu';
  return null;
}

/** 常買品項在收據上的叫法（含品名本身和日文讀音）。 */
export function presetKeywords(p) {
  const list = Array.isArray(p.keywords) ? p.keywords : (DEFAULT_KEYWORDS[p.name] || []);
  return [...new Set([p.name, ...list, ...(READINGS[p.name] || [])].map((w) => normalizeText(w).replace(/\s+/g, '')).filter(Boolean))];
}

/**
 * 讀收據文字。每一行商品只對應一個常買品項（叫法最長、最具體的那個）；
 * 下一行如果是件數（2コX単158、@198 X 2），就改用那個件數。
 * 回傳 { store, found: [{ presetId, name, qty, lines }], unknown: [{ name, qty, line }] }，依收據上出現的順序。
 * 日用品也一起比對（presetId 是 's:' 加上日用品 id）。每筆另外帶 price（一個多少錢，看不出來是 null）和 size（容量）。
 */
/**
 * 整理收據的行：拿掉商品條碼（JAN）行；有部門代碼的收據（業務スーパー），
 * 品名被拆成兩行時（000300＊明治乳業／おいしい¥270）接回一行。
 */
function receiptLines(text) {
  // AI 有時把條碼和品名寫在同一行（4902705126558JAN 000300＊明治乳業…）：先拿掉前面的條碼
  const lines = String(text ?? '').split(/\r?\n/)
    .map((l) => l.trim().replace(/^[0-9０-９]{8,14}\s*(?:jan|ＪＡＮ)\s*(?=\S)/i, ''))
    .filter(Boolean);
  // 兩行以上有部門代碼，或有一行部門代碼又有條碼行（只買一樣時），就當成這種格式
  const codes = lines.filter((l) => CODE_ITEM.test(normalizeText(l))).length;
  const coded = codes >= 2 || (codes === 1 && lines.some((l) => BARCODE.test(normalizeText(l))));
  const out = [];
  let open = false; // 上一行商品還沒看到價格：下一行可能是品名的後半
  for (const line of lines) {
    const n = normalizeText(line);
    if (BARCODE.test(n)) { open = false; continue; }
    const cont = coded && open && !CODE_ITEM.test(n) && !PRICE_ONLY.test(n) && !qtyLine(n) && !NOT_ITEM.test(n)
      && (n.match(LETTERS) || []).length > 0;
    if (cont) {
      out[out.length - 1] += ` ${line}`;
      open = !ENDS_PRICE.test(n);
      continue;
    }
    out.push(line);
    open = coded && CODE_ITEM.test(n) && !ENDS_PRICE.test(n);
  }
  return { lines: out, coded };
}

export const supplyChoice = (id) => `s:${id}`;
/** 收據的選擇如果是日用品（'s:…'），回傳那樣日用品，不是就 null。 */
export function choiceSupply(state, choice) {
  return (state.supplies || []).find((s) => supplyChoice(s.id) === choice) || null;
}

export function parseReceipt(text, presets, supplies = []) {
  const keys = [
    ...presets.map((p) => ({ p, words: presetKeywords(p) })),
    ...supplies.map((s) => ({ p: { id: supplyChoice(s.id), name: s.name, qty: 1 }, words: presetKeywords(s) })),
  ];
  const found = []; // 每一行商品各自一筆（同種類也分開，讓使用者各自改）
  const unknown = [];
  let last = null; // 上一個商品：件數行要算在它身上
  let wait = null; // 還沒看到價格的商品（價格可能在下一行）
  const { lines, coded } = receiptLines(text);
  const priceOnly = (l) => l !== undefined && PRICE_ONLY.test(normalizeText(l)) && !qtyLine(normalizeText(l));
  // 品名行沒有價格時先等下一行；連續兩個都沒有，代表價格被拆成另一欄，對不起來就不猜
  const addPrice = (item, norm, n, per) => {
    item.size = parseSize(item.text || item.name);
    item.total = linePrice(norm);
    item.price = onePrice(item.total, n);
    wait = item.total ? null : { item, sure: wait === null, n };
    last = { setQty: (k, printed) => {
      item.qty = k * per;
      item.price = onePrice(item.total, k, printed);
    } };
  };
  for (const [at, line] of lines.entries()) {
    const norm = normalizeText(line);
    const q = qtyLine(norm);
    if (q) {
      if (last) last.setQty(q, qtyLinePrice(norm));
      last = null;
      wait = null;
      continue;
    }
    if (PRICE_ONLY.test(norm)) {
      if (wait && wait.sure && !priceOnly(lines[at + 1]) && !/[-−]/.test(norm)) {
        wait.item.total = linePrice(` ${norm.replace(/[()]/g, '')}`);
        wait.item.price = onePrice(wait.item.total, wait.n);
        wait = null;
      }
      continue;
    }
    if (NOT_ITEM.test(norm)) { last = null; wait = null; continue; }
    let best = null;
    const flat = norm.replace(/\s+/g, ''); // 比對時不管空格（AI／原況文字有時多空格、有時沒有）
    for (const { p, words } of keys) {
      for (const w of words) {
        if (flat.includes(w) && (!best || w.length > best.len)) best = { p, len: w.length };
      }
    }
    const n = lineQty(norm);
    if (best) {
      const per = Number(best.p.qty) || 1;
      const hit = { presetId: best.p.id, name: best.p.name, qty: n * per, lines: [line], text: cleanName(line) };
      found.push(hit);
      addPrice(hit, norm, n, per);
      continue;
    }
    // 有部門代碼的收據，商品一定有代碼：沒有代碼的行（店名、公司名）不列出來
    if (coded && !CODE_ITEM.test(norm)) { last = null; continue; }
    const name = cleanName(line);
    if ((name.match(LETTERS) || []).length < 2) { last = null; continue; }
    const u = { name, qty: n, line };
    unknown.push(u);
    addPrice(u, norm, n, 1);
  }
  for (const x of [...found, ...unknown]) delete x.total;
  return { store: detectStore(text), found, unknown };
}

/** 只要對應到的常買品項（舊的用法）。 */
export function matchReceipt(text, presets) {
  return parseReceipt(text, presets).found;
}

/** 把收據上的寫法記到常買品項的「收據上的叫法」，下次就認得。 */
export function learnKeyword(state, presetId, word) {
  const w = receiptWord(word);
  if ((w.match(LETTERS) || []).length < 2) return state;
  const supply = choiceSupply(state, presetId);
  const p = supply || state.presets.find((x) => x.id === presetId);
  if (!p) return state;
  const same = (k) => normalizeText(k).replace(/\s+/g, '') === normalizeText(w).replace(/\s+/g, '');
  // 以前學錯到別的品項：那邊的這個寫法拿掉，不然會一直被認成舊的
  let next = state;
  for (const o of state.presets) {
    if (o.id !== p.id && Array.isArray(o.keywords) && o.keywords.some(same)) {
      next = savePreset(next, { ...o, keywords: o.keywords.filter((k) => !same(k)) });
    }
  }
  for (const o of state.supplies || []) {
    if (o.id !== p.id && o.keywords.some(same)) next = saveSupply(next, { ...o, keywords: o.keywords.filter((k) => !same(k)) });
  }
  if (supply) return p.keywords.some(same) ? next : saveSupply(next, { ...p, keywords: [...p.keywords, w] });
  const list = Array.isArray(p.keywords) ? p.keywords : [...(DEFAULT_KEYWORDS[p.name] || [])];
  if (list.some(same)) {
    return Array.isArray(p.keywords) ? next : savePreset(next, { ...p, keywords: list });
  }
  return savePreset(next, { ...p, keywords: [...list, w] });
}

/* ---------- 收據記憶 ---------- */

// 最多記幾筆（太舊的先忘），相似度到多少算「很像」
export const MEMORY_MAX = 300;
const SIMILAR = 0.6;

/** 記憶用的鑰匙：去掉容量、空格，片假名平假名、全形半形都當成一樣。 */
function memoryKey(name) {
  return normalizeText(receiptWord(name)).replace(/\s+/g, '');
}

/** 兩個寫法有多像（0～1）：相鄰兩個字一組，看有多少組一樣。 */
export function similarity(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const pairs = (s) => Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2));
  const left = pairs(a);
  const pool = pairs(b);
  let same = 0;
  for (const p of left) {
    const i = pool.indexOf(p);
    if (i >= 0) { same++; pool.splice(i, 1); }
  }
  return (2 * same) / (a.length + b.length - 2);
}

/**
 * 收據上認不出來的寫法，以前選過什麼？
 * 回傳 null，或 { choice: ''（不要）/'new'（新東西）/常買品項 id, name（新東西的名字）, similar（是不是只是很像）}。
 * 相似比對只拿自己教過的叫法和記過的新東西，不拿內建叫法（太短，容易亂猜）。
 */
export function recallReceipt(state, name) {
  const key = memoryKey(name);
  if ((key.match(LETTERS) || []).length < 2) return null;
  const mem = state.receiptMemory || {};
  const hit = mem[key];
  if (hit) return { choice: hit.choice === 'new' ? 'new' : '', name: hit.name, similar: false };
  let best = null;
  const consider = (k, choice, newName) => {
    const score = similarity(key, k);
    if (score >= SIMILAR && (!best || score > best.score)) best = { score, choice, name: newName };
  };
  for (const [k, m] of Object.entries(mem)) if (m.choice === 'new') consider(k, 'new', m.name);
  for (const p of state.presets) {
    const builtIn = new Set((DEFAULT_KEYWORDS[p.name] || []).map(memoryKey));
    for (const w of Array.isArray(p.keywords) ? p.keywords : []) {
      const k = memoryKey(w);
      if (!builtIn.has(k)) consider(k, p.id);
    }
  }
  for (const s of state.supplies || []) {
    const builtIn = new Set((DEFAULT_SUPPLIES.find((d) => d.name === s.name)?.keywords || []).map(memoryKey));
    for (const w of s.keywords) {
      const k = memoryKey(w);
      if (!builtIn.has(k)) consider(k, supplyChoice(s.id));
    }
  }
  return best ? { choice: best.choice, name: best.name, similar: true } : null;
}

/**
 * 記住這次怎麼選：「當成新東西」記名字；App 有建議但改成「不要」就記「不要」；
 * 選常買品項時由 learnKeyword 記叫法，這裡把舊記憶拿掉。
 */
export function rememberReceipt(state, name, choice, newName = '', suggested = false) {
  const key = memoryKey(name);
  if ((key.match(LETTERS) || []).length < 2) return state;
  const mem = { ...(state.receiptMemory || {}) };
  let entry = null;
  if (choice === 'new') {
    if (!String(newName).trim()) return state;
    entry = { choice: 'new', name: String(newName).trim() };
  } else if (choice === '') {
    if (!suggested) return state;
    entry = { choice: 'skip' };
  }
  delete mem[key];
  if (entry) mem[key] = entry; // 放到最後面＝最新
  const keys = Object.keys(mem);
  for (const k of keys.slice(0, Math.max(0, keys.length - MEMORY_MAX))) delete mem[k];
  return { ...state, receiptMemory: mem };
}

/**
 * 把勾選的收據品項一次入庫；購物清單上同名還沒買的，一起標成已買。
 * picks：{ presetId, qty } 是常買品項；{ name, qty } 是不在常買品項的東西（冷藏 5 天）。
 * presetId 是日用品（'s:…'）時不進冰箱，備用加 qty。
 * 每個 pick 各自一筆（同種類也不合併）；可以另外帶 label（品項名）、location、expiry 蓋掉預設。
 */
export function addFromReceipt(state, picks, today, makeId = newId) {
  const items = [];
  const restocked = [];
  let base = state;
  for (const { presetId, name, qty, label, location, expiry } of picks) {
    const supply = choiceSupply(state, presetId);
    if (supply) {
      base = restockSupply(base, supply.id, qty);
      restocked.push(supply);
      continue;
    }
    const p = presetId
      ? state.presets.find((x) => x.id === presetId)
      : (name && String(name).trim() ? (findPreset(state.presets, String(name)) || { ...FALLBACK, name: String(name).trim() }) : null);
    if (!p) continue;
    const item = itemFromPreset({ ...p, qty: Number(qty) > 0 ? Number(qty) : p.qty }, today, makeId);
    if (LOCATIONS.some((l) => l.id === location)) item.location = location;
    if (isValidDate(expiry)) item.expiry = expiry;
    const tag = String(label ?? '').trim();
    if (tag) item.label = tag;
    items.push(item);
  }
  const names = new Set([...items, ...restocked].map((i) => i.name));
  return {
    items,
    restocked,
    state: {
      ...base,
      inventory: [...state.inventory, ...items],
      shopping: state.shopping.map((s) => (!s.bought && names.has(s.name) ? { ...s, bought: true } : s)),
    },
  };
}

/* ---------- 備份 ---------- */

const LOC_IDS = LOCATIONS.map((l) => l.id);
const STORE_IDS = STORES.map((s) => s.id);
const STATUS = ['in', 'used', 'discarded'];

/** 收據記憶：格式不對的就丟掉（不讓整個匯入失敗）。 */
function okMemory(mem) {
  if (!mem || typeof mem !== 'object' || Array.isArray(mem)) return {};
  return Object.fromEntries(Object.entries(mem).filter(([, m]) => m
    && ((m.choice === 'new' && typeof m.name === 'string' && m.name.trim()) || m.choice === 'skip')));
}

/** 檢查備份檔內容；回傳 { ok, state } 或 { ok:false, error }。 */
export function parseBackup(obj) {
  const fail = (error) => ({ ok: false, error });
  if (!obj || typeof obj !== 'object') return fail('檔案內容不是冰箱管家的備份');
  const { inventory, presets, shopping } = obj;
  if (!Array.isArray(inventory) || !Array.isArray(presets) || !Array.isArray(shopping)) {
    return fail('檔案內容不是冰箱管家的備份');
  }
  const okItem = (i) => i && typeof i.name === 'string' && typeof i.id === 'string'
    && LOC_IDS.includes(i.location) && STATUS.includes(i.status) && isValidDate(i.expiry);
  const okPreset = (p) => p && typeof p.name === 'string' && LOC_IDS.includes(p.location)
    && Number.isFinite(p.days) && STORE_IDS.includes(p.store);
  const okShop = (s) => s && typeof s.name === 'string' && typeof s.id === 'string' && STORE_IDS.includes(s.store);
  if (!inventory.every(okItem) || !presets.every(okPreset) || !shopping.every(okShop)) {
    return fail('備份檔裡有看不懂的資料，可能已經損壞');
  }
  return {
    ok: true,
    state: upgradeState({
      version: DATA_VERSION,
      inventory,
      presets: presets.map((p) => ({ ...p, id: p.id || newId(), category: CATEGORIES.includes(p.category) ? p.category : '其他' })),
      shopping,
      lastBackup: obj.lastBackup || null,
      presetsVersion: obj.presetsVersion,
      receiptMemory: okMemory(obj.receiptMemory),
      supplies: okSupplies(obj.supplies, newId) || undefined, // 舊備份沒有這一項，由 upgradeState 補上預設
      prices: okPrices(obj.prices, newId),
    }),
  };
}
