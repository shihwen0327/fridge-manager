// 拍收據：認字前先整理照片（尺寸、灰階、對比）。只處理數字，不碰畫面，方便測試。

const MAX_SIDE = 2400; // 太大會很慢、手機記憶體也吃不消
const MIN_WIDTH = 1000; // 太小字會糊掉

/** 照片要縮放成多大（比例不變）。 */
export function fitSize(w, h) {
  let k = Math.min(1, MAX_SIDE / Math.max(w, h));
  if (w * k < MIN_WIDTH) k = Math.min(MIN_WIDTH / w, MAX_SIDE / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** RGBA 轉灰階（每個點一個 0–255 的亮度）。 */
export function toGray(rgba) {
  const out = new Uint8ClampedArray(rgba.length / 4);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    out[j] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
  }
  return out;
}

/** 3×3 平均模糊：把相機的細小雜點抹平（邊緣用自己補）。 */
export function boxBlur3(gray, w, h) {
  const out = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy)) * w;
        for (let dx = -1; dx <= 1; dx++) sum += gray[yy + Math.min(w - 1, Math.max(0, x + dx))];
      }
      out[y * w + x] = Math.round(sum / 9);
    }
  }
  return out;
}

/**
 * 黑白化（Bradley 局部門檻）：每個點跟「附近一塊」的平均亮度比，暗 15% 以上算字（黑），其他算紙（白）。
 * 一邊亮一邊暗、有陰影的照片也能分得清楚。
 */
export function binarize(gray, w, h, { t = 0.15 } = {}) {
  const r = Math.max(8, Math.round(Math.min(w, h) / 24)); // 附近的範圍（半徑）
  const W = w + 1;
  const sum = new Uint32Array(W * (h + 1)); // 累加表：任何一塊的總和都能馬上算出來
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const out = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const area = (x1 - x0) * (y1 - y0);
      const total = sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0];
      out[y * w + x] = gray[y * w + x] * area < total * (1 - t) ? 0 : 255;
    }
  }
  return out;
}
