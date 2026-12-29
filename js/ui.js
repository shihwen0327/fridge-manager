// 畫面動畫：做法比照記帳 App（kakeibo）——穩、不彈跳、只動位置，內容不半透明（遮罩、提示條、對話框例外）。
// 時間和曲線一律讀 css/style.css 最上面的 --dur／--dur-s／--dur-l／--dur-tab／--ease／--ease-tab；
// 手機開「減少動態效果」時這些變數變成 0.2 秒，而且不位移、不縮放（只淡化）。規則見 docs/design-ios27.md。

import { rubberBand, shouldDismiss, pressHold, movedTooFar } from './motion.js';

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
/** CSS 變數（秒）→ 毫秒 */
const ms = (n, fallback = 0.38) => (parseFloat(cssv(n)) || fallback) * 1000;
const EASE = () => cssv('--ease') || 'ease';
const NOOP = { finished: Promise.resolve(), cancel() {}, finish() {} };
const anim = (el, frames, opts) => (el && el.animate ? el.animate(frames, opts) : NOOP);
const done = (a) => a.finished.then(() => {}, () => {});

/** 複製一份畫面（拿掉 id，避免跟真的重複）。 */
function cloneQuiet(node) {
  const k = node.cloneNode(true);
  k.removeAttribute('id');
  k.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  k.removeAttribute('data-key');
  k.querySelectorAll('[data-key]').forEach((e) => e.removeAttribute('data-key'));
  return k;
}

/* ---------- 按鈕：點一下就縮小變暗、放開慢慢回來（快速點也看得到） ---------- */

const PRESS_MIN_MS = 120;

/** 重畫之後按鈕會被換掉：用 data-* 找到畫面上對應的新按鈕。 */
function sameButton(el) {
  const attrs = [...el.attributes].filter((a) => a.name.startsWith('data-') && a.name !== 'data-key');
  if (!attrs.length) return null;
  const sel = `${el.tagName.toLowerCase()}${attrs.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('')}`;
  return document.querySelector(sel);
}

export function installPress() {
  let cur = null;
  const release = () => {
    if (!cur) return;
    const p = cur;
    cur = null;
    setTimeout(() => {
      let el = p.el;
      if (!el.isConnected) {
        // 按鈕在點擊時被重畫換掉了：新按鈕先放成「按下」的樣子，再慢慢回來
        el = sameButton(p.el);
        if (!el) return;
        el.style.transition = 'none';
        el.classList.add('pressed');
        void el.offsetWidth;
        el.style.transition = '';
      }
      el.classList.remove('pressed');
    }, pressHold(p.t, performance.now(), PRESS_MIN_MS));
  };
  document.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const el = e.target.closest('button');
    if (!el || el.disabled) return;
    if (cur) cur.el.classList.remove('pressed');
    cur = { el, x: e.clientX, y: e.clientY, t: performance.now() };
    el.classList.add('pressed');
  }, { capture: true, passive: true });
  document.addEventListener('pointermove', (e) => {
    if (cur && movedTooFar(e.clientX - cur.x, e.clientY - cur.y)) { cur.el.classList.remove('pressed'); cur = null; }
  }, { capture: true, passive: true });
  document.addEventListener('pointerup', release, { capture: true, passive: true });
  document.addEventListener('pointercancel', () => { if (cur) { cur.el.classList.remove('pressed'); cur = null; } }, { capture: true, passive: true });
  // 分段按鈕被點之後，亮塊滑到新的位置（app.js 的點擊先處理完才輪到這裡）
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('.seg')) segFx(document);
  });
  // 轉橫、分割畫面等螢幕大小改變時，亮塊重新對到選中的按鈕
  let rz = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => segFx(document, { fresh: true }));
  });
}

/* ---------- 分段按鈕：選中的亮塊從舊位置滑到新位置 ---------- */

const segPos = new Map();
const segKey = (seg) => {
  const b = seg.querySelector('button[data-seg]');
  return `${b ? b.dataset.seg : ''}:${seg.querySelectorAll(':scope > button').length}`;
};

/** fresh：剛出現的畫面（換分頁、開面板），亮塊直接放好不滑動。 */
export function segFx(root, { fresh = false } = {}) {
  root.querySelectorAll('.seg').forEach((seg) => {
    if (seg.closest('.pushold, .blockold')) return;
    const on = seg.querySelector(':scope > button.on');
    if (!on) return;
    let ind = seg.querySelector(':scope > .segi');
    if (!ind) {
      ind = document.createElement('span');
      ind.className = 'segi';
      ind.setAttribute('aria-hidden', 'true');
      seg.prepend(ind);
    }
    seg.classList.add('hasi');
    const key = segKey(seg);
    const x = on.offsetLeft;
    const w = on.offsetWidth;
    const prev = fresh ? null : segPos.get(key);
    segPos.set(key, { x, w, v: on.dataset.val });
    ind.style.width = `${w}px`;
    if (prev && prev.v !== on.dataset.val && !reduceMotion()) {
      ind.style.transition = 'none';
      ind.style.transform = `translateX(${prev.x}px) scaleX(${prev.w / w})`;
      void ind.offsetWidth;
      ind.style.transition = '';
      ind.style.transform = `translateX(${x}px)`;
    } else {
      ind.style.transition = 'none';
      ind.style.transform = `translateX(${x}px)`;
      void ind.offsetWidth;
      ind.style.transition = '';
    }
  });
}

/* ---------- 下方分頁列：點一下切換，亮塊滑過去 ---------- */

export function installTabBar(nav, { getIndex, onSelect }) {
  const tabs = [...nav.querySelectorAll('.tab')];
  const lens = nav.querySelector('.tab-lens');
  let first = true;
  nav.addEventListener('click', (e) => {
    const t = e.target.closest('.tab');
    if (!t) return;
    const i = tabs.indexOf(t);
    if (i !== getIndex()) onSelect(i);
  });
  return {
    sync() {
      const i = getIndex();
      tabs.forEach((t, k) => t.classList.toggle('on', k === i));
      const t = tabs[i];
      const x = t.offsetLeft + (t.offsetWidth - lens.offsetWidth) / 2;
      if (first) lens.style.transition = 'none';
      lens.style.transform = `translateX(${x}px)`;
      if (first) { void lens.offsetWidth; lens.style.transition = ''; first = false; }
    },
  };
}

/* ---------- 換分頁：整頁從旁邊推入、舊頁同步推出（兩頁並排移動、不重疊、不淡化） ---------- */

let pushCur = null;

/** sign：-1 舊頁往左推出（新頁從右邊進來），+1 相反。update 負責換成新頁。 */
export function pushPage(main, update, sign) {
  if (pushCur) pushCur.finish();
  if (!main.children.length || document.hidden || reduceMotion()) { update(); return; }
  const r = main.getBoundingClientRect(); // 已經含捲動位置
  // 舊頁：照目前畫面的樣子複製一份，固定在畫面上
  const old = document.createElement('div');
  old.className = 'pushold';
  old.setAttribute('aria-hidden', 'true');
  old.inert = true;
  old.style.left = `${r.left}px`;
  old.style.width = `${r.width}px`;
  const inner = document.createElement('div');
  const cs = getComputedStyle(main);
  inner.style.cssText = `transform:translateY(${r.top}px);padding:${cs.paddingTop} ${cs.paddingRight} 0 ${cs.paddingLeft}`;
  for (const c of main.children) inner.append(cloneQuiet(c));
  old.append(inner);
  update();
  document.body.append(old);
  const W = r.width;
  const o = { duration: ms('--dur-tab', 0.52), easing: cssv('--ease-tab') || 'ease-in-out' };
  const as = [
    anim(old, [{ transform: 'translateX(0)' }, { transform: `translateX(${sign * W}px)` }], { ...o, fill: 'forwards' }),
    anim(main, [{ transform: `translateX(${-sign * W}px)` }, { transform: 'translateX(0)' }], o),
  ];
  let fin = false;
  const finish = () => { if (fin) return; fin = true; old.remove(); if (pushCur === s) pushCur = null; };
  const s = { finish: () => { as.forEach((a) => { try { a.finish(); } catch (e) { /* 已結束 */ } }); finish(); } };
  pushCur = s;
  Promise.all(as.map(done)).then(finish);
  setTimeout(finish, o.duration + 300); // 保險：動畫被打斷也一定收尾
}

/* ---------- 同一頁換一塊內容（篩選切換）：跟換分頁一樣，新舊兩塊並排左右推（不淡化） ---------- */

let blockCur = null;

/** 把 oldEl 換成新內容：update 之後用 getNew() 找到新的那一塊。sign：-1 舊的往左推出（新的從右邊進來）。 */
export function pushBlock(box, oldEl, update, getNew, sign) {
  if (blockCur) blockCur.finish();
  if (!oldEl || document.hidden || reduceMotion()) { update(); return; }
  const top = oldEl.offsetTop;
  const old = document.createElement('div');
  old.className = 'blockold';
  old.setAttribute('aria-hidden', 'true');
  old.inert = true;
  old.append(cloneQuiet(oldEl));
  update();
  const nw = getNew();
  if (!nw) return;
  old.style.top = `${top}px`;
  box.append(old);
  const W = box.clientWidth;
  const o = { duration: ms('--dur-tab', 0.52), easing: cssv('--ease-tab') || 'ease-in-out' };
  const as = [
    anim(old, [{ transform: 'translateX(0)' }, { transform: `translateX(${sign * W}px)` }], { ...o, fill: 'forwards' }),
    anim(nw, [{ transform: `translateX(${-sign * W}px)` }, { transform: 'translateX(0)' }], o),
  ];
  let fin = false;
  const finish = () => { if (fin) return; fin = true; old.remove(); if (blockCur === s) blockCur = null; };
  const s = { finish: () => { as.forEach((a) => { try { a.finish(); } catch (err) { /* 已結束 */ } }); finish(); } };
  blockCur = s;
  Promise.all(as.map(done)).then(finish);
  setTimeout(finish, o.duration + 300); // 保險：動畫被打斷也一定收尾
}

/* ---------- 面板：從下面滑上來、往下拖關閉 ---------- */

export function sheetIn(panel, backdrop) {
  const mv = reduceMotion() ? 0 : 1;
  anim(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: ms('--dur-s', 0.28), easing: EASE() });
  const from = mv ? { transform: 'translateY(100%)' } : { opacity: 0 };
  const to = mv ? { transform: 'translateY(0)' } : { opacity: 1 };
  anim(panel, [from, to], { duration: ms('--dur-l', 0.45), easing: EASE() });
}

/** 面板開著換下一步：新內容淡入、往上移一點（舊內容直接換掉）。 */
export function sheetSwap(panel) {
  const body = panel.querySelector('.sheet-body');
  const mv = reduceMotion() ? 0 : 1;
  anim(body, [{ opacity: 0, transform: `translateY(${10 * mv}px)` }, { opacity: 1, transform: 'translateY(0)' }], { duration: ms('--dur', 0.38), easing: EASE() });
}

export function sheetOut(panel, backdrop) {
  const mv = reduceMotion() ? 0 : 1;
  const cur = getComputedStyle(panel).transform;
  const start = cur === 'none' ? 'translateY(0)' : cur;
  const D = ms('--dur', 0.38);
  anim(backdrop, [{ opacity: getComputedStyle(backdrop).opacity }, { opacity: 0 }], { duration: D, easing: EASE(), fill: 'forwards' });
  const frames = mv ? [{ transform: start }, { transform: 'translateY(100%)' }] : [{ opacity: 1 }, { opacity: 0 }];
  return done(anim(panel, frames, { duration: D, easing: EASE(), fill: 'forwards' }));
}

/** 抓住上方把手往下拖可以關掉面板；拖不夠遠就滑回原位（不彈跳）。 */
export function attachSheetDrag(panel, handle, backdrop, onDismiss) {
  let start = null;
  handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    start = { y: e.clientY, lastY: e.clientY, lastT: performance.now(), v: 0 };
    handle.setPointerCapture(e.pointerId);
    panel.getAnimations().forEach((a) => a.cancel());
  });
  handle.addEventListener('pointermove', (e) => {
    if (!start) return;
    const now = performance.now();
    start.v = (e.clientY - start.lastY) / Math.max(1, now - start.lastT);
    start.lastY = e.clientY;
    start.lastT = now;
    const dy = e.clientY - start.y;
    panel.style.transform = `translateY(${dy > 0 ? dy : rubberBand(dy, 40)}px)`;
    backdrop.style.opacity = String(Math.max(0.2, 1 - Math.max(0, dy) / 500));
  });
  const end = (e) => {
    if (!start) return;
    const dy = e.clientY - start.y;
    const v = start.v;
    start = null;
    if (shouldDismiss(dy, v)) { onDismiss(true); return; }
    const from = panel.style.transform || 'translateY(0)';
    const op = backdrop.style.opacity || '1';
    panel.style.transform = '';
    backdrop.style.opacity = '';
    const o = { duration: ms('--dur-s', 0.28), easing: EASE() };
    anim(panel, [{ transform: from }, { transform: 'translateY(0)' }], o);
    anim(backdrop, [{ opacity: op }, { opacity: 1 }], o);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

/* ---------- 提示條：從下面滑上來；對話框：淡入、從稍大縮回原尺寸 ---------- */

export function toastIn(el, replacing) {
  if (replacing) return NOOP; // 已經開著：只換文字
  const mv = reduceMotion() ? 0 : 1;
  const frames = mv
    ? [{ transform: 'translateX(-50%) translateY(200%)' }, { transform: 'translateX(-50%) translateY(0)' }]
    : [{ opacity: 0 }, { opacity: 1 }];
  return anim(el, frames, { duration: ms('--dur', 0.38), easing: EASE() });
}

export function toastOut(el) {
  const mv = reduceMotion() ? 0 : 1;
  const frames = mv
    ? [{ transform: 'translateX(-50%) translateY(0)' }, { transform: 'translateX(-50%) translateY(200%)' }]
    : [{ opacity: 1 }, { opacity: 0 }];
  return done(anim(el, frames, { duration: ms('--dur-s', 0.28), easing: EASE(), fill: 'forwards' }));
}

export function dialogIn(wrap, card) {
  const mv = reduceMotion() ? 0 : 1;
  const o = { duration: ms('--dur-s', 0.28), easing: EASE() };
  anim(wrap, [{ opacity: 0 }, { opacity: 1 }], o);
  anim(card, [{ opacity: 0, transform: `scale(${1 + 0.04 * mv})` }, { opacity: 1, transform: 'scale(1)' }], o);
}

export function dialogOut(wrap) {
  return done(anim(wrap, [{ opacity: 1 }, { opacity: 0 }], { duration: ms('--dur-s', 0.28), easing: EASE(), fill: 'forwards' }));
}

/* ---------- 清單：卡片收起、其他卡片滑到新位置、新卡片出現 ---------- */

export function captureLayout(root) {
  const m = new Map();
  root.querySelectorAll('[data-key]').forEach((el) => m.set(el.dataset.key, el.getBoundingClientRect()));
  return m;
}

export function playLayout(root, before) {
  const mv = reduceMotion() ? 0 : 1;
  const o = { duration: ms('--dur-s', 0.28), easing: EASE() };
  root.querySelectorAll('[data-key]').forEach((el) => {
    const old = before.get(el.dataset.key);
    if (!old) {
      anim(el, [{ opacity: 0, transform: `translateY(${-6 * mv}px)` }, { opacity: 1, transform: 'translateY(0)' }], o);
      return;
    }
    if (!mv) return;
    const r = el.getBoundingClientRect();
    const dx = old.left - r.left;
    const dy = old.top - r.top;
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    anim(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { ...o, duration: ms('--dur', 0.38) });
  });
}

/** 用完／丟掉：那一列縮一點並淡掉（只動 transform、opacity，手機跑得動）。下面的列由重畫時的 playLayout 滑上來。 */
export function collapseOut(el) {
  if (!el || reduceMotion()) return Promise.resolve();
  return done(anim(el, [
    { opacity: 1, transform: 'scale(1)' },
    { opacity: 0, transform: 'scale(.94)' },
  ], { duration: ms('--dur-s', 0.28) * 0.8, easing: EASE(), fill: 'forwards' }));
}

/* ---------- 冰箱動畫：開門時食材一個個出現、用完／丟掉時縮小消失 ---------- */

const rectOf = (el) => el.getBoundingClientRect();

/** 架上食材的圖 ↔ 清單裡的圖：位置、大小的差（拿來做「移過去」的動畫）。 */
function artDelta(zone, row) {
  const tok = zone.querySelector(`.food[data-key="${row.dataset.id}"] .art`);
  const art = row.querySelector('.art');
  if (!tok || !art) return null;
  const a = rectOf(tok);
  const b = rectOf(art);
  return { art, from: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})` };
}

/** 拉近畫面的底色：從那一格的位置、大小，變成整個畫面（只用 transform，不重畫）。 */
function bgFrom(view, zone) {
  const v = rectOf(view);
  const z = rectOf(zone.querySelector('.zone-inside') || zone);
  return `translate(${z.left - v.left}px, ${z.top - v.top}px) scale(${z.width / v.width}, ${z.height / v.height})`;
}

/** 拉近的中心＝打開的那一格（用沒放大時的位置算）。 */
function setOrigin(scene, zone) {
  const z = zone.offsetTop + zone.offsetHeight / 2;
  const x = zone.offsetLeft + zone.offsetWidth / 2;
  const off = (el) => { let t = 0; let l = 0; while (el && el !== scene) { t += el.offsetTop; l += el.offsetLeft; el = el.offsetParent; } return [t, l]; };
  const [t, l] = off(zone.offsetParent);
  scene.style.transformOrigin = `${l + x}px ${t + z}px`;
}

/**
 * 打開：一個動作連到底，沒有停頓——
 * 門開始轉的同時，那一格的底色長成整個畫面、後面的冰箱放大變淡，
 * 食材的圖從架上一路移到清單，移到一半時那一列的字和按鈕就跟著淡入。
 */
export function zoomIn(view, zone, scene) {
  const mv = reduceMotion() ? 0 : 1;
  const D = ms('--dur-zoom', 0.52);
  const E = cssv('--ease-zoom') || 'ease-in-out'; // 門、底色、圖、後面的冰箱都用同一條曲線，一起動才順
  if (scene) {
    setOrigin(scene, zone);
    scene.classList.add('zoomed');
  }
  if (!mv) { anim(view, [{ opacity: 0 }, { opacity: 1 }], { duration: D, easing: E }); return; }
  const o = { duration: D, easing: E, fill: 'backwards' };
  const bg = view.querySelector('.zoom-bg');
  // 冷藏：底色等門轉開（看得到門內側）才淡入；冷凍、儲物櫃一開始就淡入
  const fade = zone.dataset.zone === 'fridge' ? [{ opacity: 0, offset: 0.2 }, { opacity: 1, offset: 0.6 }] : [{ opacity: 1, offset: 0.35 }];
  anim(bg, [{ transform: bgFrom(view, zone), opacity: 0 }, ...fade, { transform: 'none', opacity: 1 }], o);
  view.querySelectorAll('.zoom-door').forEach((d) => anim(d, [{ opacity: 0 }, { opacity: 1 }], { ...o, delay: D * 0.5, duration: D * 0.5 }));
  view.querySelectorAll('.zoom-head, .zoom-empty').forEach((el) => anim(el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { ...o, delay: D * 0.3, duration: D * 0.7 }));
  view.querySelectorAll('.zrow').forEach((row, k) => {
    const st = Math.min(k, 10) * 16;
    const d = artDelta(zone, row);
    if (d) anim(d.art, [{ transform: d.from, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }], { ...o, delay: st });
    row.querySelectorAll('.zrow-bg, .zrow-main, .zrow-btns').forEach((el) => anim(el, [{ opacity: 0 }, { opacity: 1 }],
      { ...o, delay: D * 0.35 + st, duration: D * 0.6 }));
  });
}

/**
 * 關起來：倒著播，一樣連到底——
 * 字先淡掉，圖移回架上，底色縮回那一格，同時後面的冰箱拉遠；
 * 縮到一半門就開始關（app.js 控制），最後底色和圖淡掉，露出關上的門。
 */
export function zoomOut(view, zone, scene) {
  const mv = reduceMotion() ? 0 : 1;
  const D = ms('--dur-zoom', 0.52);
  const E = cssv('--ease-zoom') || 'ease-in-out'; // 門、底色、圖、後面的冰箱都用同一條曲線，一起動才順
  // 先量「拉遠之後」架上食材的位置
  if (scene) {
    setOrigin(scene, zone);
    scene.style.transition = 'none';
    scene.classList.remove('zoomed');
    void scene.offsetWidth;
  }
  const deltas = mv ? [...view.querySelectorAll('.zrow')].map((row) => artDelta(zone, row)) : [];
  const to = mv ? bgFrom(view, zone) : '';
  if (scene) {
    scene.classList.add('zoomed');
    void scene.offsetWidth;
    scene.style.transition = '';
    scene.classList.remove('zoomed');
  }
  view.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  if (!mv) return done(anim(view, [{ opacity: 1 }, { opacity: 0 }], { duration: D, easing: E, fill: 'forwards' }));
  const o = { duration: D, easing: E, fill: 'forwards' };
  const fast = { duration: D * 0.3, easing: E, fill: 'forwards' };
  view.querySelectorAll('.zrow-bg, .zrow-main, .zrow-btns, .zoom-head, .zoom-empty, .zoom-door').forEach((el) => anim(el, [{ opacity: 1 }, { opacity: 0 }], fast));
  deltas.forEach((d) => { if (d) anim(d.art, [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.65 }, { transform: d.from, opacity: 0 }], o); });
  return done(anim(view.querySelector('.zoom-bg'), [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.55 }, { transform: to, opacity: 0 }], o));
}

