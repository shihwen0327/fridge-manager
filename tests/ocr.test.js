import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { fitSize, toGray, boxBlur3, binarize } from '../js/ocr-prep.js';

test('認字結果：日文字中間多出來的空格拿掉，連續空格變一個，空行拿掉', () => {
  const raw = '国 産 若 鶏 ム ネ 肉  2kg   ※798\n\n  ﾌﾟ ﾚ ｰ ﾝ ﾖｰｸﾞﾙﾄ 400g ※138 \n2 コ X 単 158\n';
  assert.equal(L.cleanOcrText(raw), '国産若鶏ムネ肉 2kg ※798\nﾌﾟﾚｰﾝﾖｰｸﾞﾙﾄ 400g ※138\n2 コ X 単 158');
});

test('認字結果整理後，可以直接用收據比對找到品項和件數', () => {
  const s = L.initialState();
  const r = L.parseReceipt(L.cleanOcrText('冷 凍 ほ う れ ん 草 ※316\n 2 コ X 単 158\nた ま ね ぎ ※198'), s.presets);
  assert.deepEqual(r.found.map((f) => [f.name, f.qty]), [['冷凍蔬菜', 2], ['洋蔥', 1]]);
});

test('認字把 @ 認成數字（@198 X 2 → 6198 X 2）時，還是當成件數行', () => {
  const s = L.initialState();
  const r = L.parseReceipt('*ｷﾞｭｳﾆｭｳ 1000ML 396\n6198 X 2\nキャベツ 158\n2026 x 99', s.presets);
  assert.deepEqual(r.found.map((f) => [f.name, f.qty]), [['牛奶', 2], ['高麗菜', 1]]);
});

test('照片尺寸：太大縮小（長邊最多 2400），太小放大（寬至少 1000），比例不變', () => {
  assert.deepEqual(fitSize(4032, 3024), { w: 2400, h: 1800 });
  assert.deepEqual(fitSize(3024, 4032), { w: 1800, h: 2400 });
  assert.deepEqual(fitSize(500, 1500), { w: 800, h: 2400 }); // 放大到 1000 會超過 2400，以長邊為準
  assert.deepEqual(fitSize(500, 600), { w: 1000, h: 1200 });
  assert.deepEqual(fitSize(1200, 1600), { w: 1200, h: 1600 });
});

test('照片轉灰階', () => {
  const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]);
  const g = toGray(rgba);
  assert.deepEqual([...g], [255, 0, 76]);
});

test('模糊一點去掉雜點：單一個亮點被周圍平均掉', () => {
  const w = 5, h = 5;
  const g = new Uint8ClampedArray(25).fill(100);
  g[12] = 190;
  const out = boxBlur3(g, w, h);
  assert.equal(out[12], 110);
  assert.equal(out[0], 100);
});

test('黑白化：一邊亮一邊暗的照片，字都變黑、紙都變白，雜點不會變成黑點', () => {
  const w = 200, h = 60;
  const g = new Uint8ClampedArray(w * h);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 30; // 固定的雜點
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const paper = 230 - x * 0.6; // 左邊 230、右邊 110（陰影）
      const ink = y >= 25 && y < 35 && x % 20 < 4; // 一排像字的小黑塊
      g[y * w + x] = (ink ? paper * 0.35 : paper) + rnd();
    }
  }
  const out = binarize(boxBlur3(g, w, h), w, h);
  const at = (x, y) => out[y * w + x];
  assert.equal(at(1, 30), 0, '亮的那邊的字是黑的');
  assert.equal(at(181, 30), 0, '暗的那邊的字也是黑的');
  let specks = 0;
  for (let y = 0; y < 20; y++) for (let x = 0; x < w; x++) if (at(x, y) === 0) specks++;
  assert.equal(specks, 0, '沒有字的地方全白（包括陰影那邊）');
});
