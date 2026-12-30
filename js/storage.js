// 資料只存在這支手機（瀏覽器的 localStorage），另外提供匯出、匯入備份檔。

import { initialState, upgradeState } from './logic.js';

const KEY = 'fridge-manager-v1';

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return upgradeState(JSON.parse(raw));
  } catch (e) {
    console.error('讀取資料失敗', e);
  }
  return initialState();
}

export function saveState(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

/** 請瀏覽器盡量不要自動清掉資料（不保證一定有效）。 */
export function askPersist() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

/** 匯出備份：iPhone 會跳出分享選單，可以選「儲存到檔案」。 */
export async function exportBackup(state, today) {
  const name = `fridge-backup-${today}.json`;
  const text = JSON.stringify(state, null, 2);
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false; // 自己按了取消
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/** 讀取使用者選的備份檔，回傳 JSON 物件。 */
export function readBackupFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      try {
        resolve(JSON.parse(r.result));
      } catch {
        reject(new Error('檔案不是正確的備份格式'));
      }
    };
    r.onerror = () => reject(new Error('讀不到這個檔案'));
    r.readAsText(file);
  });
}
