// 日期工具：一律用日本時間（Asia/Tokyo）決定「今天」。
// 日期在程式裡都用 'YYYY-MM-DD' 字串表示。

const JST_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 取得日本時間的今天，例如 '2026-12-28'。now 可傳入測試用的時間。 */
export function todayJST(now = new Date()) {
  return JST_FORMAT.format(now);
}

function toUTC(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** 日期加減天數。 */
export function addDays(dateStr, days) {
  return fromUTC(toUTC(dateStr) + days * 86400000);
}

/** 從 from 到 to 差幾天（to 比較晚就是正數）。 */
export function daysBetween(from, to) {
  return Math.round((toUTC(to) - toUTC(from)) / 86400000);
}

/** 顯示用：'2026-12-30' → '12/30' */
export function shortDate(dateStr) {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${m}/${d}`;
}

export function isValidDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  return fromUTC(toUTC(dateStr)) === dateStr;
}
