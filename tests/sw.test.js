// 模擬手機的離線環境，檢查 sw.js（離線功能）在沒有網路時能不能打開 App。
// 模擬得比規格嚴格一點：像 iPhone Safari 一樣，
// - 快取比對會看 Vary 標頭（GitHub Pages 會回 Vary: Accept-Encoding）
// - 事件處理完之後才呼叫 waitUntil 會出錯

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const BASE = 'https://example.github.io/fridge-manager/';
const SW_SRC = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

function makeEnv() {
  let online = true;
  const handlers = {};
  const stores = new Map();
  const abs = (r) => new URL(typeof r === 'string' ? r : r.url, BASE + 'sw.js').href;
  const reqHeaders = (r) => (typeof r === 'string' ? {} : r.headers || {});

  class Cache {
    constructor() { this.map = new Map(); }
    async put(req, res) { this.map.set(abs(req), { res, reqHeaders: reqHeaders(req) }); }
    async addAll(list) {
      for (const r of list) {
        const res = await fetchImpl(r);
        if (!res.ok) throw new TypeError('addAll failed: ' + abs(r));
        await this.put(r, res);
      }
    }
    async match(req, opts = {}) {
      const want = new URL(abs(req));
      if (opts.ignoreSearch) want.search = '';
      for (const [key, hit] of this.map) {
        const k = new URL(key);
        if (opts.ignoreSearch) k.search = '';
        if (k.href !== want.href) continue;
        // Vary：存的時候和查的時候 Accept-Encoding 不同就算不符（Safari 會這樣）
        const vary = hit.res.headers.get('vary');
        if (vary && !opts.ignoreVary && (reqHeaders(req)['accept-encoding'] || '') !== (hit.reqHeaders['accept-encoding'] || '')) continue;
        return hit.res.clone();
      }
      return undefined;
    }
  }

  const caches = {
    async open(name) { if (!stores.has(name)) stores.set(name, new Cache()); return stores.get(name); },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async match(req, opts) {
      for (const c of stores.values()) { const r = await c.match(req, opts); if (r) return r; }
      return undefined;
    },
  };

  async function fetchImpl(req) {
    if (!online) throw new TypeError('Failed to fetch (offline)');
    let url = abs(req);
    if (url === BASE.slice(0, -1)) url = BASE; // GitHub Pages 會把沒有 / 的網址轉過去
    const path = url.slice(BASE.length).split('?')[0] || 'index.html';
    return new Response(`file:${path}`, { status: 200, headers: { vary: 'Accept-Encoding' } });
  }

  const self = {
    location: new URL(BASE + 'sw.js'),
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  // 手機上的 Request 會用 sw.js 所在位置解析相對網址
  class SWRequest extends Request {
    constructor(input, init) { super(typeof input === 'string' ? abs(input) : input, init); }
  }
  vm.runInNewContext(SW_SRC, { self, caches, fetch: fetchImpl, URL, Response, Request: SWRequest, Promise, console });

  function dispatch(type, extra = {}) {
    let done = false;
    const waits = [];
    let response;
    const ev = {
      ...extra,
      waitUntil(p) {
        if (done) throw new Error('InvalidStateError: waitUntil 在事件結束後才呼叫');
        waits.push(Promise.resolve(p).catch(() => {}));
      },
      respondWith(p) { response = Promise.resolve(p); },
    };
    handlers[type](ev);
    done = true;
    return { response, waits };
  }

  return {
    caches,
    setOnline: (v) => { online = v; },
    async install({ bump = false } = {}) {
      // 模擬舊版：把現在的 App 快取改名成舊版本，新版 activate 時會被刪掉
      if (bump) for (const k of [...stores.keys()]) if (k.startsWith('fridge-manager-v')) { stores.set('fridge-manager-v0', stores.get(k)); stores.delete(k); }
      const a = dispatch('install');
      await Promise.all(a.waits);
      const b = dispatch('activate');
      await Promise.all(b.waits);
    },
    async open(url, mode = 'navigate') {
      // 從主畫面打開時，瀏覽器帶的 Accept-Encoding 可能跟安裝時不同
      const request = { url, method: 'GET', mode, headers: { 'accept-encoding': 'br' } };
      const { response, waits } = dispatch('fetch', { request });
      assert.ok(response, `沒有回應：${url}`);
      const res = await response;
      await Promise.all(waits);
      return res ? res.text() : null;
    },
  };
}

test('離線：從主畫面打開（各種網址）都能顯示 App', async () => {
  const env = makeEnv();
  await env.install();
  env.setOnline(false);
  for (const url of [BASE, BASE + 'index.html', BASE + '?source=pwa', BASE.slice(0, -1)]) {
    assert.equal(await env.open(url), 'file:index.html', url);
  }
});

test('離線：畫面需要的程式和樣式都拿得到', async () => {
  const env = makeEnv();
  await env.install();
  env.setOnline(false);
  for (const f of ['js/app.js', 'js/logic.js', 'js/date.js', 'js/defaults.js', 'js/storage.js', 'js/motion.js', 'js/ui.js', 'js/art.js', 'css/style.css', 'icons/icon-192.png']) {
    assert.equal(await env.open(BASE + f, 'cors'), `file:${f}`, f);
  }
});

test('有網路時：照樣能開，而且背景更新不會出錯', async () => {
  const env = makeEnv();
  await env.install();
  assert.equal(await env.open(BASE), 'file:index.html');
  assert.equal(await env.open(BASE + 'js/app.js', 'cors'), 'file:js/app.js');
});

test('認字程式：第一次用時下載並存起來，之後沒網路也能用；App 更新也不會刪掉', async () => {
  const env = makeEnv();
  await env.install();
  const f = BASE + 'vendor/tesseract-7.0.0/jpn.traineddata.gz';
  assert.equal(await env.open(f, 'cors'), 'file:vendor/tesseract-7.0.0/jpn.traineddata.gz');
  env.setOnline(false);
  assert.equal(await env.open(f, 'cors'), 'file:vendor/tesseract-7.0.0/jpn.traineddata.gz');
  // 模擬 App 更新：再裝一次（activate 會清掉舊的 App 快取）
  env.setOnline(true);
  await env.install({ bump: true });
  env.setOnline(false);
  assert.equal(await env.open(f, 'cors'), 'file:vendor/tesseract-7.0.0/jpn.traineddata.gz');
});

test('更新時只刪自己的舊快取，同一個網域其他 App 的離線資料要留著', async () => {
  const env = makeEnv();
  await env.caches.open('fridge-manager-v1');
  await env.caches.open('kakeibo-v3');
  await env.install();
  const keys = await env.caches.keys();
  assert.ok(keys.includes('kakeibo-v3'));
  assert.ok(!keys.includes('fridge-manager-v1'));
});

test('認字程式不在安裝時下載（平常打開 App 不會變慢）', async () => {
  const env = makeEnv();
  await env.install();
  env.setOnline(false);
  const got = await env.open(BASE + 'vendor/tesseract-7.0.0/worker.min.js', 'cors').catch(() => null);
  assert.notEqual(got, 'file:vendor/tesseract-7.0.0/worker.min.js');
});
