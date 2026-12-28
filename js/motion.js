// 動畫的計算（不碰畫面，可以測試）。做法比照記帳 App（kakeibo）：穩、不彈跳。
// 時間和曲線的數值放在 css/style.css 最上面（--dur、--ease 等），規則見 docs/design-ios27.md。

/** 把 'cubic-bezier(x1, y1, x2, y2)' 變成「時間 t（0～1）→ 進度」的函式；看不懂的字串就當成等速。 */
export function bezier(css) {
  const m = /cubic-bezier\(([^)]+)\)/.exec(css || '');
  if (!m) return (t) => t;
  const [x1, y1, x2, y2] = m[1].split(',').map(Number);
  const f = (a, b, u) => 3 * a * u * (1 - u) * (1 - u) + 3 * b * u * u * (1 - u) + u * u * u;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const u = (lo + hi) / 2;
      if (f(x1, x2, u) < t) lo = u; else hi = u;
    }
    return f(y1, y2, (lo + hi) / 2);
  };
}

// 交叉淡化：新舊錯開，舊的在前 40% 時間淡出、新的從 30% 開始淡入 → 兩份幾乎不會同時半透明疊在一起（沒有殘影）
const OUT_END = 0.4;
const IN_START = 0.3;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** 舊內容在時間 t 的透明度（1 → 0）。 */
export function fadeOutAt(t) {
  const u = clamp01(t / OUT_END);
  return (1 - u) * (1 - u);
}

/** 新內容在時間 t 的透明度（0 → 1）。 */
export function fadeInAt(t) {
  const v = clamp01((t - IN_START) / (1 - IN_START));
  return 1 - (1 - v) ** 3;
}

/** 換分頁的方向：往右邊的分頁 → 新頁從右邊進來（-1：舊頁往左推出）；往左 → +1。 */
export function pushSign(fromIndex, toIndex) {
  return toIndex > fromIndex ? -1 : 1;
}

/** 拉超過邊界時的阻力（越拉越難拉）。 */
export function rubberBand(offset, limit = 120) {
  const sign = Math.sign(offset);
  const d = Math.abs(offset);
  return sign * (limit * d) / (limit + d);
}

/** 放開面板時要不要關掉：拖得夠遠或甩得夠快。 */
export function shouldDismiss(dy, velocity, distance = 120, speed = 0.6) {
  return dy > distance || (dy > 20 && velocity > speed);
}
