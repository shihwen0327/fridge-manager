// 拍收據：在手機上用 Tesseract.js（免費、開源）認字，照片不會上傳到任何地方。
// 程式和日文字庫放在 vendor/ 裡，第一次用時才下載（約 5MB），之後離線也能用（見 sw.js）。

import { fitSize, toGray, boxBlur3, binarize } from './ocr-prep.js';
import { cleanOcrText } from './logic.js';

const BASE = new URL('../vendor/tesseract-7.0.0/', import.meta.url).href;

// 這台手機支不支援 WebAssembly SIMD（比較快的版本）；跟 Tesseract.js 自己用的檢查一樣
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

let scriptLoad = null;
function loadTesseract() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (!scriptLoad) {
    scriptLoad = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `${BASE}tesseract.min.js`;
      s.onload = () => resolve(globalThis.Tesseract);
      s.onerror = () => { scriptLoad = null; s.remove(); reject(new Error('download')); };
      document.head.appendChild(s);
    });
  }
  return scriptLoad;
}

/** 讀照片並整理成好認的黑白圖（會照手機拍照的方向轉正）。 */
async function prepare(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const { w, h } = fitSize(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  const img = ctx.getImageData(0, 0, w, h);
  const g = binarize(boxBlur3(toGray(img.data), w, h), w, h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g[j];
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * 認一張收據照片，回傳整理過的文字。
 * onProgress({ step: 'load' | 'read', ratio })：下載／準備中、認字中，ratio 是 0–1。
 */
export async function readReceiptPhoto(file, onProgress = () => {}) {
  onProgress({ step: 'load', ratio: 0 });
  const [T, canvas] = await Promise.all([loadTesseract(), prepare(file)]);
  const simd = typeof WebAssembly === 'object' && WebAssembly.validate(SIMD_TEST);
  const worker = await T.createWorker('jpn', 1, { // 1 = 只用 LSTM（新的認字方式，比較準）
    workerPath: `${BASE}worker.min.js`,
    corePath: `${BASE}${simd ? 'tesseract-core-simd-lstm.js' : 'tesseract-core-lstm.js'}`,
    langPath: BASE,
    gzip: true,
    cacheMethod: 'none', // 由 sw.js 存，不另外存一份
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress({ step: 'read', ratio: m.progress || 0 });
      else onProgress({ step: 'load', ratio: m.progress || 0 });
    },
  });
  try {
    // 6 = 當成一整塊文字讀（收據就是一欄一行一行的字）；保留字和字之間的大空白
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(canvas);
    return cleanOcrText(data.text);
  } finally {
    worker.terminate(); // 用完就關，釋放手機記憶體
  }
}
