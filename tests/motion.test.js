import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/motion.js';

test('彈簧：最後都會停在目標', () => {
  for (const [name, p] of Object.entries(M.SPRINGS)) {
    const c = M.springCurve(p);
    assert.equal(c.points.at(-1), 1, name);
    assert.ok(c.duration > 50 && c.duration < 1500, `${name} 時間 ${c.duration}ms`);
  }
});

test('彈簧：bouncy 有回彈（晃一下），smooth 幾乎沒有', () => {
  const b = M.springCurve(M.SPRINGS.bouncy);
  const s = M.springCurve(M.SPRINGS.smooth);
  assert.ok(b.overshoot > 0.05 && b.overshoot < 0.25, `bouncy 回彈 ${b.overshoot}`);
  assert.ok(s.overshoot < 0.02, `smooth 回彈 ${s.overshoot}`);
});

test('彈簧：卡頓很久也不會亂跳', () => {
  const s = M.stepSpring({ x: 0, v: 0 }, 100, 5, M.SPRINGS.follow);
  assert.ok(Number.isFinite(s.x) && s.x > 0 && s.x < 130);
});

test('CSS 曲線格式正確', () => {
  const css = M.cssLinear(M.springCurve(M.SPRINGS.snappy).points);
  assert.match(css, /^linear\(0, [\d., ]+, 1\)$/);
});

test('分頁列：手指位置對到第幾格', () => {
  assert.equal(M.indexAt(10, 4, 86, 3), 0);
  assert.equal(M.indexAt(100, 4, 86, 3), 1);
  assert.equal(M.indexAt(500, 4, 86, 3), 2);
  assert.equal(M.indexAt(-50, 4, 86, 3), 0);
});

test('面板：往下拖夠遠或甩得夠快才關', () => {
  assert.ok(M.shouldDismiss(150, 0));
  assert.ok(M.shouldDismiss(40, 1.2));
  assert.ok(!M.shouldDismiss(60, 0.2));
  assert.ok(!M.shouldDismiss(10, 2)); // 只是手抖
  assert.ok(Math.abs(M.rubberBand(1000)) < 120);
  assert.equal(M.rubberBand(-60), -40);
});

test('分頁鏡片：落定時只輕輕晃一下（不超過 6%）', () => {
  const c = M.springCurve(M.SPRINGS.lens);
  assert.ok(c.overshoot > 0.01 && c.overshoot < 0.06, `lens 回彈 ${c.overshoot}`);
});
