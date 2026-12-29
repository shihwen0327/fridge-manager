// AI 認收據：照片縮小後送到自己的 GAS（gas/Code.js），GAS 再交給 Google Gemini 免費方案認字。
// GAS 網址和通關密語只存在這支手機（localStorage），不放在程式碼裡。

const CONFIG_KEY = 'fridge-manager-ai';
const MAX_SIDE = 1600; // 送出去的照片長邊（夠 AI 看清楚，又不會太大）
const TIMEOUT_MS = 60000;

/** GAS 網址看起來對不對（要是 script.google.com 的 /exec）。 */
export function validGasUrl(url) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(url || '').trim());
}

/** 設定是否齊全。 */
export function aiReady(cfg) {
  return !!(cfg && validGasUrl(cfg.url) && String(cfg.pass || '').length > 0);
}

/** 錯誤代碼 → 給人看的說明。 */
export function aiErrorMessage(code) {
  const map = {
    pass: '通關密語不對，請到 ⚙️ 設定檢查',
    not_setup: 'GAS 還沒設定金鑰或通關密語',
    daily_limit: '今天的 AI 認字次數用完了（每天 60 張）',
    quota: 'Gemini 免費額度暫時用完了，過一下再試',
    not_free: '免費方案目前沒有能用的模型',
    no_model: '找不到能用的 Gemini 模型',
    key: 'Gemini API 金鑰不能用，請檢查 GAS 的設定',
    region: 'Gemini 在這個地區不能用',
    empty: 'AI 沒有認出文字',
    offline: '沒有網路',
    timeout: 'AI 太久沒有回應',
    network: '連不到 GAS',
  };
  return map[code] || 'AI 認字失敗';
}

/** 照片縮成多大送出去（比例不變，只縮不放大）。 */
export function sendSize(w, h, max = MAX_SIDE) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

export function loadAiConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null');
    return c && typeof c === 'object' ? { url: String(c.url || ''), pass: String(c.pass || '') } : { url: '', pass: '' };
  } catch {
    return { url: '', pass: '' };
  }
}

export function saveAiConfig(cfg) {
  const url = String(cfg.url || '').trim();
  const pass = String(cfg.pass || '');
  if (!url && !pass) localStorage.removeItem(CONFIG_KEY);
  else localStorage.setItem(CONFIG_KEY, JSON.stringify({ url, pass }));
}

/** 讀照片（用 <img>，iPhone 會照拍照方向轉正），縮小後轉成 JPEG 的 base64。 */
async function photoBase64(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const { w, h } = sendSize(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  } finally {
    URL.revokeObjectURL(src);
  }
}

async function post(cfg, payload) {
  if (!navigator.onLine) throw Object.assign(new Error('offline'), { code: 'offline' });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // text/plain：避免瀏覽器先送 OPTIONS 預檢（GAS 不支援）
    const res = await fetch(cfg.url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ pass: cfg.pass, ...payload }),
      signal: ctrl.signal,
    });
    return await res.json();
  } catch (err) {
    throw Object.assign(new Error(err.name === 'AbortError' ? 'timeout' : 'network'), { code: err.name === 'AbortError' ? 'timeout' : 'network' });
  } finally {
    clearTimeout(timer);
  }
}

/** 測試連線：只檢查 GAS 網址和通關密語，不會用到 Gemini 額度。 */
export async function aiPing(cfg) {
  const r = await post(cfg, { action: 'ping' });
  if (!r || !r.ok) throw Object.assign(new Error(r && r.error), { code: (r && r.error) || 'failed' });
  return true;
}

/** AI 認一張收據照片，回傳文字；失敗時丟出帶 code 的錯誤。 */
export async function readReceiptAI(file, cfg) {
  const image = await photoBase64(file);
  const r = await post(cfg, { image, mime: 'image/jpeg' });
  if (!r || !r.ok) throw Object.assign(new Error(r && r.error), { code: (r && r.error) || 'failed' });
  return String(r.text || '');
}
