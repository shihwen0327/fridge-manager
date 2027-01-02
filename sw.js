// 離線功能：先用手機裡存好的檔案馬上打開，同時在背景抓新版，下次打開就是新版。
// 修改這裡的檔案清單或程式時，記得把 CACHE 的版本號加 1。

const PREFIX = 'fridge-manager-v';
const CACHE = `${PREFIX}27`;
// 認字程式（拍收據用）另外存：第一次用才下載，App 更新也不刪（檔案路徑有版本號，內容不會變）
const OCR_CACHE = 'fridge-ocr-v1';
const OCR_PATH = '/vendor/';
const FILES = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/logic.js',
  './js/dinner.js',
  './js/supplies.js',
  './js/sync.js',
  './js/mirror.js',
  './js/prices.js',
  './js/recipes.js',
  './js/date.js',
  './js/defaults.js',
  './js/storage.js',
  './js/motion.js',
  './js/ui.js',
  './js/art.js',
  './js/ocr.js',
  './js/ai.js',
  './js/ocr-prep.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

// iPhone Safari 比對快取時會看 Vary 標頭，GitHub Pages 每個檔案都有，所以要忽略
const MATCH = { ignoreSearch: true, ignoreVary: true };

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // cache: 'reload'：安裝時一定抓網路上最新的，不用瀏覽器暫存的舊檔
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  // 同一個網址底下還有別的 App：只刪冰箱管家自己的舊版，不能動別人的離線資料
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // 認字程式：存過就直接用，不在背景重抓（檔案很大）
  if (new URL(req.url).pathname.includes(OCR_PATH)) {
    e.respondWith(
      caches.open(OCR_CACHE).then((c) => c.match(req, MATCH).then((hit) => hit || fetch(req).then((res) => {
        if (!res.ok || res.redirected) return res;
        // 先存好再回傳（不在事件結束後才呼叫 waitUntil，iPhone Safari 會出錯）
        return c.put(req, res.clone()).then(() => res, () => res);
      }))),
    );
    return;
  }

  // 打開 App（不管網址有沒有 /、有沒有 ?參數）一律用存好的 index.html
  const isPage = req.mode === 'navigate';
  const key = isPage ? './index.html' : req;

  // 背景抓新版（失敗就算了，例如沒網路）
  const fresh = fetch(req)
    .then((res) => {
      if (res.ok && !res.redirected) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(key, copy));
      }
      return res;
    });
  // 這兩行要在事件裡「馬上」呼叫，iPhone Safari 對時機比較嚴格
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(
    caches.open(CACHE)
      .then((c) => c.match(key, MATCH))
      .then((cached) => cached || fresh)
      .catch(() => caches.open(CACHE).then((c) => c.match('./index.html', MATCH))),
  );
});
