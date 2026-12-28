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

test('交叉淡化：新舊錯開，不會兩份都半透明疊在一起', () => {
  assert.equal(M.fadeOutAt(0), 1);
  assert.equal(M.fadeOutAt(0.4), 0);
  assert.equal(M.fadeInAt(0.3), 0);
  assert.equal(M.fadeInAt(1), 1);
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    // 兩份都還很明顯（> 0.3）的時間點不應該存在
    assert.ok(!(M.fadeOutAt(t) > 0.3 && M.fadeInAt(t) > 0.3), `t=${t} 新舊重疊`);
  }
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
