// 畫面動畫：分頁列鏡片、按鈕亮光、面板長出來／拖曳關閉、提示條、對話框、清單補位。
// 規則見 docs/design-ios27.md；彈簧計算在 motion.js。

import { SPRINGS, stepSpring, isSettled, springCurve, cssLinear, indexAt, rubberBand, shouldDismiss } from './motion.js';

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 彈簧曲線（給 CSS 和 Web Animations 用） ---------- */

const FALLBACK = {
  bouncy: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  smooth: 'cubic-bezier(0.2, 0.9, 0.3, 1)',
  snappy: 'cubic-bezier(0.3, 1.3, 0.5, 1)',
  follow: 'cubic-bezier(0.2, 0.9, 0.3, 1)',
  lens: 'cubic-bezier(0.34, 1.3, 0.64, 1)',
};
const supportsLinear = !!(window.CSS && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)'));

export const CURVES = {};
for (const [name, params] of Object.entries(SPRINGS)) {
  const c = springCurve(params);
  CURVES[name] = { duration: c.duration, easing: supportsLinear ? cssLinear(c.points) : FALLBACK[name] };
  document.documentElement.style.setProperty(`--${name}`, CURVES[name].easing);
  document.documentElement.style.setProperty(`--${name}-ms`, `${c.duration}ms`);
}

const opacityOnly = (frames) => frames.map((f) => ({ opacity: f.opacity ?? 1 }));

/** 播放動畫；「減少動態效果」時只淡入淡出。 */
export function play(el, frames, curve = 'smooth', opts = {}) {
  if (!el || !el.animate) return { finished: Promise.resolve(), cancel() {} };
  if (reduceMotion()) return el.animate(opacityOnly(frames), { duration: 150, fill: opts.fill });
  const c = CURVES[curve] || {};
  return el.animate(frames, {
    duration: opts.duration ?? c.duration,
    easing: opts.easing ?? c.easing,
    delay: opts.delay || 0,
    fill: opts.fill,
  });
}

/* ---------- 用程式驅動的彈簧（鏡片位置等） ---------- */

function springValue(initial, params, onUpdate, eps = 0.01) {
  let s = { x: initial, v: 0 };
  let target = initial;
  let p = params;
  let raf = 0;
  let last = 0;
  const tick = (now) => {
    const dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    s = stepSpring(s, target, dt, p);
    if (isSettled(s, target, eps)) {
      s = { x: target, v: 0 };
      raf = 0;
      last = 0;
      onUpdate();
      return;
    }
    onUpdate();
    raf = requestAnimationFrame(tick);
  };
  return {
    get value() { return s.x; },
    to(t, np = p) {
      target = t;
      p = np;
      if (reduceMotion()) {
        cancelAnimationFrame(raf);
        raf = 0;
        s = { x: t, v: 0 };
        onUpdate();
        return;
      }
      if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
    },
  };
}

/* ---------- 按鈕：按下縮小、亮光從手指位置散開 ---------- */

const PRESSABLE = '.btn, .big, .icon-btn, .text-btn, .seg button, .quick button, .check, .stepper button, .mini-stepper button, .toast button, .banner';
let lastPress = null;

export function installPressGlow() {
  document.addEventListener('pointerdown', (e) => {
    const any = e.target.closest('button, [data-action]');
    lastPress = any ? { el: any, time: performance.now() } : null;
    const el = e.target.closest(PRESSABLE);
    if (!el || el.disabled) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--px', `${e.clientX - r.left}px`);
    el.style.setProperty('--py', `${e.clientY - r.top}px`);
    el.classList.add('pressing');
    const up = () => {
      el.classList.remove('pressing');
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }, { capture: true, passive: true });
}

/** 剛剛按的那顆按鈕（面板要從它長出來）。 */
export function lastPressed() {
  if (!lastPress || performance.now() - lastPress.time > 1500 || !lastPress.el.isConnected) return null;
  return lastPress.el;
}

/* ---------- 下方分頁列：鏡片、按住浮起、拖曳、捲動縮小 ---------- */

const TAB_W = 86;
const TAB_PAD = 4;
const LENS_W = 94;

export function installTabBar(nav, { getIndex, onSelect }) {
  const tabs = [...nav.querySelectorAll('.tab')];
  const lens = nav.querySelector('.tab-lens');
  const center = (i) => TAB_PAD + TAB_W * i + TAB_W / 2;
  const apply = () => {
    lens.style.transform = `translateX(${x.value - LENS_W / 2}px) scale(${lensScale.value})`;
    nav.style.transform = `translateX(-50%) scale(${barScale.value})`;
  };
  const x = springValue(center(getIndex()), SPRINGS.lens, () => apply(), 0.05);
  const lensScale = springValue(1, SPRINGS.snappy, () => apply(), 0.0005);
  const barScale = springValue(1, SPRINGS.snappy, () => apply(), 0.0005);
  apply();

  const localX = (clientX) => {
    const r = nav.getBoundingClientRect();
    return (clientX - r.left) / (r.width / nav.offsetWidth);
  };
  const markHover = (i) => tabs.forEach((t, k) => t.classList.toggle('hover', k === i));

  let drag = null;
  nav.addEventListener('pointerdown', (e) => {
    if (nav.classList.contains('mini')) setMini(false);
    const i = indexAt(localX(e.clientX), TAB_PAD, TAB_W, tabs.length);
    drag = { id: e.pointerId };
    nav.setPointerCapture(e.pointerId);
    nav.classList.add('pressed');
    lensScale.to(1.12, SPRINGS.snappy);
    barScale.to(1.03, SPRINGS.snappy);
    x.to(center(i), SPRINGS.follow);
    markHover(i);
  });
  nav.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const lx = Math.max(center(0), Math.min(center(tabs.length - 1), localX(e.clientX)));
    x.to(lx, SPRINGS.follow);
    markHover(indexAt(localX(e.clientX), TAB_PAD, TAB_W, tabs.length));
  });
  const finish = (e, cancelled) => {
    if (!drag || drag.id !== e.pointerId) return;
    drag = null;
    const i = cancelled ? getIndex() : indexAt(localX(e.clientX), TAB_PAD, TAB_W, tabs.length);
    nav.classList.remove('pressed');
    markHover(-1);
    lensScale.to(1, SPRINGS.bouncy);
    barScale.to(1, SPRINGS.bouncy);
    x.to(center(i), SPRINGS.lens); // 落定時輕輕晃一下
    if (!cancelled && i !== getIndex()) onSelect(i);
  };
  nav.addEventListener('pointerup', (e) => finish(e, false));
  nav.addEventListener('pointercancel', (e) => finish(e, true));
  // 鍵盤（Tab 鍵＋Enter）也能切換
  nav.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    const t = e.target.closest('.tab');
    if (t) onSelect(tabs.indexOf(t));
  });

  // 往下捲動時縮小，往上捲恢復
  let lastY = window.scrollY;
  const setMini = (on) => {
    nav.classList.toggle('mini', on);
    document.body.classList.toggle('tabs-mini', on);
  };
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    const d = y - lastY;
    if (y > 60 && d > 4) setMini(true);
    else if (d < -4 || y < 20) setMini(false);
    lastY = y;
  }, { passive: true });

  return {
    sync() { tabs.forEach((t, k) => t.classList.toggle('on', k === getIndex())); if (!drag) x.to(center(getIndex()), SPRINGS.lens); },
    expand() { setMini(false); },
  };
}

/* ---------- 面板：從按鈕長出來、縮回去、往下拖關閉 ---------- */

function morphFrames(panel, origin) {
  const p = panel.getBoundingClientRect();
  const o = origin.getBoundingClientRect();
  const dx = o.left + o.width / 2 - (p.left + p.width / 2);
  const dy = o.top + o.height / 2 - (p.top + p.height / 2);
  const sx = Math.max(o.width / p.width, 0.08);
  const sy = Math.max(o.height / p.height, 0.05);
  return { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.5 };
}

export function sheetIn(panel, backdrop, origin) {
  play(backdrop, [{ opacity: 0 }, { opacity: 1 }], 'smooth', { duration: 260, easing: 'ease-out' });
  const from = origin ? morphFrames(panel, origin) : { transform: 'translateY(105%)', opacity: 1 };
  play(panel, [from, { transform: 'none', opacity: 1 }], 'smooth');
  // 內容稍晚淡入，避免被拉扁的樣子
  panel.querySelectorAll('.sheet-head, .sheet-body').forEach((el) => {
    play(el, [{ opacity: 0 }, { opacity: 1 }], 'smooth', { duration: 220, delay: origin ? 90 : 0, easing: 'ease-out', fill: 'backwards' });
  });
}

export function sheetSwap(panel) {
  const body = panel.querySelector('.sheet-body');
  play(body, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 'smooth', { duration: 260 });
}

export function sheetOut(panel, backdrop, origin) {
  const current = getComputedStyle(panel).transform;
  const start = { transform: current === 'none' ? 'none' : current, opacity: 1 };
  const to = origin ? { ...morphFrames(panel, origin), opacity: 0 } : { transform: 'translateY(110%)', opacity: 1 };
  play(backdrop, [{ opacity: 1 }, { opacity: 0 }], 'smooth', { duration: 220, easing: 'ease-in', fill: 'forwards' });
  return play(panel, [start, to], 'smooth', { duration: Math.round(CURVES.smooth.duration * 0.6), fill: 'forwards' }).finished.catch(() => {});
}

/** 抓住上方把手往下拖可以關掉面板。 */
export function attachSheetDrag(panel, handle, backdrop, onDismiss) {
  let start = null;
  handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    start = { y: e.clientY, t: performance.now(), lastY: e.clientY, lastT: performance.now(), v: 0 };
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
    if (shouldDismiss(dy, v)) {
      onDismiss(true);
      return;
    }
    const from = panel.style.transform;
    panel.style.transform = '';
    backdrop.style.opacity = '';
    play(panel, [{ transform: from }, { transform: 'none' }], 'bouncy');
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

/* ---------- 提示條、對話框 ---------- */

export function toastIn(el, replacing) {
  if (replacing) return play(el, [{ transform: 'translateX(-50%) scale(0.96)' }, { transform: 'translateX(-50%) scale(1)' }], 'snappy');
  return play(el, [
    { transform: 'translateX(-50%) translateY(28px) scale(0.9)', opacity: 0 },
    { transform: 'translateX(-50%) translateY(0) scale(1)', opacity: 1 },
  ], 'bouncy');
}

export function toastOut(el) {
  return play(el, [
    { transform: 'translateX(-50%) translateY(0) scale(1)', opacity: 1 },
    { transform: 'translateX(-50%) translateY(16px) scale(0.96)', opacity: 0 },
  ], 'smooth', { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}

export function dialogIn(wrap, card) {
  play(wrap, [{ opacity: 0 }, { opacity: 1 }], 'smooth', { duration: 200, easing: 'ease-out' });
  play(card, [{ transform: 'scale(1.12)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], 'bouncy');
}

export function dialogOut(wrap, card) {
  play(card, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.95)', opacity: 0 }], 'smooth', { duration: 150, easing: 'ease-in', fill: 'forwards' });
  return play(wrap, [{ opacity: 1 }, { opacity: 0 }], 'smooth', { duration: 170, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}

/* ---------- 清單：卡片消失、補位、長回來（FLIP） ---------- */

export function captureLayout(root) {
  const m = new Map();
  root.querySelectorAll('[data-key]').forEach((el) => m.set(el.dataset.key, el.getBoundingClientRect()));
  return m;
}

export function playLayout(root, before) {
  if (reduceMotion()) return;
  root.querySelectorAll('[data-key]').forEach((el) => {
    const old = before.get(el.dataset.key);
    const r = el.getBoundingClientRect();
    if (!old) {
      play(el, [{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }], 'bouncy');
      return;
    }
    const dx = old.left - r.left;
    const dy = old.top - r.top;
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    play(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], 'smooth');
  });
}

/** 卡片縮小、變透明、高度收起來，下面的自然往上補。 */
export function collapseOut(el) {
  if (!el || reduceMotion()) return Promise.resolve();
  const cs = getComputedStyle(el);
  const gap = parseFloat(getComputedStyle(el.parentElement).rowGap) || 0;
  el.style.overflow = 'hidden';
  return el.animate([
    { height: `${el.offsetHeight}px`, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginBottom: '0px', opacity: 1, transform: 'scale(1)' },
    { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: `${-gap}px`, opacity: 0, transform: 'scale(0.9)' },
  ], { duration: 280, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' }).finished.catch(() => {});
}

/** 換分頁時，新頁面淡入並往上移一點。 */
export function pageIn(main) {
  play(main, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 'smooth', { duration: 260 });
}
