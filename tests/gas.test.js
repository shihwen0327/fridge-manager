// 在 Node 裡模擬 GAS 環境，檢查 gas/Code.js（AI 認收據的轉送程式）。
// 不會真的連 Gemini：UrlFetchApp 換成假的。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const SRC = readFileSync(new URL('../gas/Code.js', import.meta.url), 'utf8');

function load({ props = {}, routes = {} } = {}) {
  const store = new Map(Object.entries(props));
  const calls = [];
  const logs = [];
  const ctx = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => Object.fromEntries(store),
        getProperty: (k) => (store.has(k) ? store.get(k) : null),
        setProperty: (k, v) => store.set(k, v),
        deleteProperty: (k) => store.delete(k),
        getKeys: () => [...store.keys()],
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      formatDate: (d) => d.toISOString().slice(0, 10),
      DigestAlgorithm: { SHA_256: 'sha256' },
      getUuid: () => Math.random().toString(36),
      computeDigest: (alg, str) => [...require('node:crypto').createHash('sha256').update(str).digest()].map((b) => (b > 127 ? b - 256 : b)),
    },
    UrlFetchApp: {
      fetch(url, opt = {}) {
        calls.push({ url, opt });
        const hit = Object.entries(routes).find(([k]) => url.includes(k));
        const [code, body] = hit ? hit[1] : [404, '{"error":{"message":"not found"}}'];
        return { getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) };
      },
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    Logger: { log(m) { logs.push(String(m)); } },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { ctx, store, calls, logs };
}

const KEY = { GEMINI_API_KEY: 'k', APP_PASS: 'secret' };
const NOW = new Date('2026-12-29T03:00:00Z');
const MODELS = [200, { models: [
  { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-3.6-flash-lite-preview-12-2026', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] },
  { name: 'models/gemini-embedding-2', supportedGenerationMethods: ['embedContent'] },
  { name: 'models/gemini-3.5-flash-tts', supportedGenerationMethods: ['generateContent'] },
] }];
const OK_TEXT = [200, { candidates: [{ content: { parts: [{ text: '```\n国産若鶏ムネ肉 ※798\n  2コX単158\n```' }] } }] }];

test('GAS：沒設定金鑰或密語時不會呼叫 Gemini', () => {
  const { ctx, calls } = load();
  assert.deepEqual({ ...ctx.handle_({ pass: 'x', image: 'aaa' }, {}, NOW) }, { ok: false, error: 'not_setup' });
  assert.equal(calls.length, 0);
});

test('GAS：通關密語錯了就擋下；ping 只檢查密語', () => {
  const { ctx, calls } = load({ props: KEY });
  assert.equal(ctx.handle_({ pass: 'wrong', image: 'aaa' }, KEY, NOW).error, 'pass');
  assert.equal(ctx.handle_({ pass: 'secre', image: 'aaa' }, KEY, NOW).error, 'pass');
  assert.equal(ctx.handle_({ pass: 'secret', action: 'ping' }, KEY, NOW).ok, true);
  assert.equal(calls.length, 0);
});

test('GAS：挑模型時 Flash-Lite 正式版、新版本優先，不挑 live／tts／embedding', () => {
  const { ctx } = load();
  assert.deepEqual([...ctx.rankModels_(MODELS[1].models)], [
    'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-3.6-flash-lite-preview-12-2026', 'gemini-3.5-flash',
  ]);
});

test('GAS：成功時回傳書き起こし的文字（去掉 ``` 包裝），並記住能用的模型', () => {
  const { ctx, store, calls } = load({ props: KEY, routes: { 'models?': MODELS, 'gemini-3.5-flash-lite:generateContent': OK_TEXT } });
  const r = ctx.handle_({ pass: 'secret', image: 'aaa' }, ctx.props_(), NOW);
  assert.deepEqual({ ...r }, { ok: true, text: '国産若鶏ムネ肉 ※798\n  2コX単158', model: 'gemini-3.5-flash-lite' });
  assert.equal(store.get('MODEL_OK'), 'gemini-3.5-flash-lite');
  const gen = calls.find((c) => c.url.includes(':generateContent'));
  assert.equal(gen.opt.headers['x-goog-api-key'], 'k', '金鑰放在標頭，不放在網址');
  assert.ok(!gen.url.includes('key='));
  const body = JSON.parse(gen.opt.payload);
  assert.equal(body.contents[0].parts[1].inline_data.data, 'aaa');
});

test('GAS：免費方案沒開放的模型（404、429 額度 0）會換下一個', () => {
  const { ctx } = load({ props: KEY, routes: {
    'models?': MODELS,
    'gemini-3.5-flash-lite:generateContent': [429, { error: { message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0' } }],
    'gemini-2.5-flash-lite:generateContent': OK_TEXT,
  } });
  const r = ctx.handle_({ pass: 'secret', image: 'aaa' }, ctx.props_(), NOW);
  assert.equal(r.ok, true);
  assert.equal(r.model, 'gemini-2.5-flash-lite');
});

test('GAS：額度用完、金鑰錯誤時直接回報原因', () => {
  const quota = load({ props: KEY, routes: { 'models?': MODELS, ':generateContent': [429, { error: { message: 'Resource has been exhausted (e.g. check quota).' } }] } });
  assert.equal(quota.ctx.handle_({ pass: 'secret', image: 'aaa' }, quota.ctx.props_(), NOW).error, 'quota');
  const key = load({ props: KEY, routes: { 'models?': MODELS, ':generateContent': [400, { error: { message: 'API key not valid. Please pass a valid API key.' } }] } });
  assert.equal(key.ctx.handle_({ pass: 'secret', image: 'aaa' }, key.ctx.props_(), NOW).error, 'key');
});

test('GAS：一天最多認 60 張，隔天重新計算', () => {
  const { ctx, store } = load({ props: { ...KEY, 'COUNT_2026-12-29': '60', 'COUNT_2026-12-28': '3' } });
  assert.equal(ctx.handle_({ pass: 'secret', image: 'aaa' }, ctx.props_(), NOW).error, 'daily_limit');
  assert.equal(ctx.countToday_(new Date('2026-12-30T03:00:00Z')), true);
  assert.equal(store.get('COUNT_2026-12-30'), '1');
  assert.ok(!store.has('COUNT_2026-12-28') && !store.has('COUNT_2026-12-29'), '舊的計數清掉');
});

test('GAS：狀態查詢不會洩漏金鑰和密語', () => {
  const { ctx } = load({ props: { ...KEY, MODEL_OK: 'gemini-3.5-flash-lite' } });
  const out = ctx.doGet({}).text;
  assert.deepEqual(JSON.parse(out), { ok: true, version: '2', keySet: true, passSet: true, model: 'gemini-3.5-flash-lite' });
  assert.ok(!out.includes('secret') && !out.includes('"k"'));
});

test('GAS：checkSetup 沒有通關密語時自動產生一組（好輸入、每次不同），已經有的不會換掉', () => {
  const a = load({ props: { GEMINI_API_KEY: 'k' }, routes: { 'models?': MODELS } });
  a.ctx.checkSetup();
  const pass = a.store.get('APP_PASS');
  assert.match(pass, /^[a-km-np-z2-9]{4}(-[a-km-np-z2-9]{4}){3}$/);
  assert.ok(a.logs.some((l) => l.includes(pass)), '密語顯示在執行紀錄');
  assert.ok(a.logs.some((l) => l.startsWith('✅')));
  const b = load({ props: { GEMINI_API_KEY: 'k' }, routes: { 'models?': MODELS } });
  b.ctx.checkSetup();
  assert.notEqual(b.store.get('APP_PASS'), pass);
  const c = load({ props: { ...KEY }, routes: { 'models?': MODELS } });
  c.ctx.checkSetup();
  assert.equal(c.store.get('APP_PASS'), 'secret');
});
