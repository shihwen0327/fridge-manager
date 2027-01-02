// 畫面與按鈕動作。資料規則都在 logic.js。

import { todayJST, addDays, shortDate, isValidDate, daysBetween } from './date.js';
import { LOCATIONS, STORES, CATEGORIES, FALLBACK, BACKUP_REMIND_DAYS, DEFAULT_KEYWORDS, SUPPLY_CATEGORY } from './defaults.js';
import * as L from './logic.js';
import { loadState, saveState, askPersist, exportBackup, readBackupFile } from './storage.js';
import * as D from './dinner.js';
import * as S from './supplies.js';
import * as P from './prices.js';
import * as UI from './ui.js';
import { pushSign } from './motion.js';
import { foodArt } from './art.js';
import { loadAiConfig, saveAiConfig, aiReady, validGasUrl, aiPing, aiErrorMessage, readReceiptAI } from './ai.js';

const $ = (sel, root = document) => root.querySelector(sel);
const today = () => todayJST();
const locLabel = (id) => (LOCATIONS.find((l) => l.id === id) || {}).label || '';
const storeLabel = (id) => (STORES.find((s) => s.id === id) || {}).label || '';
const priceStoreLabel = (id) => (P.PRICE_STORES.find((s) => s.id === id) || {}).label || '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let state = loadState();
let view = 'fridge';
let filter = 'all';
// 冰箱頁的樣子：scene＝冰箱動畫、list＝卡片清單（記在手機上，下次打開一樣）
const MODE_KEY = 'fridge-manager-mode';
const MODES = ['scene', 'cabinet', 'list'];
let fridgeMode = MODES.includes(localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : 'scene';
let zoomZone = null; // 目前打開（拉近）的地方：fridge／freezer／room，或 null
const ZONE_MODE = { fridge: 'scene', freezer: 'scene', room: 'cabinet' };
const ZONE_NAME = { fridge: '冷藏室', freezer: '冷凍庫', room: '儲物櫃（常溫）' };
// 日用品單向上傳到 Google 試算表，給早上 7 點的提醒信用（js/sync.js、js/mirror.js 是一般 script，掛在全域）
const mirror = window.Mirror.create({
  key: 'fridge-manager-mirror',
  ...S.SHEET,
  rows: () => S.toRows(state),
  used: () => state.supplies.some(S.isTracked),
});
let editingPresets = false;
let swError = null;

/** 離線功能是否準備好：檢查背景程式已啟動、所有檔案都存在手機裡。 */
async function offlineStatus() {
  if (swError) return `❌ 無法啟用（${swError}）`;
  if (!('serviceWorker' in navigator)) return '❌ 這個瀏覽器不支援';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg || !reg.active) return '⏳ 準備中…請連著網路，關掉 App 再打開一次';
  const keys = (await caches.keys()).filter((k) => k.startsWith('fridge-manager-v')); // 別的 App 的不算
  const files = keys.length ? (await (await caches.open(keys[keys.length - 1])).keys()).length : 0;
  return files >= 10 ? '✅ 已準備好，沒網路也能打開' : `⏳ 檔案還沒存好（${files} 個），請連著網路再打開一次`;
}

/* ================= 儲存＋復原 ================= */

let undoSnapshot = null;
let toastTimer = null;

/** 換成新資料、存檔、重畫，並顯示可以「復原」的提示。 */
function commit(next, message, extra) {
  undoSnapshot = state;
  state = next;
  saveState(state);
  mirror.push();
  render({ animate: true });
  if (message) showToast(message, extra);
}

let toastToken = 0;

function showToast(message, extra) {
  const t = $('#toast');
  const replacing = !t.hidden && !t.classList.contains('leaving');
  toastToken++;
  t.classList.remove('leaving');
  t.innerHTML = `<span class="toast-msg">${esc(message)}</span>
    <span class="toast-btns">
      ${extra ? `<button type="button" data-toast="extra">${esc(extra.label)}</button>` : ''}
      ${undoSnapshot ? '<button type="button" data-toast="undo">復原</button>' : ''}
    </span>`;
  t.hidden = false;
  t.getAnimations().forEach((x) => x.cancel());
  UI.toastIn(t, replacing);
  t.onclick = (e) => {
    const b = e.target.closest('[data-toast]');
    if (!b) return;
    hideToast();
    if (b.dataset.toast === 'undo') undo();
    else extra.fn();
  };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
}

function hideToast(instant = false) {
  const t = $('#toast');
  clearTimeout(toastTimer);
  if (t.hidden) return;
  const token = ++toastToken;
  if (instant) { t.hidden = true; return; }
  t.classList.add('leaving');
  UI.toastOut(t).then(() => {
    if (token !== toastToken) return;
    t.hidden = true;
    t.classList.remove('leaving');
    t.getAnimations().forEach((a) => a.cancel());
  });
}

function undo() {
  if (!undoSnapshot) return;
  state = undoSnapshot;
  undoSnapshot = null;
  saveState(state);
  mirror.push();
  render({ animate: true });
  showToast('已復原');
}

/* ================= 確認視窗 ================= */

function confirmDialog(message, okLabel = '確定', cancelLabel = '取消', danger = false) {
  return new Promise((resolve) => {
    const d = $('#dialog');
    d.innerHTML = `<div class="dialog-card glass" role="alertdialog" aria-modal="true">
      <p class="dialog-msg">${esc(message)}</p>
      <div class="dialog-btns">
        <button type="button" class="btn" data-ans="no">${esc(cancelLabel)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ans="yes">${esc(okLabel)}</button>
      </div></div>`;
    d.hidden = false;
    d.getAnimations().forEach((x) => x.cancel());
    const card = $('.dialog-card', d);
    UI.dialogIn(d, card);
    d.onclick = (e) => {
      const b = e.target.closest('[data-ans]');
      if (!b) return;
      d.onclick = null;
      resolve(b.dataset.ans === 'yes');
      UI.dialogOut(d).then(() => {
        if ($('.dialog-card', d) !== card) return; // 已經開了新的對話框
        d.hidden = true;
        d.innerHTML = '';
        d.getAnimations().forEach((a) => a.cancel());
      });
    };
  });
}

/* ================= 下方滑出的面板 ================= */

let sheetToken = 0;

function openSheet(title, bodyHtml, onClick, onInput) {
  const s = $('#sheet');
  const alreadyOpen = !s.hidden && !s.classList.contains('closing');
  sheetToken++;
  s.classList.remove('closing');
  if (alreadyOpen) {
    // 面板已經開著（例如收據的下一步）：只換內容
    $('.sheet-head h2', s).textContent = title;
    $('.sheet-panel', s).setAttribute('aria-label', title);
    $('.sheet-body', s).innerHTML = bodyHtml;
    $('.sheet-panel', s).scrollTop = 0;
    UI.sheetSwap($('.sheet-panel', s));
    UI.segFx(s, { fresh: true });
  } else {
    s.innerHTML = `<div class="sheet-backdrop" data-close></div>
    <div class="sheet-panel glass" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-head"><div class="grabber" aria-hidden="true"></div><h2>${esc(title)}</h2>
        <button type="button" class="icon-btn" data-close aria-label="關閉">✕</button></div>
      <div class="sheet-body">${bodyHtml}</div>
    </div>`;
    s.hidden = false;
    const panel = $('.sheet-panel', s);
    const backdrop = $('.sheet-backdrop', s);
    UI.segFx(s, { fresh: true });
    UI.sheetIn(panel, backdrop);
    UI.attachSheetDrag(panel, $('.sheet-head', s), backdrop, () => closeSheet(true));
  }
  s.onclick = (e) => {
    if (e.target.closest('[data-close]')) return closeSheet();
    onClick && onClick(e);
  };
  s.oninput = (e) => onInput && onInput(e);
  s.onchange = (e) => onInput && onInput(e);
}

function closeSheet(fromDrag = false) {
  const s = $('#sheet');
  if (s.hidden || s.classList.contains('closing')) return;
  const token = ++sheetToken;
  s.classList.add('closing');
  UI.sheetOut($('.sheet-panel', s), $('.sheet-backdrop', s)).then(() => {
    if (token !== sheetToken) return;
    s.hidden = true;
    s.innerHTML = '';
    s.classList.remove('closing');
  });
}

/* 表單小零件 */
const seg = (name, options, value) => `<div class="seg" role="group">${options
  .map((o) => `<button type="button" data-seg="${name}" data-val="${esc(o.id)}" class="${o.id === value ? 'on' : ''}">${esc(o.label)}</button>`)
  .join('')}</div>`;

const stepper = (name, value, unitHtml = '') => `<div class="stepper">
  <button type="button" data-step="${name}" data-delta="-1" aria-label="減少">−</button>
  <input type="number" inputmode="decimal" min="0" step="any" name="${name}" value="${esc(value)}">
  <button type="button" data-step="${name}" data-delta="1" aria-label="增加">＋</button>${unitHtml}</div>`;

const field = (label, html) => `<div class="field"><div class="field-label">${label}</div>${html}</div>`;

/** 處理面板裡的分段按鈕和 −／＋，改 draft 後回呼。 */
function handleFormClick(e, draft, onChange) {
  const s = e.target.closest('[data-seg]');
  if (s) {
    const name = s.dataset.seg;
    s.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === s));
    const old = draft[name];
    draft[name] = s.dataset.val;
    onChange && onChange(name, old);
    return true;
  }
  const st = e.target.closest('[data-step]');
  if (st) {
    const name = st.dataset.step;
    const input = $(`input[name="${name}"]`, $('#sheet'));
    const v = Math.max(['days', 'spare'].includes(name) ? 0 : 1, (Number(input.value) || 0) + Number(st.dataset.delta));
    input.value = v;
    draft[name] = v;
    onChange && onChange(name);
    return true;
  }
  return false;
}

function handleFormInput(e, draft) {
  const el = e.target;
  if (!el.name) return;
  draft[el.name] = el.type === 'number' ? Number(el.value) : el.value;
}

/* ================= 冰箱頁 ================= */

function daysText(expiry) {
  const d = L.daysLeft(expiry, today());
  if (d < 0) return `已過期 ${-d} 天`;
  if (d === 0) return '今天到期';
  return `剩 ${d} 天（${shortDate(expiry)}）`;
}

function backupBanner() {
  if (!L.inStock(state.inventory).length && !state.supplies.some(S.isTracked) && !state.prices.length) return '';
  const days = state.lastBackup ? daysBetween(state.lastBackup, today()) : null;
  if (days !== null && days < BACKUP_REMIND_DAYS) return '';
  const msg = days === null ? '還沒有備份過資料' : `已經 ${days} 天沒備份`;
  return `<button type="button" class="banner" data-action="settings">${msg}，點這裡備份</button>`;
}

function renderFridge() {
  const items = L.visibleInventory(state.inventory, filter);
  const filters = [{ id: 'all', label: '全部' }, ...LOCATIONS];
  const list = items.length
    ? items.map((i) => {
      const u = L.urgency(i.expiry, today());
      return `<li class="card ${u}" data-key="${i.id}">
        <button type="button" class="card-main" data-action="edit-item" data-id="${i.id}">
          ${foodArt(i.name, i.category, 'art art-card')}
          <span class="card-text"><span class="card-title">${u !== 'ok' ? `<span class="dot ${u}"></span>` : ''}${esc(i.name)}
            <span class="muted">${esc(i.qty)}${esc(i.unit)}・${locLabel(i.location)}</span></span>
          ${i.label ? `<span class="item-label">${esc(i.label)}</span>` : ''}
          <span class="card-days">${daysText(i.expiry)}</span></span>
        </button>
        <div class="card-btns">
          <button type="button" class="btn btn-primary" data-action="used" data-id="${i.id}">用完</button>
          <button type="button" class="btn" data-action="discard" data-id="${i.id}">丟掉</button>
        </div></li>`;
    }).join('')
    : `<li class="empty">${filter === 'all' ? '冰箱是空的。<br>到「加入」點一下常買品項就能入庫。' : `${locLabel(filter)}沒有東西。`}</li>`;

  return `<header class="top"><h1>冰箱</h1>
      <button type="button" class="icon-btn" data-action="settings" aria-label="設定與備份"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button></header>
    ${backupBanner()}
    <button type="button" class="btn btn-wide btn-primary btn-dinner" data-action="dinner">🍳 今晚煮什麼</button>
    ${seg('mode', [{ id: 'scene', label: '🧊 冰箱' }, { id: 'cabinet', label: '🗄️ 儲物櫃' }, { id: 'list', label: '📋 清單' }], fridgeMode).replace('class="seg"', 'class="seg seg-mode"')}
    <div class="fridge-body">${fridgeMode === 'scene' ? renderScene() : fridgeMode === 'cabinet' ? renderCabinet() : `
    ${seg('filter', filters, filter).replace('class="seg"', 'class="seg seg-filter"')}
    <ul class="list">${list}</ul>`}</div>`;
}

/* ---------- 今晚煮什麼：依現有食材挑 3 道 ---------- */

function dinnerBody(list, page) {
  if (!list.length) {
    return '<p class="empty">冰箱裡沒有能當主角的食材。<br>肉、魚、蝦、蛋、豆腐、納豆、香腸、培根、高麗菜、馬鈴薯、茄子，有一樣沒過期的就能推薦。</p>';
  }
  const { start, picks } = D.dinnerPage(list, page);
  const chip = (name, cls) => `<span class="chip ${cls}">${esc(name)}</span>`;
  const cards = picks.map(({ recipe: r, have, missing, notes, soon }) => {
    const toAdd = D.notOnList(state.shopping, missing);
    const find = D.searchLinks(r.name);
    const shop = !missing.length ? ''
      : toAdd.length ? `<button type="button" class="btn btn-buy" data-dinner="buy" data-id="${r.id}">缺的加入購物清單</button>`
        : '<button type="button" class="btn btn-buy" disabled>✓ 已在購物清單</button>';
    return `<li class="card dinner">
      <div class="dinner-head"><b>${esc(r.name)}</b><span class="muted">${r.minutes ? `${r.minutes} 分鐘` : r.length ? `影片 ${r.length}` : ''}</span></div>
      <p class="dinner-sub">${esc(r.method)}・${r.chef ? `${esc(r.chef)}（${r.source}）` : ''}${r.length ? '，其他配料看影片' : ''}${r.chef && r.serves ? '・' : ''}${r.serves ? `影片是 ${r.serves} 人份` : ''}</p>
      ${soon.length ? `<p class="dinner-soon">⏰ ${esc(soon.join('、'))}快到期</p>` : ''}
      <div class="chips"><span class="chips-label">有</span>${have.map((h) => chip(h.name, h.soon ? 'soon' : '')).join('')}</div>
      ${missing.length ? `<div class="chips"><span class="chips-label">缺</span>${missing.map((m) => chip(m, 'miss')).join('')}</div>` : ''}
      ${notes.map((n) => `<p class="dinner-note">⚠️ ${esc(n)}</p>`).join('')}
      <div class="dinner-btns"><a class="btn btn-primary" href="${esc(r.url)}" target="_blank" rel="noopener">▶ 看影片</a>${shop}</div>
      <div class="dinner-more"><span>找其他廚師</span><a href="${esc(find.youtube)}" target="_blank" rel="noopener">YouTube</a><a href="${esc(find.tiktok)}" target="_blank" rel="noopener">TikTok</a><a href="${esc(find.douyin)}" target="_blank" rel="noopener">抖音</a></div></li>`;
  }).join('');
  const more = list.length > D.PICK
    ? `<button type="button" class="btn btn-wide" data-dinner="next">🔄 換 ${D.PICK} 道</button>` : '';
  return `<ul class="list">${cards}</ul>${more}
    <p class="note">第 ${start + 1}～${start + picks.length} 道，共 ${list.length} 道，越前面越適合。米和調味料當作家裡都有；看影片要連網路。</p>`;
}

function openDinner() {
  if (zoomZone) return;
  const list = D.suggestDinner(state.inventory, today());
  let page = 0;
  const redraw = (toTop) => {
    $('.sheet-body', $('#sheet')).innerHTML = dinnerBody(list, page);
    if (toTop) $('.sheet-panel', $('#sheet')).scrollTop = 0;
  };
  openSheet('今晚煮什麼', dinnerBody(list, page), (e) => {
    const b = e.target.closest('[data-dinner]');
    if (!b) return;
    if (b.dataset.dinner === 'next') { page += 1; redraw(true); return; }
    const pick = list.find((x) => x.recipe.id === Number(b.dataset.id));
    const names = D.notOnList(state.shopping, pick.missing);
    commit(D.addMissing(state, names), `已加入購物清單：${names.join('、')}`);
    redraw(false);
  });
}

/* ---------- 冰箱動畫：上冷藏（開門）、下冷凍（拉抽屜）、旁邊常溫籃子 ---------- */

function dayTag(expiry) {
  const d = L.daysLeft(expiry, today());
  return d < 0 ? '過期' : d === 0 ? '今天' : `${d}天`;
}

function foodToken(i) {
  const u = L.urgency(i.expiry, today());
  return `<span class="food ${u}" data-key="${i.id}" aria-hidden="true">${foodArt(i.name, i.category)}
    <span class="food-name">${esc(i.name)}</span>${u !== 'ok' ? `<span class="food-tag ${u}">${dayTag(i.expiry)}</span>` : ''}</span>`;
}

/** 門上的磁鐵：幾樣、幾樣快過期。 */
function zoneMagnet(items) {
  const count = (u) => items.filter((i) => L.urgency(i.expiry, today()) === u).length;
  const expired = count('expired');
  const soon = count('soon');
  return `<span class="magnet">${items.length ? `${items.length} 樣` : '空的'}</span>`
    + (expired ? `<span class="magnet warn expired">⚠️ ${expired} 過期</span>` : '')
    + (soon ? `<span class="magnet warn">${soon} 快過期</span>` : '');
}

function zoneShelf(items, emptyText) {
  return items.length ? `<div class="shelf">${items.map(foodToken).join('')}</div>` : `<p class="zone-empty">${emptyText}</p>`;
}

const inZone = (z) => L.visibleInventory(state.inventory, z);
const zoneOpen = (z) => (zoomZone === z ? 'open lifted' : '');

/** 冰箱：上冷藏（門往左開闔）、下冷凍（抽屜）。 */
function renderScene() {
  const fr = inZone('fridge');
  const fz = inZone('freezer');
  const open = zoomZone && ZONE_MODE[zoomZone] === 'scene';
  return `<div class="scene ${open ? 'zoomed' : ''}" data-zoom="${open ? zoomZone : ''}">
    <div class="fridge-box">
      <section class="zone zone-fridge ${zoneOpen('fridge')}" data-zone="fridge">
        <div class="zone-inside">${zoneShelf(fr, '冷藏室空空的')}</div>
        <button type="button" class="door" data-action="toggle-zone" data-zone="fridge" aria-expanded="${zoomZone === 'fridge'}" aria-label="冷藏室，${fr.length} 樣">
          <span class="door-panel">
            <span class="door-face door-front"><span class="door-label">冷藏</span>${zoneMagnet(fr)}<span class="handle"></span></span>
            <span class="door-face door-back"><span class="door-pocket"></span><span class="door-pocket"></span><span class="door-pocket"></span></span>
          </span></button>
      </section>
      <section class="zone zone-freezer ${zoneOpen('freezer')}" data-zone="freezer">
        <div class="zone-inside">${zoneShelf(fz, '冷凍庫空空的')}</div>
        <button type="button" class="drawer" data-action="toggle-zone" data-zone="freezer" aria-expanded="${zoomZone === 'freezer'}" aria-label="冷凍庫，${fz.length} 樣">
          <span class="handle-h"></span><span class="door-label">冷凍</span>${zoneMagnet(fz)}</button>
      </section>
    </div>
  </div>
  ${open ? zoomView(zoomZone) : ''}
  <p class="note">點門打開，食材會排成清單；點門或空白處關起來。</p>`;
}

/** 儲物櫃（常溫）：兩扇拉門往左右滑開。 */
function renderCabinet() {
  const rm = inZone('room');
  const open = zoomZone === 'room';
  return `<div class="scene ${open ? 'zoomed' : ''}" data-zoom="${open ? zoomZone : ''}">
    <div class="cabinet-box">
      <section class="zone zone-room ${zoneOpen('room')}" data-zone="room">
        <div class="zone-inside">${zoneShelf(rm, '儲物櫃空空的')}</div>
        <button type="button" class="slide-doors" data-action="toggle-zone" data-zone="room" aria-expanded="${zoomZone === 'room'}" aria-label="儲物櫃，${rm.length} 樣">
          <span class="slide-door left"><span class="pull"></span></span>
          <span class="slide-door right"><span class="pull"></span></span>
          <span class="cabinet-magnets">${zoneMagnet(rm)}</span></button>
      </section>
      <div class="cabinet-legs" aria-hidden="true"><span></span><span></span></div>
    </div>
  </div>
  ${open ? zoomView('room') : ''}
  <p class="note">點拉門打開，食材會排成清單；點門或空白處關起來。</p>`;
}

/** 拉近之後的清單：圖＋名字＋剩幾天＋用完／丟掉。門（或拉門、抽屜）留在旁邊，點門或空白處關起來。 */
function zoomView(zone) {
  const items = inZone(zone);
  const rows = items.map((i) => {
    const u = L.urgency(i.expiry, today());
    return `<li class="zrow ${u}" data-key="z-${i.id}" data-id="${i.id}"><span class="zrow-bg"></span>
      ${foodArt(i.name, i.category)}
      <button type="button" class="zrow-main" data-action="edit-item" data-id="${i.id}">
        <b>${esc(i.name)} <span class="muted">${esc(i.qty)}${esc(i.unit)}</span></b>
        ${i.label ? `<span class="item-label">${esc(i.label)}</span>` : ''}
        <span class="zrow-days ${u}">${daysText(i.expiry)}</span></button>
      <span class="zrow-btns">
        <button type="button" class="btn btn-primary" data-action="used" data-id="${i.id}">用完</button>
        <button type="button" class="btn" data-action="discard" data-id="${i.id}">丟掉</button></span></li>`;
  }).join('');
  return `<div class="zoom-view zoom-${zone}" data-zoom="${zone}" role="dialog" aria-label="${ZONE_NAME[zone]}">
    <span class="zoom-bg"></span>
    <span class="zoom-door" aria-hidden="true"></span>${zone === 'room' ? '<span class="zoom-door right" aria-hidden="true"></span>' : ''}
    <div class="zoom-in" tabindex="-1">
      <div class="zoom-head"><b>${ZONE_NAME[zone]}</b><span class="muted">${items.length} 樣・點門或空白處關起來</span></div>
      ${rows ? `<ul class="zoom-list">${rows}</ul>` : '<p class="zoom-empty">空空的，到「加入」放東西進來吧</p>'}
    </div></div>`;
}

/** 打開：門開闔／抽屜拉出／拉門滑開，同時畫面拉近、食材從架上移到清單。 */
function openZone(zone) {
  if (zoomZone || closing || $('.blockold, .pushold')) return; // 關門中、換頁動畫中先不開
  const el = $(`.zone[data-zone="${zone}"]`);
  if (!el) return;
  zoomZone = zone;
  el.classList.add('open', 'lifted'); // lifted：架上的圖先藏起來（圖正在移到清單）
  $('[data-action="toggle-zone"]', el)?.setAttribute('aria-expanded', 'true');
  const scene = el.closest('.scene');
  scene.dataset.zoom = zone; // 冷藏：冰箱往右讓位，門轉開時才看得到內側
  scene.insertAdjacentHTML('afterend', zoomView(zone));
  const view = scene.nextElementSibling;
  placeZoom();
  UI.zoomIn(view, el, scene);
  $('.zoom-in', view).focus({ preventScroll: true });
}

/** 關起來：清單移回架上、畫面拉遠，最後門關上。 */
let closing = false;
async function closeZone() {
  if (!zoomZone || closing) return;
  const zone = zoomZone;
  const el = $(`.zone[data-zone="${zone}"]`);
  const view = $('.zoom-view');
  // 先改狀態：關門動畫中如果整頁重畫，會直接畫成「關著」，不會卡住
  zoomZone = null;
  closing = true;
  if (view) view.style.pointerEvents = 'none';
  // 拉遠到一半門就開始關，不會有一段「看不到門」的空檔
  const shut = setTimeout(() => el?.classList.remove('open'), UI.reduceMotion() ? 0 : 230);
  // 保險：畫面中途重畫時，舊動畫可能不會回報結束，最多等 0.8 秒
  if (el && view) await Promise.race([UI.zoomOut(view, el, el.closest('.scene')), new Promise((r) => setTimeout(r, 800))]);
  clearTimeout(shut);
  closing = false;
  if (view?.isConnected) view.remove();
  if (el?.isConnected) {
    el.classList.remove('open', 'lifted');
    $('[data-action="toggle-zone"]', el)?.setAttribute('aria-expanded', 'false');
    $('[data-action="toggle-zone"]', el)?.focus({ preventScroll: true });
  }
}

/** 冰箱／儲物櫃拉長：把畫面下面多出來的空白補給它（剛好到底部分頁列上方，不會多出捲動）。 */
function fitScene() {
  const box = $('.fridge-box, .cabinet-box');
  if (!box) return;
  box.style.removeProperty('--fill');
  const tabs = $('#tabs');
  const last = $('#main').lastElementChild;
  if (!tabs || !last) return;
  // 最下面那行說明字的底部，對齊到分頁列上方 10px（用整頁的位置算，有捲動也一樣）
  const extra = tabs.getBoundingClientRect().top - 10 - (last.getBoundingClientRect().bottom + window.scrollY);
  if (extra > 0) box.style.setProperty('--fill', `${box.offsetHeight + extra}px`);
}

/** 拉近清單從上方「冰箱／儲物櫃／清單」切換的下面開始，切換才不會被蓋住（捲到看不到切換時就從最上面開始）。 */
function placeZoom() {
  const view = $('.zoom-view');
  const seg = $('.seg-mode');
  if (!view || !seg) return;
  view.style.top = '';
  const top = view.getBoundingClientRect().top; // CSS 原本的位置（瀏海下面 8px）
  const below = seg.getBoundingClientRect().bottom + 8;
  if (below > top) view.style.top = `${below}px`;
}

/** 換頁、換模式前：拉近的畫面直接收掉（不做動畫），舊畫面的複製品才不會跑位。 */
function dropZoom() {
  zoomZone = null;
  $('.zoom-view')?.remove();
  $('.scene.zoomed')?.classList.remove('zoomed');
  $('.zone.open')?.classList.remove('open');
}

function toggleZone(zone) {
  if (zoomZone) closeZone(); else openZone(zone);
}

/* ================= 加入頁 ================= */

function presetSummary(p) {
  return `${p.qty}${esc(p.unit)}・${locLabel(p.location)}・${p.days}天・${storeLabel(p.store)}`;
}

function renderAdd() {
  const head = `<header class="top"><h1>${editingPresets ? '編輯常買品項' : '加入'}</h1>
    <button type="button" class="text-btn" data-action="toggle-edit">${editingPresets ? '完成' : '✏️ 編輯'}</button></header>`;
  if (editingPresets) {
    const rows = state.presets.map((p, idx) => `<li class="row" data-key="${p.id}">
      ${foodArt(p.name, p.category, 'art art-row')}<div class="row-text"><b>${esc(p.name)}</b><span class="muted">${presetSummary(p)}</span></div>
      <div class="row-btns">
        <button type="button" class="icon-btn" data-action="preset-up" data-id="${p.id}" ${idx === 0 ? 'disabled' : ''} aria-label="往上">↑</button>
        <button type="button" class="icon-btn" data-action="preset-down" data-id="${p.id}" ${idx === state.presets.length - 1 ? 'disabled' : ''} aria-label="往下">↓</button>
        <button type="button" class="btn btn-small" data-action="preset-edit" data-id="${p.id}">修改</button>
      </div></li>`).join('');
    return `${head}<ul class="list">${rows}</ul>
      <button type="button" class="btn btn-wide btn-primary" data-action="preset-new">＋ 新增常買品項</button>`;
  }
  const big = (p) => `<button type="button" class="big" data-action="quick-add" data-id="${p.id}">
      ${foodArt(p.name, p.category, 'art art-big')}<span class="big-name">${esc(p.name)}</span><span class="big-sub">${locLabel(p.location)}・${p.days}天</span></button>`;
  // 品項多了，照分類分段（分類內維持自己排的順序）；不認得的分類放「其他」
  const catOf = (p) => (CATEGORIES.includes(p.category) ? p.category : '其他');
  const groups = CATEGORIES.map((c) => {
    const ps = state.presets.filter((p) => catOf(p) === c);
    return ps.length ? `<section><h2 class="group">${c}</h2><div class="grid">${ps.map(big).join('')}</div></section>` : '';
  }).join('');
  return `${head}
    <button type="button" class="btn btn-wide btn-primary" data-action="receipt">🧾 掃描收據（レシート）</button>
    <button type="button" class="btn btn-wide" data-action="manual-add">✍️ 手動輸入其他東西</button>
    ${groups}`;
}

/* ================= 購物清單頁 ================= */

/** 名字屬於哪個分類（決定用哪張圖）：常買品項先，再來是日用品。 */
const categoryOf = (name) => (L.findPreset(state.presets, name) || {}).category || (S.findSupply(state, name) ? SUPPLY_CATEGORY : '');

/** 購物清單上的比價小標：兩家都有紀錄才說哪家便宜，不然顯示底價。 */
function priceBadge(name) {
  const sum = P.summarize(state.prices, name);
  if (!sum) return '';
  const text = sum.winner
    ? `${priceStoreLabel(sum.winner.store)}便宜 ${sum.winner.percent}%（${P.unitPriceText(sum.winner.price)}）`
    : `底價 ${P.unitPriceText(sum.floor)}（${priceStoreLabel(sum.floor.store)}）`;
  return `<span class="badge price">💰 ${text}</span>`;
}

function renderShop() {
  const have = L.stockNames(state.inventory);
  for (const s of state.supplies) if (s.spare) have.add(s.name);
  const unitOf = (name) => (L.findPreset(state.presets, name) || S.findSupply(state, name) || {}).unit || '';
  const open = L.unboughtShopping(state.shopping);
  const groups = STORES.map((st) => {
    const rows = open.filter((s) => s.store === st.id);
    if (!rows.length) return '';
    return `<section><h2 class="group">${st.label}</h2><ul class="list">${rows.map((s) => `<li class="row" data-key="${s.id}">
      <button type="button" class="check" data-action="buy" data-id="${s.id}" aria-label="已買 ${esc(s.name)}"></button>
      ${foodArt(s.name, categoryOf(s.name), 'art art-row')}<div class="row-text"><b>${esc(s.name)} <span class="muted">${esc(s.qty)}${esc(unitOf(s.name))}</span></b>
        ${have.has(s.name) ? '<span class="badge">🏠 家裡還有</span>' : ''}${priceBadge(s.name)}</div>
      <button type="button" class="icon-btn" data-action="del-shop" data-id="${s.id}" aria-label="從清單刪除">✕</button>
      </li>`).join('')}</ul></section>`;
  }).join('');
  const bought = state.shopping.filter((s) => s.bought);
  const boughtHtml = bought.length ? `<section><h2 class="group">已買（${bought.length}）</h2>
    <ul class="list">${bought.map((s) => `<li class="row done" data-key="${s.id}"><span class="check checked">✓</span>
      ${foodArt(s.name, categoryOf(s.name), 'art art-row')}<div class="row-text"><b>${esc(s.name)}</b></div></li>`).join('')}</ul>
    <button type="button" class="btn btn-wide" data-action="clear-bought">清除已買</button></section>` : '';
  return `<header class="top"><h1>購物清單</h1>
      <button type="button" class="text-btn" data-action="shop-new">＋ 新增</button></header>
    <button type="button" class="btn btn-wide" data-action="prices">📒 底價本</button>
    ${groups || (bought.length ? '' : '<p class="empty">購物清單是空的。<br>按「用完」時可以順便加進來。</p>')}
    ${boughtHtml}`;
}

/* ================= 日用品頁 ================= */

const onShopping = (name) => L.unboughtShopping(state.shopping).some((x) => x.name === name);

function supplyText(s, st) {
  const spare = s.spare ? `・備用 ${s.spare}${esc(s.unit)}` : '';
  if (st.used === null) return s.spare ? `還沒開封${spare}` : s.out ? '用完了，等買新的' : '沒有在用';
  const used = st.used ? `用了 ${st.used} 天` : '今天開封';
  if (st.left < 0) return `${used}，比平常多用 ${-st.left} 天${spare}`;
  return `${used}・${st.left === 0 ? '差不多今天用完' : `大約剩 ${st.left} 天（${shortDate(st.endsOn)}）`}${spare}`;
}

function renderSupply() {
  const { tracked, rest } = S.groupSupplies(state.supplies, today());
  const cards = tracked.map((s) => {
    const st = S.supplyStatus(s, today());
    const listed = onShopping(s.name);
    const percent = st.left === null ? 0 : Math.max(3, Math.min(100, Math.round((st.left / st.days) * 100)));
    return `<li class="card supply ${st.low ? 'soon' : ''}" data-key="${s.id}">
      <button type="button" class="supply-main" data-action="supply-edit" data-id="${s.id}" aria-label="修改 ${esc(s.name)}">
        ${foodArt(s.name, SUPPLY_CATEGORY, 'art art-card')}
        <span class="card-text"><span class="card-title">${st.low ? '<span class="dot soon"></span>' : ''}${esc(s.name)}</span>
        <span class="card-days">${supplyText(s, st)}</span></span></button>
      ${st.left === null ? '' : `<span class="supply-bar" aria-hidden="true"><i style="width:${percent}%"></i></span>`}
      <div class="card-btns">
        ${st.used === null ? `<button type="button" class="btn btn-primary" data-action="supply-open" data-id="${s.id}">今天開封</button>`
    : `<button type="button" class="btn btn-primary" data-action="supply-done" data-id="${s.id}">用完了</button>`}
        ${listed ? '<button type="button" class="btn" disabled>✓ 已在清單</button>'
    : `<button type="button" class="btn" data-action="supply-buy" data-id="${s.id}">加購物清單</button>`}
      </div></li>`;
  }).join('');
  const start = rest.map((s) => `<button type="button" class="big" data-action="supply-start" data-id="${s.id}">
      ${foodArt(s.name, SUPPLY_CATEGORY, 'art art-big')}<span class="big-name">${esc(s.name)}</span></button>`).join('');
  return `<header class="top"><h1>日用品</h1>
      <button type="button" class="text-btn" data-action="supply-new">＋ 新增</button></header>
    ${cards ? `<ul class="list">${cards}</ul>
    <p class="note">用完一次之後，會改用你自己的紀錄來估剩幾天。點名字可以修改。</p>` : ''}
    ${start ? `<section><h2 class="group">${cards ? '還沒開始記的' : '點正在用的，開始記'}</h2><div class="grid">${start}</div></section>` : ''}
    ${!cards && !start ? '<p class="empty">還沒有日用品。<br>按「＋ 新增」加一樣。</p>' : ''}`;
}

/** 開始記：選什麼時候開的（不用很準，用完一次就會校正）。 */
function openSupplyStart(id) {
  const s = state.supplies.find((x) => x.id === id);
  if (!s) return;
  const t = today();
  const choices = [[0, '今天剛開'], [7, '大約 1 週前'], [14, '大約 2 週前'], [30, '大約 1 個月前']];
  const begin = (date) => {
    closeSheet();
    commit(S.openSupply(state, id, date), `開始記：${s.name}`);
  };
  openSheet(`${s.name}：什麼時候開的？`, `
    <div class="start-grid">${choices.map(([d, text]) => `<button type="button" class="btn" data-ago="${d}">${text}</button>`).join('')}</div>
    <p class="note">大概就好，用完一次之後就會照你的紀錄估。</p>
    ${field('或是選日期', `<input type="date" name="opened" value="${t}" max="${t}">`)}
    <button type="button" class="btn btn-wide btn-primary" data-save>用這個日期</button>
    <button type="button" class="btn btn-wide" data-more>修改名稱和天數、刪除</button>`, (e) => {
    const b = e.target.closest('[data-ago]');
    if (b) return begin(addDays(t, -Number(b.dataset.ago)));
    if (e.target.closest('[data-more]')) return openSupplyEditor(id);
    if (!e.target.closest('[data-save]')) return;
    const v = $('input[name="opened"]', $('#sheet')).value;
    if (!isValidDate(v) || v > t) return alert('請選今天或以前的日期');
    begin(v);
  });
}

async function supplyDone(id) {
  const s = state.supplies.find((x) => x.id === id);
  if (!s || finishing.has(id)) return;
  finishing.add(id);
  try {
    const used = s.openedOn ? daysBetween(s.openedOn, today()) : 0;
    const openNew = s.spare > 0
      || await confirmDialog(`${s.name} 用完了${used > 0 ? `（用了 ${used} 天）` : ''}。\n家裡還有備用的嗎？`, '有，開新的', '沒有，要買');
    let next = S.finishSupply(state, id, today(), openNew);
    if (!openNew) next = L.addShopping(next, { name: s.name, qty: 1, store: s.store });
    commit(next, openNew ? `${s.name}：今天開新的${s.spare ? `，備用剩 ${s.spare - 1}${s.unit}` : ''}` : `${s.name} 用完了，已放進購物清單`);
  } finally {
    finishing.delete(id);
  }
}

function openSupplyEditor(id) {
  const orig = id ? state.supplies.find((s) => s.id === id) : null;
  if (id && !orig) return;
  const t = today();
  const draft = orig ? { ...orig } : { name: '', unit: '個', days: 60, store: 'any', keywords: [], openedOn: null, spare: 0 };
  draft.openedOn = draft.openedOn || '';
  const history = orig ? [...orig.history].reverse() : [];
  const cycle = orig && S.cycleDays(orig);
  const body = `
    ${field('品名', `<input type="text" name="name" value="${esc(draft.name)}" placeholder="例如：柔軟精" autocomplete="off">`)}
    ${field('開封日 <span class="muted">（還沒開就留空白）</span>', `<input type="date" name="openedOn" value="${draft.openedOn}" max="${t}">`)}
    ${field('家裡還有幾個備用', stepper('spare', draft.spare, `<input type="text" name="unit" class="unit" value="${esc(draft.unit)}" aria-label="單位">`))}
    ${cycle && cycle.measured ? `<p class="note">照你最近的紀錄，一${esc(draft.unit)}大約用 <b>${cycle.days} 天</b>。</p>`
    : field('一個大約用幾天 <span class="muted">（用完一次後改用實際紀錄）</span>', stepper('days', draft.days, '<span class="unit-text">天</span>'))}
    ${field('常買店家', seg('store', STORES, draft.store))}
    ${field('收據上的叫法', `<input type="text" name="keywordsText" value="${esc(draft.keywords.join('、'))}" placeholder="例如：シャンプー" autocomplete="off">
      <p class="note">用「、」隔開。收據上有這些字，就會算成買了備用。</p>`)}
    ${history.length ? field('以前的紀錄', `<ul class="history">${history.map((h) => `<li><span>${shortDate(h.openedOn)} 開封，${shortDate(h.endedOn)} 用完</span><b>${daysBetween(h.openedOn, h.endedOn)} 天</b></li>`).join('')}</ul>`) : ''}
    <button type="button" class="btn btn-wide btn-primary" data-save>儲存</button>
    ${orig ? '<button type="button" class="btn btn-wide btn-danger-text" data-delete>刪除這樣日用品</button>' : ''}`;
  openSheet(orig ? `修改：${orig.name}` : '新增日用品', body, async (e) => {
    if (handleFormClick(e, draft)) return;
    if (e.target.closest('[data-delete]')) {
      if (!(await confirmDialog(`要刪除「${orig.name}」和它的使用紀錄嗎？`, '刪除', '取消', true))) return;
      closeSheet();
      return commit(S.deleteSupply(state, id), `已刪除：${orig.name}`);
    }
    if (!e.target.closest('[data-save]')) return;
    const name = (draft.name || '').trim();
    if (!name) return alert('請輸入品名');
    if (state.supplies.some((s) => s.name === name && s.id !== id)) return alert('已經有同名的日用品');
    if (L.findPreset(state.presets, name)) return alert('常買品項已經有這個名字，請換一個名字');
    if (draft.openedOn && (!isValidDate(draft.openedOn) || draft.openedOn > t)) return alert('開封日請選今天或以前');
    const { keywordsText, ...rest } = draft;
    const saved = { ...rest, name, unit: (draft.unit || '').trim() || '個', openedOn: draft.openedOn || null,
      days: Math.max(1, Math.round(Number(draft.days) || 60)), spare: Math.max(0, Math.round(Number(draft.spare) || 0)) };
    if (saved.openedOn) saved.out = false;
    if (typeof keywordsText === 'string') saved.keywords = keywordsText.split(/[、,，]+/).map((w) => w.trim()).filter(Boolean);
    closeSheet();
    commit(S.saveSupply(state, saved, L.newId), `已儲存：${name}`);
  }, (e) => handleFormInput(e, draft));
}

/* ================= 底價本 ================= */

const taxNote = (p) => (p.tax === 'ex' ? '未稅' : '含稅');
const sizeText = (p) => (p.amount ? `${p.amount}${p.unit === 'pc' ? '個' : p.unit}` : '');

function openPrices() {
  const book = P.priceBook(state.prices);
  const cards = book.map((b) => `<button type="button" class="card price-card" data-name="${esc(b.name)}">
      <span class="price-head"><b>${esc(b.name)}</b>${b.winner ? `<span class="badge price">${priceStoreLabel(b.winner.store)}便宜 ${b.winner.percent}%</span>` : ''}</span>
      ${b.latest.map((p) => `<span class="price-line"><span>${priceStoreLabel(p.store)} <span class="muted">${shortDate(p.date)}</span></span><b>${P.unitPriceText(p)}</b></span>`).join('')}
      <span class="price-line"><span class="muted">底價・${priceStoreLabel(b.floor.store)} ${shortDate(b.floor.date)}</span><b>${P.unitPriceText(b.floor)}</b></span>
    </button>`).join('');
  openSheet('底價本', `
    <button type="button" class="btn btn-wide btn-primary" data-price-new>🔍 比價／記一筆</button>
    ${cards ? `<p class="note">都換算成含稅單價。上面是每家店最近一次，最下面是最便宜的一次。</p><div class="list">${cards}</div>`
    : '<p class="empty">還沒有價格。<br>從收據加入冰箱時，會自動把價格記到這裡。</p>'}`, (e) => {
    if (e.target.closest('[data-price-new]')) return openPriceEditor('');
    const c = e.target.closest('[data-name]');
    if (c) openPriceDetail(c.dataset.name);
  });
}

function openPriceDetail(name) {
  const sum = P.summarize(state.prices, name);
  if (!sum) return openPrices();
  const rows = sum.all.map((p) => `<li class="row"><div class="row-text">
      <b>${P.unitPriceText(p)}${p.id === sum.floor.id ? ' 👑' : ''}</b>
      <span class="muted">${priceStoreLabel(p.store)}・${shortDate(p.date)}・¥${p.price.toLocaleString('en-US')}（${taxNote(p)}）${p.amount ? `・${sizeText(p)}` : ''}</span>
      ${p.label ? `<span class="item-label">${esc(p.label)}</span>` : ''}</div>
      <button type="button" class="icon-btn" data-price-del="${p.id}" aria-label="刪除這筆">✕</button></li>`).join('');
  openSheet(name, `<p class="note">👑 是底價。單位不同的（例如一筆是 100g、一筆沒寫容量）不會互相比。</p>
    <ul class="list">${rows}</ul>
    <button type="button" class="btn btn-wide btn-primary" data-price-new>🔍 比價／記一筆</button>
    <button type="button" class="btn btn-wide" data-price-back>← 回底價本</button>`, (e) => {
    if (e.target.closest('[data-price-new]')) return openPriceEditor(name);
    if (e.target.closest('[data-price-back]')) return openPrices();
    const d = e.target.closest('[data-price-del]');
    if (!d) return;
    commit(P.removePrice(state, d.dataset.priceDel), `已刪除一筆 ${name} 的價格`);
    openPriceDetail(name);
  });
}

/** 在店裡看到價格：輸入就馬上跟底價比，要的話再記下來。 */
function openPriceEditor(name) {
  const last = name ? P.summarize(state.prices, name) : null;
  const draft = { name, price: '', amount: '', unit: last && last.basis !== 'pack' ? last.basis : 'g', store: 'trial', tax: 'in' };
  const names = [...new Set([...state.presets, ...state.supplies, ...state.prices].map((x) => x.name))];
  const entry = () => {
    const n = (draft.name || '').trim();
    return { ...draft, name: n, label: '', date: today(), rate: S.findSupply(state, n) ? P.SUPPLY_TAX : P.FOOD_TAX };
  };
  const hint = () => {
    const el = $('.price-hint', $('#sheet'));
    const c = entry();
    if (!el) return;
    if (!c.name || !(c.price > 0)) { el.textContent = ''; return; }
    const r = P.compareToFloor(state.prices, c);
    const now = P.unitPriceText(c.amount > 0 ? c : { ...c, amount: null });
    el.textContent = !r ? `${now}（還沒有可以比的紀錄）`
      : r.percent <= 0 ? `👍 ${now}，${r.percent < 0 ? `比底價還便宜 ${-r.percent}%` : '跟底價一樣'}`
        : `${now}，比底價貴 ${r.percent}%（底價 ${P.unitPriceText(r.floor)}，${priceStoreLabel(r.floor.store)}）`;
  };
  openSheet('比價／記一筆', `
    ${field('品名', `<input type="text" name="name" list="price-names" value="${esc(name)}" placeholder="例如：雞肉" autocomplete="off"><datalist id="price-names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`)}
    ${field('價格（円）', '<input type="number" inputmode="numeric" min="0" name="price">')}
    ${field('容量', `<div class="size-in"><input type="number" inputmode="decimal" min="0" step="any" name="amount" placeholder="不填＝一份"><select name="unit" aria-label="容量單位">${P.SIZE_UNITS.map((u) => `<option value="${u.id}"${u.id === draft.unit ? ' selected' : ''}>${u.label}</option>`).join('')}</select></div>`)}
    ${field('店家', seg('store', P.PRICE_STORES, draft.store))}
    ${field('這個價格是', seg('tax', [{ id: 'in', label: '含稅' }, { id: 'ex', label: '未稅' }], draft.tax))}
    <p class="price-hint" role="status"></p>
    <button type="button" class="btn btn-wide btn-primary" data-save>記到底價本</button>
    <button type="button" class="btn btn-wide" data-price-back>← 回底價本</button>`, (e) => {
    if (handleFormClick(e, draft, hint)) return;
    if (e.target.closest('[data-price-back]')) return openPrices();
    if (!e.target.closest('[data-save]')) return;
    const c = entry();
    if (!c.name) return alert('請輸入品名');
    if (!(c.price > 0)) return alert('請輸入價格');
    const r = P.addPrices(state, [c], L.newId);
    closeSheet();
    if (!r.added) return showToast('今天已經記過一樣的價格了');
    commit(r.state, `已記到底價本：${c.name} ${P.unitPriceText(c.amount > 0 ? c : { ...c, amount: null })}`);
  }, (e) => { handleFormInput(e, draft); hint(); });
}

/* ================= 動作 ================= */

async function quickAdd(preset) {
  const same = L.findInStock(state.inventory, preset.name);
  if (same.length) {
    const e = same[0];
    const more = same.length > 1 ? `等 ${same.length} 筆` : '';
    const ok = await confirmDialog(`冰箱還有 ${e.name} ${e.qty}${e.unit}（到 ${shortDate(e.expiry)}）${more}。還要加嗎？`, '還是加入', '取消');
    if (!ok) return;
  }
  const item = L.itemFromPreset(preset, today());
  commit(L.addItem(state, item), `✅ 已加入 ${item.name} ${item.qty}${item.unit}・${locLabel(item.location)}・到 ${shortDate(item.expiry)}`,
    { label: '修改', fn: () => openItemEditor(item.id) });
}

const finishing = new Set(); // 正在處理的食材（同一樣連按兩次只算一次）
async function finishItem(id, status) {
  const item = state.inventory.find((i) => i.id === id);
  if (!item || finishing.has(id)) return;
  finishing.add(id);
  try {
    let msg = status === 'used' ? `已記為用完：${item.name}` : `已丟掉：${item.name}`;
    const add = status === 'used' && await confirmDialog(`${item.name} 用完了。\n要加入購物清單嗎？`, '加入', '不用');
    const card = $(`.card[data-key="${id}"]`) || $(`.zrow[data-key="z-${id}"]`);
    if (card) await UI.collapseOut(card);
    // 動畫完才用「現在的」資料算：中間處理了別樣，也不會被蓋回去
    if (!state.inventory.some((i) => i.id === id && L.inStock([i]).length)) return;
    let next = L.endItem(state, id, status, today());
    if (add) {
      const before = next.shopping.length;
      next = L.addShopping(next, L.shoppingFromItem(item, state.presets));
      msg += next.shopping.length > before ? '，已加入購物清單' : '（購物清單上已經有了）';
    }
    commit(next, msg);
  } finally {
    finishing.delete(id);
  }
}

/** 修改庫存（id 有值）或手動新增（id 為 null）。 */
function openItemEditor(id) {
  const t = today();
  const orig = id ? state.inventory.find((i) => i.id === id) : null;
  if (id && !orig) return;
  const draft = orig ? { ...orig } : {
    name: '', category: FALLBACK.category, qty: FALLBACK.qty, unit: FALLBACK.unit,
    location: FALLBACK.location, expiry: addDays(t, FALLBACK.days),
  };
  const catOptions = CATEGORIES.map((c) => `<option ${c === draft.category ? 'selected' : ''}>${c}</option>`).join('');
  const body = `
    ${field('品名', `<input type="text" name="name" value="${esc(draft.name)}" placeholder="例如：咖哩塊" autocomplete="off">`)}
    ${field('品項名 <span class="muted">（選填）</span>', `<input type="text" name="label" value="${esc(draft.label || '')}" placeholder="例如：明治、低脂" autocomplete="off">`)}
    ${field('分類', `<select name="category">${catOptions}</select>`)}
    ${field('數量', stepper('qty', draft.qty, `<input type="text" name="unit" class="unit" value="${esc(draft.unit)}" aria-label="單位">`))}
    ${field('位置', seg('location', LOCATIONS, draft.location))}
    ${field('期限 <span class="muted" id="exp-hint"></span>', `<input type="date" name="expiry" value="${draft.expiry}">
      <div class="quick">${[2, 5, 14, 30].map((d) => `<button type="button" data-days="${d}">+${d}天</button>`).join('')}</div>
      <p class="note">天數只是提醒，包裝上有標期限就以包裝為準。</p>`)}
    <button type="button" class="btn btn-wide btn-primary" data-save>${orig ? '儲存' : '加入冰箱'}</button>`;

  const hint = () => {
    const h = $('#exp-hint');
    if (h) h.textContent = isValidDate(draft.expiry) ? `（${daysText(draft.expiry)}）` : '';
  };
  const setExpiry = (v) => {
    draft.expiry = v;
    $('input[name="expiry"]', $('#sheet')).value = v;
    hint();
  };

  openSheet(orig ? '修改' : '手動輸入', body, async (e) => {
    if (handleFormClick(e, draft, (name, oldLoc) => {
      if (name === 'location') {
        const moved = L.expiryAfterMove({ ...draft, location: oldLoc }, draft.location, t);
        if (moved !== draft.expiry) setExpiry(moved);
      }
    })) return;
    const q = e.target.closest('[data-days]');
    if (q) return setExpiry(addDays(t, Number(q.dataset.days)));
    if (!e.target.closest('[data-save]')) return;
    draft.name = (draft.name || '').trim();
    if (!draft.name) return alert('請輸入品名');
    if (!isValidDate(draft.expiry)) return alert('請選擇期限');
    if (!(Number(draft.qty) > 0)) draft.qty = 1;
    if (orig) {
      closeSheet();
      commit(L.updateItem(state, id, draft), `已修改：${draft.name}`);
      return;
    }
    const same = L.findInStock(state.inventory, draft.name);
    if (same.length) {
      const ok = await confirmDialog(`冰箱還有 ${same[0].name} ${same[0].qty}${same[0].unit}（到 ${shortDate(same[0].expiry)}）。還要加嗎？`, '還是加入', '取消');
      if (!ok) return;
    }
    const item = { ...draft, id: L.newId(), purchaseDate: t, status: 'in', endDate: null };
    closeSheet();
    commit(L.addItem(state, item), `✅ 已加入 ${item.name}・到 ${shortDate(item.expiry)}`);
  }, (e) => {
    handleFormInput(e, draft);
    if (e.target.name === 'expiry') hint();
  });
  hint();
}

function openPresetEditor(id) {
  const orig = id ? state.presets.find((p) => p.id === id) : null;
  const draft = orig ? { ...orig } : { name: '', category: '其他', unit: '個', qty: 1, location: 'fridge', days: 5, store: 'any', keywords: [] };
  if (!Array.isArray(draft.keywords)) draft.keywords = [...(DEFAULT_KEYWORDS[draft.name] || [])];
  const catOptions = CATEGORIES.map((c) => `<option ${c === draft.category ? 'selected' : ''}>${c}</option>`).join('');
  const body = `
    ${field('品名', `<input type="text" name="name" value="${esc(draft.name)}" autocomplete="off">`)}
    ${field('分類', `<select name="category">${catOptions}</select>`)}
    ${field('預設數量', stepper('qty', draft.qty, `<input type="text" name="unit" class="unit" value="${esc(draft.unit)}" aria-label="單位">`))}
    ${field('預設位置', seg('location', LOCATIONS, draft.location))}
    ${field('預設天數', stepper('days', draft.days, '<span class="unit-text">天</span>'))}
    ${field('常買店家', seg('store', STORES, draft.store))}
    ${field('收據上的叫法', `<input type="text" name="keywordsText" value="${esc((draft.keywords || []).join('、'))}" placeholder="例如：鶏、とり、チキン" autocomplete="off">
      <p class="note">用「、」或逗號隔開。貼上收據時，有這些字的那一行就會認成這個品項。</p>`)}
    <button type="button" class="btn btn-wide btn-primary" data-save>儲存</button>
    ${orig ? '<button type="button" class="btn btn-wide btn-danger-text" data-delete>刪除這個常買品項</button>' : ''}`;
  openSheet(orig ? `修改：${orig.name}` : '新增常買品項', body, async (e) => {
    if (handleFormClick(e, draft)) return;
    if (e.target.closest('[data-delete]')) {
      const ok = await confirmDialog(`要刪除常買品項「${orig.name}」嗎？\n（冰箱裡的東西不會被刪掉）`, '刪除', '取消', true);
      if (!ok) return;
      closeSheet();
      commit(L.deletePreset(state, id), `已刪除常買品項：${orig.name}`);
      return;
    }
    if (!e.target.closest('[data-save]')) return;
    draft.name = (draft.name || '').trim();
    if (!draft.name) return alert('請輸入品名');
    if (state.presets.some((p) => p.name === draft.name && p.id !== id)) return alert('已經有同名的常買品項');
    draft.qty = Number(draft.qty) > 0 ? Number(draft.qty) : 1;
    draft.days = Math.max(0, Math.round(Number(draft.days) || 0));
    if (typeof draft.keywordsText === 'string') {
      draft.keywords = draft.keywordsText.split(/[、,，\s]+/).map((w) => w.trim()).filter(Boolean);
      delete draft.keywordsText;
    }
    closeSheet();
    commit(L.savePreset(state, draft), `已儲存：${draft.name}`);
  }, (e) => handleFormInput(e, draft));
}

function openShopEditor() {
  const draft = { name: '', qty: 1, store: 'any' };
  const options = [...state.presets, ...state.supplies].map((p) => `<option value="${esc(p.name)}">`).join('');
  const body = `
    ${field('品名', `<input type="text" name="name" list="preset-names" autocomplete="off" placeholder="例如：雞蛋"><datalist id="preset-names">${options}</datalist>`)}
    ${field('數量', stepper('qty', draft.qty))}
    ${field('店家', seg('store', STORES, draft.store))}
    <button type="button" class="btn btn-wide btn-primary" data-save>加入購物清單</button>`;
  openSheet('新增到購物清單', body, (e) => {
    if (handleFormClick(e, draft)) return;
    if (!e.target.closest('[data-save]')) return;
    const name = (draft.name || '').trim();
    if (!name) return alert('請輸入品名');
    const next = L.addShopping(state, { ...draft, name, qty: Number(draft.qty) > 0 ? Number(draft.qty) : 1 });
    closeSheet();
    if (next === state) return showToast(`購物清單上已經有 ${name} 了`);
    commit(next, `已加入購物清單：${name}`);
  }, (e) => {
    handleFormInput(e, draft);
    if (e.target.name === 'name') {
      const p = L.findPreset(state.presets, draft.name) || S.findSupply(state, draft.name);
      if (p) {
        draft.store = p.store;
        draft.qty = p.qty || 1;
        $('input[name="qty"]', $('#sheet')).value = draft.qty;
        $('#sheet').querySelectorAll('[data-seg="store"]').forEach((b) => b.classList.toggle('on', b.dataset.val === p.store));
      }
    }
  });
}

/* ---------- 收據 ---------- */

let ocrBusy = false;

// 給 Claude 的指令：照收據原樣打字，一樣商品一行，App 才抓得到價格和容量
const CLAUDE_PROMPT = [
  '請把這張日本超市收據（レシート）照片轉成純文字，照收據上的日文原樣打出來，不要翻譯、不要加說明。',
  '- 第一行寫店名，第二行寫日期（例：2027/01/02）。',
  '- 一樣商品一行：品名（有印容量就保留，例如 500g、1000ml、10個入）＋空格＋¥價格。',
  '- 買兩個以上時，下一行照收據寫件數，例如：2コX単158',
  '- 商品後面照收據寫：小計、外税或内税、合計，各一行。',
  '- 條碼、卡號、電話、會員號碼、地址都不要寫。',
].join('\n');

function openReceipt(text) {
  const body = `
    <button type="button" class="btn btn-wide btn-primary" data-photo>📷 拍收據</button>
    <input type="file" accept="image/*" data-photo-input hidden>
    <div class="ocr-status" data-ocr hidden>
      <div class="ocr-bar"><i data-ocr-bar></i></div>
      <span data-ocr-text></span>
    </div>
    <textarea name="receipt" rows="6" placeholder="拍好的收據文字會出現在這裡，有錯字可以直接改（也可以長按貼上）">${esc(text)}</textarea>
    <div class="btn-row">
      <button type="button" class="btn" data-paste>📋 貼上</button>
      <button type="button" class="btn btn-primary" data-match>找出品項</button>
    </div>
    <details class="paste-help">
      <summary>用 iPhone「原況文字」貼上（比較準）</summary>
      <ol class="steps">
        <li>打開 iPhone「相機」，對準收據</li>
        <li>點右下角的「原況文字」圖示（方框裡有橫線）</li>
        <li>按「全部拷貝」</li>
        <li>回到這裡，按上面的「📋 貼上」</li>
      </ol>
    </details>
    <details class="paste-help">
      <summary>請 Claude 幫忙轉成文字（最準，也抓得到容量）</summary>
      <ol class="steps">
        <li>按下面的按鈕複製指令</li>
        <li>到 Claude App 貼上指令，附上收據照片</li>
        <li>複製 Claude 的回答，回到這裡按「📋 貼上」</li>
      </ol>
      <button type="button" class="btn btn-wide" data-copy-prompt>📋 複製給 Claude 的指令</button>
    </details>
    <p class="note">${aiReady(loadAiConfig()) ? '🤖 已開啟 AI 認字：照片會傳給 Google Gemini 認字，失敗時改用手機認字。' : '目前用手機認字。要更準可以到 ⚙️ 設定開啟 AI 認字。'}拍照時收據攤平、光線亮一點、整張拍進去，認得比較準。長收據可以分兩次拍，文字會接在後面。認得トライアル、業務スーパー的收據；認不出來的商品會另外列出來，選它是哪個常買品項，下次就認得。</p>`;
  const draft = { receipt: text };
  const sheet = () => $('#sheet');
  const setText = (t) => {
    draft.receipt = t;
    const ta = $('textarea[name="receipt"]', sheet());
    if (ta) ta.value = t;
  };

  async function readPhoto(file) {
    if (!file || ocrBusy) return;
    ocrBusy = true;
    const box = $('[data-ocr]', sheet());
    const btn = $('[data-photo]', sheet());
    const ta = $('textarea[name="receipt"]', sheet());
    const show = (msg, ratio) => {
      if (!box.isConnected) return;
      box.hidden = false;
      $('[data-ocr-text]', box).textContent = msg;
      $('[data-ocr-bar]', box).style.transform = `scaleX(${ratio})`;
    };
    btn.disabled = true;
    try {
      let t = null;
      let note = '';
      // 1. 有設定 AI 認字就先用 AI（Gemini），失敗再改用手機認字
      const cfg = loadAiConfig();
      if (aiReady(cfg)) {
        show('🤖 AI 認字中…（大約 5–15 秒）', 0.4);
        try {
          t = await readReceiptAI(file, cfg);
        } catch (err) {
          note = `${aiErrorMessage(err.code)}，改用手機認字。`;
          show(note, 0.05);
        }
      }
      // 2. 手機上認字（Tesseract.js）
      if (t === null) {
        const { readReceiptPhoto } = await import('./ocr.js');
        t = await readReceiptPhoto(file, ({ step, ratio }) => {
          if (step === 'read') show(`${note}認字中… ${Math.round(ratio * 100)}%`, 0.2 + 0.8 * ratio);
          else show(`${note}準備認字程式…（第一次要下載約 5MB）`, 0.05 + 0.15 * ratio);
        });
      }
      if (!ta.isConnected) return; // 面板已經關了
      if (!t.trim()) {
        show('沒有認出文字，請再拍一次（攤平、亮一點）', 0);
        return;
      }
      const old = ta.value.trim();
      const append = old && confirm('框框裡已經有文字。\n要把這張接在後面嗎？（長收據分兩張拍時選「確定」）\n選「取消」會換成這張的文字。');
      setText(append ? `${old}\n${t}` : t);
      show('認好了。請看一下文字，有錯可以直接改，再按「找出品項」。', 1);
    } catch (err) {
      const offline = !navigator.onLine || /download|fetch|network|load/i.test(String(err && err.message));
      show(offline ? '第一次使用要連上網路下載認字程式（約 5MB）' : '認字失敗，請再拍一次，或用「📋 貼上」', 0);
    } finally {
      ocrBusy = false;
      if (btn.isConnected) btn.disabled = false;
    }
  }

  openSheet('收據（レシート）', body, async (e) => {
    if (e.target.closest('[data-photo]')) {
      $('[data-photo-input]', sheet()).click();
      return;
    }
    if (e.target.closest('[data-paste]')) {
      try {
        setText(await navigator.clipboard.readText());
      } catch {
        alert('沒辦法自動貼上，請長按上面的框框，選「貼上」。');
      }
      return;
    }
    const copy = e.target.closest('[data-copy-prompt]');
    if (copy) {
      try {
        await navigator.clipboard.writeText(CLAUDE_PROMPT);
        copy.textContent = '✅ 已複製，到 Claude 貼上';
      } catch {
        alert('沒辦法複製，請再按一次。');
      }
      return;
    }
    if (!e.target.closest('[data-match]')) return;
    const r = L.parseReceipt(draft.receipt, state.presets, state.supplies);
    if (!r.found.length && !r.unknown.length) return alert('沒有找到商品。\n可以確認文字有沒有出現在框框裡，或用「手動輸入」。');
    openReceiptResults(draft.receipt, r);
  }, (e) => {
    const input = e.target.closest('[data-photo-input]');
    if (input) {
      if (e.type !== 'change') return;
      const file = input.files && input.files[0];
      input.value = ''; // 同一張照片可以再選一次
      readPhoto(file);
      return;
    }
    handleFormInput(e, draft);
  });
}

function openReceiptResults(text, { store, found, unknown }) {
  const t = today();
  const have = L.stockNames(state.inventory);
  const presetOf = (id) => state.presets.find((p) => p.id === id) || null;
  // 每一行商品一列（同種類也分開）。choice：''（不要）、'new'（新東西）或常買品項 id
  const rows = [
    ...found.map((f) => ({ kind: 'found', init: f.presetId, on: true, text: f.text || f.lines[0], line: f.lines[0], choice: f.presetId, orig: f.presetId, qty: f.qty, newName: '', label: L.receiptLabel(f.text || f.lines[0]), loc: null, exp: null, memo: null, open: false })),
    ...unknown.map((u) => {
      // 以前選過的（或很像以前選過的）自動帶入，只是先選好，按「加入冰箱」才算
      const r = L.recallReceipt(state, u.name);
      const ok = r && (r.choice === '' || r.choice === 'new' || presetOf(r.choice) || L.choiceSupply(state, r.choice));
      return { kind: 'unk', init: ok ? r.choice : '', on: true, text: u.name, line: u.line, choice: ok ? r.choice : '', orig: '', qty: u.qty,
        newName: (ok && r.name) || L.receiptWord(u.name), label: L.receiptLabel(u.name), loc: null, exp: null, memo: ok ? r : null, open: false };
    }),
  ];
  const norm = L.normalizeText(text);
  const shopAt = { store: store || 'other', tax: P.detectTax(norm) || 'in', date: P.receiptDate(norm, t) };
  const supplyOf = (c) => L.choiceSupply(state, c);
  [...found, ...unknown].forEach((x, i) => Object.assign(rows[i], {
    price: x.price || '', amount: x.size ? x.size.amount : '', unit: x.size ? x.size.unit : 'g',
  }));
  // 這一列要記到底價本的價格；沒有價格就是 null
  const priceOf = (r) => (r.price > 0 ? { name: kindName(r), label: L.receiptLabel(r.text), store: shopAt.store, tax: shopAt.tax, date: shopAt.date,
    price: Number(r.price), amount: r.amount > 0 ? Number(r.amount) : null, unit: r.unit, rate: supplyOf(r.choice) ? P.SUPPLY_TAX : P.FOOD_TAX } : null);
  const priceSum = (r) => {
    const p = priceOf(r);
    if (!p) return '💰 沒抓到價格，可以按修改補上';
    const c = P.compareToFloor(state.prices, p);
    const vs = !c ? '' : c.percent < 0 ? '・👍 新底價' : c.percent === 0 ? '・跟底價一樣' : `・比底價貴 ${c.percent}%`;
    return `💰 ¥${p.price}${p.amount ? `・${P.unitPriceText(p)}` : '・沒寫容量'}${vs}`;
  };
  const active = (r) => r.on && r.choice && (r.choice !== 'new' || r.newName.trim());
  // 位置、期限：使用者改過就用改的，沒改就照種類的預設
  const base = (r) => (r.choice === 'new' ? FALLBACK : presetOf(r.choice) || FALLBACK);
  const locOf = (r) => r.loc || base(r).location;
  const expOf = (r) => {
    if (r.exp) return r.exp;
    const b = base(r);
    const def = addDays(t, b.days);
    // 改了放哪裡（例如肉改冷凍）：照手動修改一樣的規則換算期限
    return locOf(r) === b.location ? def : L.expiryAfterMove({ category: b.category, location: b.location, expiry: def }, locOf(r), t);
  };
  const needName = (r) => r.on && r.choice === 'new' && !r.newName.trim();
  const sumText = (r) => {
    if (needName(r)) return '⚠️ 要填名字才會加入';
    const sup = supplyOf(r.choice);
    if (sup) return `日用品・備用 +${r.qty}${sup.unit}`;
    const past = L.daysLeft(expOf(r), t) < 0 ? '・⚠️ 已過期' : '';
    const home = r.kind === 'found' && have.has(kindName(r)) ? '・🏠 冰箱還有' : '';
    return `${locLabel(locOf(r))}・到 ${shortDate(expOf(r))}${past}${home}`;
  };
  // 品項名自動帶入收據上的名字；「當成新東西」名字已經是收據上的字，就不再重複帶
  const labelOf = (r) => (r.choice === 'new' && !r.labelTouched ? '' : r.label);
  const srcHidden = (r) => title(r).includes(L.receiptLabel(r.text)); // 標題已經有收據名字就不重複顯示
  const dirty = () => rows.some((r) => r.labelTouched || r.priceTouched || r.locTouched || r.expTouched || r.choice !== r.init || !r.on);
  const kindName = (r) => (r.choice === 'new' ? r.newName.trim() || '新東西' : (presetOf(r.choice) || supplyOf(r.choice) || {}).name || '不要');
  // 選「不要」時標題顯示收據上的字（不然看起來像有個東西叫「不要」）
  const title = (r) => (r.choice ? L.itemTitle({ name: kindName(r), label: labelOf(r) }) : r.text);
  const unitOf = (r) => esc((r.choice && r.choice !== 'new' ? (presetOf(r.choice) || supplyOf(r.choice) || {}).unit : FALLBACK.unit) || '');
  const sel = (v, c) => (v === c ? ' selected' : '');
  const options = (c) => `<option value=""${sel('', c)}>不要</option><option value="new"${sel('new', c)}>＋ 當成新東西加入</option>
    <optgroup label="是這個常買品項">${state.presets.map((p) => `<option value="${esc(p.id)}"${sel(p.id, c)}>${esc(p.name)}</option>`).join('')}</optgroup>
    <optgroup label="是日用品">${state.supplies.map((s) => `<option value="${L.supplyChoice(s.id)}"${sel(L.supplyChoice(s.id), c)}>${esc(s.name)}</option>`).join('')}</optgroup>`;
  const memoText = (r) => (r.memo ? `<span class="muted small memo">🧠 ${r.memo.similar ? '跟以前選過的很像' : '上次選過'}</span>` : '');
  const kindSelect = (r, i) => `<select class="unk-sel" data-rsel="${i}" aria-label="${esc(r.text)} 是什麼">${options(r.choice)}</select>`;
  const rowHtml = (r, i) => {
    const on = active(r);
    const check = r.kind === 'found'
      ? `<button type="button" class="check${r.on ? ' checked' : ''}" data-ron="${i}" aria-label="${r.on ? '不要' : '要'} ${esc(r.text)}">${r.on ? '✓' : ''}</button>` : '';
    const detail = `<div class="r-detail"${r.open ? '' : ' hidden'}>
        ${r.kind === 'found' ? `<label class="r-field"><span>種類</span>${kindSelect(r, i)}</label>` : ''}
        ${r.choice === 'new' ? `<label class="r-field"><span>名字</span><input type="text" class="unk-name" data-rname="${i}" value="${esc(r.newName)}" autocomplete="off"></label>` : ''}
        <label class="r-field"><span>一個多少錢（円）</span><input type="number" inputmode="numeric" min="0" class="unk-name" data-rprice="${i}" value="${r.price}"></label>
        <label class="r-field"><span>容量</span><span class="size-in"><input type="number" inputmode="decimal" min="0" step="any" class="unk-name" data-ramount="${i}" value="${r.amount}"><select data-runit="${i}" aria-label="容量單位">${P.SIZE_UNITS.map((u) => `<option value="${u.id}"${sel(u.id, r.unit)}>${u.label}</option>`).join('')}</select></span></label>
        ${supplyOf(r.choice) ? '' : `<label class="r-field"><span>品項名（可以改或清掉）</span><input type="text" class="unk-name" data-rlabel="${i}" value="${esc(labelOf(r))}" placeholder="例如：明治" autocomplete="off"></label>
        <div class="r-field"><span>放哪裡</span><div class="seg">${LOCATIONS.map((l) => `<button type="button" data-rloc="${i}" data-val="${l.id}" class="${l.id === locOf(r) ? 'on' : ''}">${l.label}</button>`).join('')}</div></div>
        <label class="r-field"><span>期限</span><input type="date" class="unk-name" data-rexp="${i}" value="${expOf(r)}"></label>`}
      </div>`;
    return `<li class="row rr${on ? '' : ' done'}" data-r="${i}">
      ${check}
      <div class="row-text"><b>${esc(title(r))}</b>
        <span class="muted small r-src"${srcHidden(r) ? ' hidden' : ''}>${esc(r.text)}</span>${memoText(r)}
        ${r.kind === 'unk' ? kindSelect(r, i) : ''}
        ${on || needName(r) ? `<span class="muted small r-sum">${sumText(r)}</span>` : ''}
        ${on ? `<span class="muted small r-price">${priceSum(r)}</span>` : ''}
        ${on || needName(r) || r.kind === 'found' ? `<button type="button" class="r-edit" data-redit="${i}" aria-expanded="${r.open}">${r.open ? '收起' : '✏️ 修改'}</button>` : ''}
        ${on || needName(r) || r.kind === 'found' ? detail : ''}
      </div>
      <div class="mini-stepper">
        <button type="button" data-rq="${i}" data-delta="-1" aria-label="減少">−</button>
        <span data-rqv="${i}">${r.qty}</span><span class="muted small">${unitOf(r)}</span>
        <button type="button" data-rq="${i}" data-delta="1" aria-label="增加">＋</button>
      </div></li>`;
  };
  const remembered = rows.filter((r) => r.memo && r.memo.choice !== '').length;
  const nFound = rows.filter((r) => r.kind === 'found').length;
  const nUnk = rows.length - nFound;
  const label = () => {
    const on = rows.filter(active);
    return on.length && on.every((r) => supplyOf(r.choice)) ? `加到日用品備用（${on.length} 項）` : `加入冰箱（${on.length} 項）`;
  };
  const storeName = store ? storeLabel(store) : '';
  const list = (kind) => rows.map((r, i) => (r.kind === kind ? rowHtml(r, i) : '')).join('');
  const body = `<p class="note">${storeName ? `${esc(storeName)}的收據。` : ''}找到 ${nFound} 項常買品項。每一項都可以按「✏️ 修改」改種類、加品項名、改放哪裡和期限；不要的點左邊圓圈取消。</p>
    ${field('哪一家（記價格用）', seg('rstore', P.PRICE_STORES, shopAt.store))}
    ${field('收據上的商品價格', seg('rtax', [{ id: 'in', label: '含稅' }, { id: 'ex', label: '未稅' }], shopAt.tax))}
    ${nFound ? `<ul class="list">${list('found')}</ul>` : ''}
    ${nUnk ? `<h3 class="sub-head">認不出來的（${nUnk} 項）</h3>
    <p class="note">選它是哪個常買品項，或「當成新東西」，App 會記住，下次同樣或很像的寫法就自動帶入（🧠）；不想記的留「不要」。${remembered ? `這次自動帶入 ${remembered} 項，請看一下對不對。` : ''}</p>
    <ul class="list">${list('unk')}</ul>` : ''}
    <button type="button" class="btn btn-wide btn-primary" data-add>${label()}</button>
    <button type="button" class="btn btn-wide" data-back>← 回上一步改文字</button>`;
  // 只重畫改到的那一列（輸入框正在打字時不重畫，免得游標跳掉）
  const redraw = (i) => {
    const sheet = $('#sheet');
    const li = $(`[data-r="${i}"]`, sheet);
    if (li) li.outerHTML = rowHtml(rows[i], i);
    $('[data-add]', sheet).textContent = label();
  };
  // 打字時不重畫整列（游標會跳掉），只更新標題、摘要、灰不灰、按鈕數字
  const refresh = (i) => {
    const sheet = $('#sheet');
    const li = $(`[data-r="${i}"]`, sheet);
    if (!li) return;
    const r = rows[i];
    $('.row-text > b', li).textContent = title(r);
    $('.r-src', li).hidden = srcHidden(r);
    const sum = $('.r-sum', li);
    if (sum) sum.textContent = sumText(r);
    const pr = $('.r-price', li);
    if (pr) pr.textContent = priceSum(r);
    li.classList.toggle('done', !active(r));
    $('[data-add]', sheet).textContent = label();
  };
  openSheet('收據裡的品項', body, async (e) => {
    const sg = e.target.closest('[data-seg]');
    if (sg) {
      sg.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === sg));
      shopAt[sg.dataset.seg === 'rstore' ? 'store' : 'tax'] = sg.dataset.val;
      rows.forEach((_, i) => refresh(i));
      return;
    }
    const on = e.target.closest('[data-ron]');
    if (on) { const i = Number(on.dataset.ron); rows[i].on = !rows[i].on; return redraw(i); }
    const ed = e.target.closest('[data-redit]');
    if (ed) { const i = Number(ed.dataset.redit); rows[i].open = !rows[i].open; return redraw(i); }
    const lc = e.target.closest('[data-rloc]');
    if (lc) {
      const r = rows[Number(lc.dataset.rloc)];
      // 肉類改冷凍／解凍：期限跟著變（expOf 會換算），除非期限自己改過
      if (!r.expTouched) r.exp = null;
      r.loc = lc.dataset.val;
      r.locTouched = true;
      return redraw(Number(lc.dataset.rloc));
    }
    const rq = e.target.closest('[data-rq]');
    if (rq) {
      const r = rows[Number(rq.dataset.rq)];
      r.qty = Math.max(1, r.qty + Number(rq.dataset.delta));
      $(`[data-rqv="${rq.dataset.rq}"]`, $('#sheet')).textContent = r.qty;
      refresh(rq.dataset.rq);
      return;
    }
    if (e.target.closest('[data-back]')) {
      if (dirty() && !(await confirmDialog('回上一步的話，剛剛改的會不見。確定要回去嗎？', '回上一步', '留在這裡'))) return;
      return openReceipt(text);
    }
    if (!e.target.closest('[data-add]')) return;
    const picks = [];
    const costs = [];
    let next = state;
    let learned = 0;
    for (const r of rows) {
      if (r.kind === 'unk') {
        const before = next;
        next = L.rememberReceipt(next, r.text, r.on ? r.choice : '', r.newName, !!(r.memo && r.memo.choice));
        if (r.choice === 'new' && next !== before && !(r.memo && !r.memo.similar && r.memo.name === r.newName.trim())) learned++;
      }
      if (!active(r)) continue;
      costs.push(priceOf(r));
      const extra = { qty: r.qty, label: labelOf(r), location: r.loc || undefined, expiry: r.exp || undefined };
      if (r.choice === 'new') { picks.push({ name: r.newName.trim(), ...extra }); continue; }
      picks.push({ presetId: r.choice, ...extra });
      // 認不出來的選了常買品項、或認錯了改成別的：記住這個寫法
      if (r.choice !== r.orig) {
        const after = L.learnKeyword(next, r.choice, r.text);
        if (after !== next) learned++;
        next = after;
      }
    }
    if (!picks.length) {
      // 什麼都沒加，但把建議改成「不要」了：還是要記住，下次才不會再建議
      if (next.receiptMemory !== state.receiptMemory) {
        closeSheet();
        return commit(next, '🧠 記住了，下次不會再建議這些');
      }
      return alert('還沒有選任何品項');
    }
    const r = L.addFromReceipt(next, picks, t);
    const priced = P.addPrices(r.state, costs.filter(Boolean), L.newId);
    closeSheet();
    const parts = [r.items.length ? `冰箱 ${r.items.length} 項` : '', r.restocked.length ? `日用品 ${r.restocked.length} 項` : '',
      priced.added ? `價格 ${priced.added} 筆` : ''].filter(Boolean).join('、');
    commit(priced.state, `✅ 已加入${parts}${learned ? `，記住 ${learned} 個新寫法` : ''}`);
  }, (e) => {
    const el = e.target;
    const at = (k) => (el.dataset[k] !== undefined ? rows[Number(el.dataset[k])] : null);
    let r;
    if ((r = at('rsel'))) {
      r.choice = el.value;
      if (!r.expTouched) r.exp = null;
      if (!r.locTouched) r.loc = null;
      if (r.kind === 'unk' && el.value) r.open = r.open || el.value === 'new';
      return redraw(Number(el.dataset.rsel));
    }
    if ((r = at('rprice'))) { r.price = el.value; r.priceTouched = true; return refresh(el.dataset.rprice); }
    if ((r = at('ramount'))) { r.amount = el.value; r.priceTouched = true; return refresh(el.dataset.ramount); }
    if ((r = at('runit'))) { r.unit = el.value; r.priceTouched = true; return refresh(el.dataset.runit); }
    if ((r = at('rname'))) { r.newName = el.value; return refresh(el.dataset.rname); }
    if ((r = at('rlabel'))) { r.label = el.value; r.labelTouched = true; return refresh(el.dataset.rlabel); }
    if ((r = at('rexp'))) {
      // 清空或日期不對：回到預設期限（摘要顯示的就是會存的）
      if (isValidDate(el.value)) { r.exp = el.value; r.expTouched = true; } else { r.exp = null; r.expTouched = false; }
      return refresh(el.dataset.rexp);
    }
  });
}

function openSettings() {
  const last = state.lastBackup ? `${shortDate(state.lastBackup)}（${daysBetween(state.lastBackup, today())} 天前）` : '還沒有備份過';
  const ai = loadAiConfig();
  const body = `
    <p>上次備份：<b>${last}</b></p>
    <button type="button" class="btn btn-wide btn-primary" data-export>📤 匯出備份</button>
    <p class="note">iPhone 會跳出分享選單：選「雲端硬碟」（要先裝 Google 雲端硬碟 App），或選「儲存到檔案」。存在雲端，換手機也不怕遺失。</p>
    <button type="button" class="btn btn-wide" data-import>📥 匯入備份</button>
    <p class="note">匯入會用備份檔<b>取代</b>現在所有資料，匯入前會再問一次。</p>
    <hr>
    <h3 class="sub-head">🤖 AI 認收據（選用）</h3>
    <p class="note">填好之後，「📷 拍收據」會先把照片傳給 Google Gemini 免費方案認字（Google 可能用來改進產品），失敗時改用手機認字。網址和密語只存在這支手機。</p>
    ${field('GAS 網址', `<input type="url" name="aiUrl" value="${esc(ai.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" autocapitalize="off" spellcheck="false">`)}
    ${field('通關密語', `<input type="password" name="aiPass" value="${esc(ai.pass)}" autocomplete="off">`)}
    <div class="btn-row">
      <button type="button" class="btn" data-ai-clear>清除</button>
      <button type="button" class="btn btn-primary" data-ai-save>儲存並測試</button>
    </div>
    <p class="note" data-ai-status>${aiReady(ai) ? '✅ 已設定' : '還沒設定（目前用手機認字）'}</p>
    <hr>
    <h3 class="sub-head">✉️ 每天早上的提醒信（選用）</h3>
    <div id="mirror"></div>
    <hr>
    <p>離線功能：<b id="offline-status">檢查中…</b></p>
    <p class="note">資料存在這支手機裡。請固定從主畫面的圖示打開；主畫面 App 和 Safari 的資料是分開的。</p>`;
  openSheet('設定與備份', body, async (e) => {
    if (e.target.closest('[data-export]')) {
      const done = await exportBackup(state, today());
      if (done) {
        state = { ...state, lastBackup: today() };
        saveState(state);
        closeSheet();
        render();
        showToast('已匯出備份');
      }
    }
    if (e.target.closest('[data-import]')) $('#import-file').click();
    const st = (msg) => { const el = $('[data-ai-status]', $('#sheet')); if (el) el.textContent = msg; };
    if (e.target.closest('[data-ai-clear]')) {
      saveAiConfig({ url: '', pass: '' });
      $('input[name="aiUrl"]', $('#sheet')).value = '';
      $('input[name="aiPass"]', $('#sheet')).value = '';
      st('已清除（目前用手機認字）');
    }
    if (e.target.closest('[data-ai-save]')) {
      const cfg = { url: $('input[name="aiUrl"]', $('#sheet')).value.trim(), pass: $('input[name="aiPass"]', $('#sheet')).value };
      if (!validGasUrl(cfg.url)) return st('❌ 網址不對：要是 https://script.google.com/macros/s/…/exec');
      if (!cfg.pass) return st('❌ 請填通關密語');
      saveAiConfig(cfg);
      st('已儲存，測試連線中…');
      try {
        await aiPing(cfg);
        st('✅ 連線成功，拍收據會用 AI 認字');
      } catch (err) {
        st(`⚠️ 已儲存，但測試失敗：${aiErrorMessage(err.code)}`);
      }
    }
  });
  mirror.mount($('#mirror'), { note: 'note', main: 'btn btn-wide btn-primary', btn: 'btn btn-wide' });
  offlineStatus().then((t) => { const el = $('#offline-status'); if (el) el.textContent = t; })
    .catch((err) => { const el = $('#offline-status'); if (el) el.textContent = `❌ ${err.message}`; });
}

async function importFile(file) {
  try {
    const obj = await readBackupFile(file);
    const r = L.parseBackup(obj);
    if (!r.ok) return alert(r.error);
    const n = L.inStock(r.state.inventory).length;
    const ok = await confirmDialog(`要用這個備份覆蓋現在的資料嗎？\n備份裡冰箱有 ${n} 項、常買品項 ${r.state.presets.length} 個。`, '覆蓋', '取消', true);
    if (!ok) return;
    closeSheet();
    commit(r.state, '已匯入備份');
  } catch (err) {
    alert(err.message);
  }
}

/* ================= 主畫面 ================= */

const VIEWS = ['fridge', 'add', 'shop', 'supply'];
let tabBar = null;

/** 重畫畫面。animate：資料變動時，讓卡片滑到新位置、新卡片出現。fresh：剛換分頁，分段按鈕的亮塊直接放好。 */
function render({ animate = false, fresh = false } = {}) {
  const main = $('#main');
  const before = animate ? UI.captureLayout(main) : null;
  const zoomScroll = $('.zoom-in', main)?.scrollTop || 0;
  main.innerHTML = view === 'fridge' ? renderFridge() : view === 'add' ? renderAdd() : view === 'shop' ? renderShop() : renderSupply();
  const zin = $('.zoom-in', main);
  if (zin) zin.scrollTop = zoomScroll;
  fitScene();
  placeZoom();
  if (before) UI.playLayout(main, before);
  UI.segFx(main, { fresh });
  if (tabBar) tabBar.sync();
  const expiredCount = L.inStock(state.inventory).filter((i) => L.urgency(i.expiry, today()) !== 'ok').length;
  const badge = $('#fridge-badge');
  badge.textContent = expiredCount || '';
  badge.hidden = !expiredCount;
  const buyCount = S.suppliesToBuy(state, today()).length;
  const supplyBadge = $('#supply-badge');
  supplyBadge.textContent = buyCount || '';
  supplyBadge.hidden = !buyCount;
}

function onMainClick(e) {
  // 拉近時，清單列以外的地方（門、空白、旁邊的邊）都當成「關起來」
  if (zoomZone && !e.target.closest('.zrow, [data-seg="mode"]')) { closeZone(); return; }
  const f = e.target.closest('[data-seg="filter"]');
  if (f) {
    if (f.dataset.val === filter) return;
    const order = ['all', ...LOCATIONS.map((l) => l.id)];
    const sign = pushSign(order.indexOf(filter), order.indexOf(f.dataset.val));
    const main = $('#main');
    filter = f.dataset.val;
    UI.pushBlock(main, $('.list', main), () => render(), () => $('.list', main), sign);
    return;
  }
  const m = e.target.closest('[data-seg="mode"]');
  if (m) {
    if (m.dataset.val === fridgeMode) return;
    const sign = pushSign(MODES.indexOf(fridgeMode), MODES.indexOf(m.dataset.val));
    const main = $('#main');
    dropZoom();
    fridgeMode = m.dataset.val;
    localStorage.setItem(MODE_KEY, fridgeMode);
    UI.pushBlock(main, $('.fridge-body', main), () => render(), () => $('.fridge-body', main), sign);
    return;
  }
  const a = e.target.closest('[data-action]');
  if (!a) return;
  const id = a.dataset.id;
  switch (a.dataset.action) {
    case 'settings': return openSettings();
    case 'edit-item': return openItemEditor(id);
    case 'toggle-zone': return toggleZone(a.dataset.zone);
    case 'used': return finishItem(id, 'used');
    case 'discard': return finishItem(id, 'discarded');
    case 'dinner': return openDinner();
    case 'quick-add': return quickAdd(state.presets.find((p) => p.id === id));
    case 'manual-add': return openItemEditor(null);
    case 'receipt': return openReceipt('');
    case 'toggle-edit': editingPresets = !editingPresets; return render();
    case 'preset-up': return commit(L.movePreset(state, id, -1));
    case 'preset-down': return commit(L.movePreset(state, id, 1));
    case 'preset-edit': return openPresetEditor(id);
    case 'preset-new': return openPresetEditor(null);
    case 'prices': return openPrices();
    case 'supply-start': return openSupplyStart(id);
    case 'supply-open': return commit(S.openSupply(state, id, today()), `今天開封：${state.supplies.find((s) => s.id === id).name}`);
    case 'supply-done': return supplyDone(id);
    case 'supply-edit': return openSupplyEditor(id);
    case 'supply-new': return openSupplyEditor(null);
    case 'supply-buy': {
      const s = state.supplies.find((x) => x.id === id);
      return commit(L.addShopping(state, { name: s.name, qty: 1, store: s.store }), `已加入購物清單：${s.name}`);
    }
    case 'shop-new': return openShopEditor();
    case 'del-shop': {
      const s = state.shopping.find((x) => x.id === id);
      UI.collapseOut(a.closest('.row')).then(() => commit(L.removeShopping(state, id), `已從清單刪除：${s ? s.name : ''}`));
      return;
    }
    case 'buy': {
      const r = L.buyShopping(state, id, today());
      if (r.supply) commit(r.state, `已買：${r.supply.name}，備用 +${state.shopping.find((x) => x.id === id).qty}`);
      else if (r.item) commit(r.state, `已移入冰箱：${r.item.name}，期限 ${shortDate(r.item.expiry)}`, { label: '修改', fn: () => openItemEditor(r.item.id) });
      return;
    }
    case 'clear-bought': return commit(L.clearBought(state), '已清除已買的項目');
    default:
  }
}

function init() {
  $('#main').addEventListener('click', onMainClick);
  let fitTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitScene, 60); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && zoomZone && !$('.sheet-wrap:not([hidden]), dialog[open]')) closeZone(); });
  UI.installPress();
  tabBar = UI.installTabBar($('#tabs'), {
    getIndex: () => VIEWS.indexOf(view),
    onSelect: (i) => {
      const sign = pushSign(VIEWS.indexOf(view), i);
      hideToast(true);
      dropZoom();
      UI.pushPage($('#main'), () => {
        view = VIEWS[i];
        editingPresets = false;
        window.scrollTo(0, 0);
        render({ fresh: true });
      }, sign);
    },
  });
  $('#import-file').addEventListener('change', (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importFile(file);
  });
  // 隔天再打開時，重新算剩幾天
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); mirror.push(); } });
  // 第一次打開，或剛自動補上新的預設食材：馬上存起來（不然每次打開都要重補）
  const raw = localStorage.getItem('fridge-manager-v1');
  if (!raw || !raw.includes('"supplies":') || L.storedPresetsVersion(raw) !== state.presetsVersion) saveState(state);
  askPersist();
  render();
  mirror.push();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((e) => {
      swError = e.message || String(e);
      console.warn('離線功能啟用失敗', e);
    });
  } else {
    swError = '這個瀏覽器不支援離線功能';
  }
}

init();
