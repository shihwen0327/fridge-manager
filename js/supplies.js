// 日用品補貨的資料規則（不碰畫面）：開封日、用完日、預估什麼時候用完、備用幾個。
// 所有函式都不直接改舊資料，而是回傳新的資料。

import { addDays, daysBetween, isValidDate } from './date.js';
import { DEFAULT_SUPPLIES, STORES, SUPPLY_LOW_DAYS } from './defaults.js';

const KEEP_HISTORY = 12; // 每樣最多留幾次紀錄
const RECENT = 3; // 用最近幾次的平均天數來估

/** 做出一樣日用品；沒給的欄位用預設值。 */
export function makeSupply(data, id) {
  return {
    unit: '個', days: 60, store: 'any', keywords: [], openedOn: null, spare: 0, out: false, history: [],
    ...data, id,
  };
}

export function defaultSupplies(makeId) {
  return DEFAULT_SUPPLIES.map((s) => makeSupply({ ...s, keywords: [...s.keywords] }, makeId()));
}

/** 備份或手機裡的日用品：看不懂的欄位改回預設，連名字都沒有的丟掉。不是清單就回傳 null。 */
export function okSupplies(list, makeId) {
  if (!Array.isArray(list)) return null;
  const okRound = (h) => h && isValidDate(h.openedOn) && isValidDate(h.endedOn) && h.openedOn <= h.endedOn;
  return list.filter((s) => s && typeof s.name === 'string' && s.name.trim()).map((s) => makeSupply({
    ...s,
    unit: typeof s.unit === 'string' ? s.unit : '個',
    days: Number(s.days) >= 1 ? Math.round(Number(s.days)) : 60,
    store: STORES.some((x) => x.id === s.store) ? s.store : 'any',
    keywords: Array.isArray(s.keywords) ? s.keywords.filter((k) => typeof k === 'string') : [],
    openedOn: isValidDate(s.openedOn) ? s.openedOn : null,
    spare: Number(s.spare) > 0 ? Math.round(Number(s.spare)) : 0,
    out: s.out === true,
    history: Array.isArray(s.history) ? s.history.filter(okRound).slice(-KEEP_HISTORY) : [],
  }, typeof s.id === 'string' && s.id ? s.id : makeId()));
}

const patch = (state, id, fn) => ({ ...state, supplies: state.supplies.map((s) => (s.id === id ? { ...s, ...fn(s) } : s)) });

export function findSupply(state, name) {
  const key = String(name ?? '').trim();
  return (state.supplies || []).find((s) => s.name === key) || null;
}

export function saveSupply(state, supply, makeId) {
  if (supply.id && state.supplies.some((s) => s.id === supply.id)) return patch(state, supply.id, () => supply);
  return { ...state, supplies: [...state.supplies, makeSupply(supply, makeId())] };
}

export function deleteSupply(state, id) {
  return { ...state, supplies: state.supplies.filter((s) => s.id !== id) };
}

/** 開封：從這一天開始算；有備用的就少一個。 */
export function openSupply(state, id, date) {
  return patch(state, id, (s) => ({ openedOn: date, out: false, spare: Math.max(0, s.spare - 1) }));
}

/** 用完：記下這次用了幾天。openNew＝家裡有備用的，今天接著開新的；沒有就標成「要買」。 */
export function finishSupply(state, id, today, openNew) {
  return patch(state, id, (s) => {
    // 同一天開又同一天用完多半是按錯，不拿來算平均
    const ok = s.openedOn && daysBetween(s.openedOn, today) >= 1;
    return {
      history: ok ? [...s.history, { openedOn: s.openedOn, endedOn: today }].slice(-KEEP_HISTORY) : s.history,
      openedOn: openNew ? today : null,
      spare: openNew ? Math.max(0, s.spare - 1) : 0,
      out: !openNew,
    };
  });
}

/** 買回來：備用加幾個。 */
export function restockSupply(state, id, qty = 1) {
  return patch(state, id, (s) => ({ spare: s.spare + Math.max(1, Math.round(Number(qty)) || 1), out: false }));
}

/** 一個大約用幾天：有紀錄就用最近 3 次的平均，沒有就用設定的天數。 */
export function cycleDays(s) {
  const recent = s.history.slice(-RECENT).map((h) => daysBetween(h.openedOn, h.endedOn));
  if (!recent.length) return { days: s.days, measured: false };
  return { days: Math.max(1, Math.round(recent.reduce((a, b) => a + b, 0) / recent.length)), measured: true };
}

/**
 * 現在的狀況。low＝該買了（快用完或已用完，而且家裡沒有備用）。
 * 沒有在用的（還沒開封、等買新的）used、left、endsOn 是 null。
 */
export function supplyStatus(s, today) {
  const { days, measured } = cycleDays(s);
  if (!s.openedOn) return { days, measured, used: null, left: null, endsOn: null, low: s.out && !s.spare };
  const used = Math.max(0, daysBetween(s.openedOn, today));
  const endsOn = addDays(s.openedOn, days);
  const left = daysBetween(today, endsOn);
  return { days, measured, used, left, endsOn, low: left <= SUPPLY_LOW_DAYS && !s.spare };
}

/** 有沒有開始記：開過、用過、買過都算。 */
export const isTracked = (s) => !!(s.openedOn || s.out || s.spare || s.history.length);

/** 分成「已經在記的」（最快用完的排前面，用完等買的最前面）和「還沒開始記的」。 */
export function groupSupplies(supplies, today) {
  const rank = (s) => {
    const st = supplyStatus(s, today);
    if (st.left === null) return st.low ? -Infinity : Infinity;
    return st.left;
  };
  const tracked = supplies.filter(isTracked).map((s) => ({ s, r: rank(s) }))
    .sort((a, b) => (a.r === b.r ? 0 : a.r < b.r ? -1 : 1)).map((x) => x.s);
  return { tracked, rest: supplies.filter((s) => !isTracked(s)) };
}

/** 該買、但還沒在購物清單上的（分頁上的紅色數字）。 */
export function suppliesToBuy(state, today) {
  const listed = new Set(state.shopping.filter((x) => !x.bought).map((x) => x.name));
  return state.supplies.filter((s) => supplyStatus(s, today).low && !listed.has(s.name));
}

/* ---- 上傳到試算表的「日用品」分頁 ---- */

// 提醒信（deadlines 的 Code.gs supplyNotices_）靠這些欄名，改名要兩邊一起改
export const SHEET = { table: '日用品', cols: ['品名', '狀態', '開始提醒日', '預估用完日', '備用', '哪裡買'] };

/** 只送已經開始記的。日期都是固定的，所以沒開 App 的日子，提醒信也算得出來。 */
export function toRows(state) {
  return state.supplies.filter(isTracked).map((s) => {
    const { endsOn } = supplyStatus(s, '2000-01-01'); // 預估用完日和今天是哪天無關
    return {
      id: s.id,
      品名: s.name,
      狀態: s.openedOn ? '使用中' : s.out && !s.spare ? '要買' : '備用',
      開始提醒日: endsOn ? addDays(endsOn, -SUPPLY_LOW_DAYS) : '',
      預估用完日: endsOn || '',
      備用: s.spare,
      哪裡買: STORES.find((x) => x.id === s.store)?.label || '都可以',
    };
  });
}
