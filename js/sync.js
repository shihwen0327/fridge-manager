/* 跟 Google 試算表同步的共用檔：其他 App 可以整個複製去用。
 * 連線資料只存在這台裝置的瀏覽器，不會進 GitHub。 */
const Sync = (() => {
  const KEY = 'wen-sync-conn';
  const conn = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  const setConn = c => c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY);
  async function call(body, c = conn()) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 30000);
    const data = JSON.stringify({token: c.token, ...body});
    let res, text;
    try {
      // keepalive：按完馬上滑掉 App 也會送完（上限 64KB，太大就不用）
      // 不設 Content-Type：維持 text/plain，瀏覽器才不會先送 Apps Script 不支援的預檢請求
      res = await fetch(c.url, {method: 'POST', body: data, signal: ac.signal,
        keepalive: data.length < 2e4});
      text = await res.text();
    } catch (e) { throw new Error(navigator.onLine ? '連不到 Google 試算表' : '目前沒有網路'); }
    finally { clearTimeout(timer); }
    let o; try { o = JSON.parse(text); } catch (e) { throw new Error('網址不對，或部署時存取權沒選「所有人」'); }
    if (!o.ok) throw new Error(o.error || '同步失敗');
    return o;
  }
  // 送出改過的列，拿回整張表
  const table = (name, cols, rows, c) => call({action: 'sync', table: name, cols, rows}, c).then(o => o.rows);
  return {conn, setConn, call, table};
})();
