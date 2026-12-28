// 彈簧動畫的計算（不碰畫面，可以測試）。參數說明見 docs/design-ios27.md。

export const SPRINGS = {
  bouncy: { stiffness: 260, damping: 18 }, // 有一點回彈：提示條、對話框、新卡片
  smooth: { stiffness: 320, damping: 34 }, // 幾乎不回彈：面板長出來、卡片補位
  snappy: { stiffness: 500, damping: 34 }, // 很快：按鈕按下放開
  follow: { stiffness: 900, damping: 60 }, // 跟手指：拖曳
  lens: { stiffness: 420, damping: 28 }, // 分頁鏡片落定：輕輕晃一下（約 4%）
};

/** 往前算一小段時間 dt（秒），回傳新的位置 x 和速度 v。 */
export function stepSpring({ x, v }, target, dt, { stiffness, damping, mass = 1 }) {
  let t = Math.min(dt, 0.1); // 卡頓太久就不要一次跳太多
  while (t > 1e-9) {
    const h = Math.min(t, 1 / 240);
    const a = (-stiffness * (x - target) - damping * v) / mass;
    v += a * h;
    x += v * h;
    t -= h;
  }
  return { x, v };
}

/** 是否已經停下來了。 */
export function isSettled({ x, v }, target, eps = 0.001) {
  return Math.abs(x - target) < eps && Math.abs(v) < eps * 10;
}

/**
 * 把彈簧從 0 走到 1 的過程記錄下來。
 * 回傳 { duration（毫秒）, points（0～1 之間的進度，可能超過 1 代表回彈）, overshoot }
 */
export function springCurve(params, step = 1 / 60, maxSeconds = 3) {
  let s = { x: 0, v: 0 };
  const points = [0];
  let t = 0;
  let peak = 0;
  while (t < maxSeconds) {
    s = stepSpring(s, 1, step, params);
    t += step;
    points.push(s.x);
    peak = Math.max(peak, s.x);
    if (isSettled(s, 1)) break;
  }
  points[points.length - 1] = 1;
  return { duration: Math.round(t * 1000), points, overshoot: Math.max(0, peak - 1) };
}

/** 轉成 CSS 的 linear() 曲線，例如 'linear(0, 0.12, ..., 1)'。 */
export function cssLinear(points) {
  return `linear(${points.map((p) => +p.toFixed(4)).join(', ')})`;
}

/** 在一排等寬的格子裡，x 落在第幾格（超出範圍就取最近的一格）。 */
export function indexAt(x, start, width, count) {
  return Math.max(0, Math.min(count - 1, Math.floor((x - start) / width)));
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
