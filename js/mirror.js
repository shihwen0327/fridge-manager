/* 把這支手機的資料單向上傳到 Google 試算表，給每天早上的提醒信用。
 * 只上傳：試算表怎麼改都不會動到手機的資料。正本在 five-minute-cleaning，其他 App 整個複製，不用改。
 * 需要 js/sync.js。mirrorRows() 是純計算，測試用 node 直接跑。 */
(function (root) {
  // 比對手機（ours）和試算表（theirs），回傳要送出的列：新的、改過的，還有手機已刪除的
  function mirrorRows(ours, theirs, now) {
    const old = new Map(theirs.map((r) => [String(r.id), r])), out = [];
    const upd = (r) => Math.max(now, (Number(r && r.upd) || 0) + 1);
    for (const r of ours) {
      const o = old.get(String(r.id));
      old.delete(String(r.id));
      if (!o || String(o.del) === '1' || Object.keys(r).some((k) => String(r[k]) !== String(o[k] == null ? '' : o[k]))) out.push({ ...r, upd: upd(o), del: 0 });
    }
    for (const o of old.values()) if (String(o.del) !== '1') out.push({ id: o.id, upd: upd(o), del: 1 });
    return out;
  }
  // 從貼上的文字找出網址和密碼（同 deadlines 的 parseConn）
  function parseConn(text) {
    const url = (String(text).match(/https:\/\/script\.google\.com\/(?:a\/)?macros\/[\w./-]+?\/exec/) || [])[0] || '';
    const token = (String(text).replace(url, ' ').match(/(?:^|[^0-9a-z])([0-9a-f]{32})(?![0-9a-z])/i) || [])[1] || '';
    return { url, token: token.toLowerCase() };
  }

  /* key：這個 App 存上傳狀態的 localStorage 鍵；table、cols：分頁和欄名；
   * rows()：現在的資料 [{id, 欄名: 值}]；used()：有沒有真的在用（只有預設資料時不自動開始） */
  function create({ key, table, cols, rows, used }) {
    let busy = false, again = false, err = '', box = null, css = {};
    const get = () => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } };
    const set = (v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 空間不足：下次再比對一次就好 */ } };
    const live = (list) => list.some((r) => String(r.del) !== '1');
    const send = (list, c) => Sync.table(table, cols, list, c);

    async function push() {
      const c = Sync.conn();
      if (!c || get().off) return;
      if (busy) { again = true; return; }
      busy = true;
      try {
        let s = get();
        if (s.url !== c.url) {
          // 還沒開始過：試算表是空的才自動開始，避免另一台裝置的預設資料蓋掉正在用的
          if (!used()) return;
          const got = await send([], c);
          if (live(got) && !s.on) { set({ ...s, taken: true }); err = ''; return; }
          s = { on: true, url: c.url, known: got };
        }
        for (let i = 0; i < 2; i++) {   // 第二輪補上試算表那邊被改掉或遺失的
          const list = mirrorRows(rows(), s.known, Date.now());
          if (!list.length) break;
          paint('上傳中…');
          s = { on: true, url: c.url, known: await send(list, c), at: Date.now() };
          if (get().off) return;   // 等待途中按了停止
          set(s);
        }
        err = '';
      } catch (e) { err = e.message; again = false; }
      finally {
        busy = false; paint();
        if (again) { again = false; push(); }
      }
    }
    // 自己按的：不管試算表有沒有別台的資料，都改用這台的
    async function start() {
      const c = Sync.conn(), b = busy;
      if (!c || b) return;
      paint('連線中…');
      try {
        const got = await send([], c);
        if (live(got) && !get().on && !confirm(`試算表已經有「${table}」的資料。要換成這台裝置的嗎？`)) return paint();
        set({ on: true, url: c.url, known: got });
        err = '';
      } catch (e) { err = e.message; return paint(); }
      await push();
      if (!get().at && !err) set({ ...get(), at: Date.now() });
      paint();
    }

    /* ---- 設定畫面的那一塊 ---- */
    function paint(doing) {
      if (!box || !box.isConnected) return;
      if (box.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA' && !err && !doing) return;   // 正在貼，不重畫
      const s = get(), conn = Sync.conn(), typed = box.querySelector('textarea')?.value || '';
      const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };
      const btn = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.disabled = !!doing; b.onclick = fn; return b; };
      const on = conn && s.on && !s.off, when = s.at && new Date(s.at).toLocaleString('zh-TW', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
      const kids = [];
      if (on) {
        kids.push(el('p', css.note, doing || (when ? `已上傳 ${when}。` : '') + '有變動會自動上傳。'));
        kids.push(btn('立即上傳', css.main, start), btn('停止上傳', css.btn, () => { set({ off: true }); err = ''; paint(); }));
      } else if (conn) {
        kids.push(el('p', css.note, doing || (s.taken ? '試算表已經有另一台裝置的資料，所以這台沒有上傳。' : s.off ? '已停止上傳。' : '已經有連線資料，開始使用後會自動上傳。')));
        kids.push(btn(s.taken ? '改用這台的資料' : '開始上傳', css.main, start));
      } else {
        kids.push(el('p', css.note, doing || '連到你的 Google 試算表後，早上 7 點的提醒信會包含這裡的事項。在「生活期限」連過線，通常不用再貼。'));
        const t = el('textarea', css.input, '');
        t.rows = 3; t.value = typed; t.placeholder = '把網址和密碼一起貼在這裡'; t.setAttribute('aria-label', '網址和密碼');
        t.autocapitalize = 'off'; t.spellcheck = false; t.autocomplete = 'off';
        kids.push(t, btn('連線', css.main, async () => {
          const c = parseConn(t.value);
          if (!c.url || !c.token) { err = c.url ? '找不到密碼，密碼是 32 個英文和數字。' : '找不到網址，要貼 https://script.google.com/ 開頭、/exec 結尾的那一串。'; return paint(); }
          paint('連線中…');
          try { await Sync.call({ action: 'ping' }, c); } catch (e) { err = e.message; return paint(); }
          err = ''; Sync.setConn(c); await start();
        }));
      }
      if (err && !doing) { const e = el('p', css.note, '⚠️ ' + err); e.setAttribute('role', 'alert'); kids.push(e); }
      box.replaceChildren(...kids);
    }
    const mount = (el, classes) => { box = el; css = classes || {}; paint(); };
    addEventListener('online', push);
    return { push, mount };
  }
  const api = { mirrorRows, parseConn, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Mirror = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
