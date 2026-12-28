import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/motion.js';

const EASE = 'cubic-bezier(.25,.8,.25,1)'; // 跟 css/style.css 的 --ease 一樣
const EASE_TAB = 'cubic-bezier(.45,.05,.25,1)'; // --ease-tab

test('曲線：從 0 開始、到 1 結束，中間一路往前不倒退', () => {
  for (const css of [EASE, EASE_TAB]) {
    const f = M.bezier(css);
    assert.equal(f(0), 0);
    assert.equal(f(1), 1);
    let prev = 0;
    for (let i = 1; i <= 100; i++) {
      const v = f(i / 100);
      assert.ok(v >= prev - 1e-9, `${css} 在 ${i}% 倒退`);
      prev = v;
    }
  }
});

test('曲線：不彈跳（不會超過終點）', () => {
  for (const css of [EASE, EASE_TAB]) {
    const f = M.bezier(css);
    for (let i = 0; i <= 200; i++) assert.ok(f(i / 200) <= 1 + 1e-9);
  }
});

test('曲線：--ease 一開始快、後面慢慢停（減速）', () => {
  const f = M.bezier(EASE);
  assert.ok(f(0.25) > 0.5, '前 1/4 時間就走超過一半');
});

test('曲線：看不懂的字串當成等速', () => {
  const f = M.bezier('ease');
  assert.equal(f(0.3), 0.3);
});

test('換分頁：往右邊的分頁，舊頁往左推出', () => {
  assert.equal(M.pushSign(0, 2), -1);
  assert.equal(M.pushSign(2, 1), 1);
});

test('面板：往下拖夠遠或甩得夠快才關', () => {
  assert.ok(M.shouldDismiss(150, 0));
  assert.ok(M.shouldDismiss(40, 1.2));
  assert.ok(!M.shouldDismiss(60, 0.2));
  assert.ok(!M.shouldDismiss(10, 2)); // 只是手抖
  assert.ok(Math.abs(M.rubberBand(1000)) < 120);
  assert.equal(M.rubberBand(-60), -40);
});

test('按鈕：快速點一下也會維持縮小一小段時間', () => {
  assert.equal(M.pressHold(1000, 1030), 90); // 只按 30ms → 再撐 90ms
  assert.equal(M.pressHold(1000, 1500), 0); // 按很久 → 放開就回來
});

test('按鈕：手指滑動太遠就當成捲動', () => {
  assert.ok(!M.movedTooFar(3, 4));
  assert.ok(M.movedTooFar(8, 8));
});
