// 冰箱管家：AI 認收據（GAS 轉送照片給 Google Gemini 免費方案）。
// 機密只放在「專案設定 → 指令碼屬性」，不寫在程式裡：
//   GEMINI_API_KEY：Google AI Studio 建立的 API 金鑰
//   APP_PASS：自己訂的通關密語（App 設定裡要填一樣的），防止別人用掉你的額度
// 選填：GEMINI_MODEL（指定模型；沒填就自動挑免費、能看圖的 Flash-Lite / Flash）

var VERSION = '3'; // 改程式時加 1，部署後用狀態查詢確認是新版
var DAILY_LIMIT = 60; // 一天最多認幾張（保護免費額度）
var API = 'https://generativelanguage.googleapis.com/v1beta/';

var PROMPT = [
  'これは日本のスーパーのレシートの写真です。',
  '印字されている文字を、レシートの一番上から一番下まで、印字の順番どおりに1行ずつ書き起こしてください。',
  '1つの商品の品名と金額は、途中で折り返して見えても、必ず1行にまとめてください（例：000300＊明治乳業 おいしい ¥270）。',
  'JANコード（13桁の数字＋JAN）は書かないでください。品名の前の部門コード（000300＊ など）、数量の行（例：2コX単158、@198 X 2）、金額は、印字どおりに残してください。',
  '半角カタカナは半角のまま、読めない文字は省いてください。',
  '説明・見出し・記号の装飾・コードブロックは付けず、書き起こしたテキストだけを出力してください。',
].join('\n');

/* ---------- Web App 入口 ---------- */

function doGet(e) {
  var p = props_();
  return json_({ ok: true, version: VERSION, keySet: !!p.GEMINI_API_KEY, passSet: !!p.APP_PASS, model: p.MODEL_OK || null });
}

function doPost(e) {
  var req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: 'bad_request' }); }
  return json_(handle_(req, props_(), new Date()));
}

/** 主要流程（不碰 GAS 的輸入輸出，方便測試）。 */
function handle_(req, p, now) {
  if (!p.GEMINI_API_KEY || !p.APP_PASS) return { ok: false, error: 'not_setup' };
  if (!samePass_(String(req.pass || ''), p.APP_PASS)) return { ok: false, error: 'pass' };
  if (req.action === 'ping') return { ok: true };
  if (!req.image || typeof req.image !== 'string') return { ok: false, error: 'bad_request' };
  if (!countToday_(now)) return { ok: false, error: 'daily_limit' };
  return readReceipt_(req.image, req.mime || 'image/jpeg', p);
}

/* ---------- 認字 ---------- */

function readReceipt_(b64, mime, p) {
  var models = p.GEMINI_MODEL ? [p.GEMINI_MODEL] : candidateModels_(p);
  if (!models.length) return { ok: false, error: 'no_model' };
  var last = 'failed';
  for (var i = 0; i < models.length; i++) {
    var res = fetch_(API + 'models/' + models[i] + ':generateContent', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': p.GEMINI_API_KEY },
      payload: JSON.stringify(requestBody_(b64, mime)),
      muteHttpExceptions: true,
    });
    var r = classify_(res.code, res.body);
    if (r.ok) {
      if (p.MODEL_OK !== models[i]) setProp_('MODEL_OK', models[i]);
      return { ok: true, text: r.text, model: models[i] };
    }
    last = r.error;
    if (!r.tryNext) return { ok: false, error: r.error };
  }
  return { ok: false, error: last };
}

function requestBody_(b64, mime) {
  return {
    contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: b64 } }] }],
    generationConfig: { temperature: 0 },
  };
}

/**
 * 看 Gemini 的回應：成功就拿出文字；失敗分成「換下一個模型試試」和「直接回報」。
 * 免費方案沒開放的模型會回 404，或 429 且額度是 0。
 */
function classify_(code, body) {
  var data = {};
  try { data = JSON.parse(body || '{}'); } catch (err) { data = {}; }
  if (code === 200) {
    var c = data.candidates && data.candidates[0];
    var parts = (c && c.content && c.content.parts) || [];
    var text = parts.map(function (x) { return x.text || ''; }).join('').trim();
    text = text.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();
    return text ? { ok: true, text: text } : { ok: false, error: 'empty', tryNext: false };
  }
  var msg = String((data.error && data.error.message) || '');
  if (code === 404) return { ok: false, error: 'no_model', tryNext: true };
  if (code === 429) {
    if (/limit:\s*0\b|free_tier.*limit.*\b0\b/i.test(msg)) return { ok: false, error: 'not_free', tryNext: true };
    return { ok: false, error: 'quota', tryNext: false };
  }
  if (code === 400 && /api key|API_KEY/i.test(msg)) return { ok: false, error: 'key', tryNext: false };
  if (code === 403) return { ok: false, error: 'key', tryNext: false };
  if (code === 400 && /location|region|country/i.test(msg)) return { ok: false, error: 'region', tryNext: false };
  return { ok: false, error: 'failed', tryNext: code >= 500 };
}

/** 先用上次成功的模型，再照順序試能看圖的 Flash-Lite、Flash（新版本優先）。 */
function candidateModels_(p) {
  var res = fetch_(API + 'models?pageSize=1000', { headers: { 'x-goog-api-key': p.GEMINI_API_KEY }, muteHttpExceptions: true });
  var list = [];
  if (res.code === 200) {
    try { list = JSON.parse(res.body).models || []; } catch (err) { list = []; }
  }
  var names = rankModels_(list);
  if (p.MODEL_OK) names = [p.MODEL_OK].concat(names.filter(function (n) { return n !== p.MODEL_OK; }));
  return names.slice(0, 6);
}

function rankModels_(models) {
  var picked = models
    .filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0; })
    .map(function (m) { return String(m.name || '').replace(/^models\//, ''); })
    .filter(function (n) { return /^gemini-[\d.]+-flash(-lite)?(-preview[\w-]*)?$/.test(n); });
  var ver = function (n) { return parseFloat(n.match(/^gemini-([\d.]+)/)[1]); };
  var score = function (n) {
    return (/-lite/.test(n) ? 0 : 100) + (/preview/.test(n) ? 50 : 0) - ver(n); // Lite、正式版、新版本優先
  };
  return picked.sort(function (a, b) { return score(a) - score(b); });
}

/* ---------- 小工具 ---------- */

function samePass_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** 今天（日本時間）還能不能再認一張；能的話順便記一次。 */
function countToday_(now) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var key = 'COUNT_' + Utilities.formatDate(now, 'Asia/Tokyo', 'yyyy-MM-dd');
    var store = PropertiesService.getScriptProperties();
    var n = Number(store.getProperty(key) || 0);
    if (n >= DAILY_LIMIT) return false;
    store.setProperty(key, String(n + 1));
    // 清掉以前的計數
    var all = store.getKeys();
    for (var i = 0; i < all.length; i++) if (/^COUNT_/.test(all[i]) && all[i] !== key) store.deleteProperty(all[i]);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function fetch_(url, opt) {
  var res = UrlFetchApp.fetch(url, opt);
  return { code: res.getResponseCode(), body: res.getContentText() };
}

function props_() { return PropertiesService.getScriptProperties().getProperties(); }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, v); }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** 產生一組好輸入的通關密語（英文小寫和數字，4 個一組），例如 k7mq-2xpf-9tab-w3ne。 */
function newPass_() {
  var chars = 'abcdefghijkmnpqrstuvwxyz23456789'; // 去掉容易看錯的 l、o、0、1
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now());
  var out = '';
  for (var i = 0; i < 16; i++) {
    if (i && i % 4 === 0) out += '-';
    out += chars.charAt((bytes[i] + 256) % chars.length);
  }
  return out;
}

/**
 * 設定好 GEMINI_API_KEY 後，在編輯器裡選這個函式按「執行」：
 * 第一次會要求授權；還沒有通關密語時自動產生一組（只顯示在執行紀錄）；最後檢查金鑰能不能用。
 */
function checkSetup() {
  var p = props_();
  if (!p.GEMINI_API_KEY) return Logger.log('❌ 還沒設定 GEMINI_API_KEY');
  if (!p.APP_PASS) {
    p.APP_PASS = newPass_();
    setProp_('APP_PASS', p.APP_PASS);
  }
  Logger.log('🔑 通關密語：' + p.APP_PASS + '（手機的 ⚙️ 設定要填這組；要換的話，到指令碼屬性刪掉 APP_PASS 再執行一次）');
  var names = candidateModels_(p);
  if (!names.length) return Logger.log('❌ 金鑰不能用，或找不到能看圖的 Gemini 模型');
  Logger.log('✅ 金鑰可以用。會依序嘗試的模型：' + names.join(', '));
}
