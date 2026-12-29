import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validGasUrl, aiReady, aiErrorMessage, sendSize } from '../js/ai.js';

test('AI 設定：只接受 GAS 的 /exec 網址', () => {
  assert.ok(validGasUrl('https://script.google.com/macros/s/AKfycbx_ab-12/exec'));
  assert.ok(validGasUrl('  https://script.google.com/macros/s/AKfycbx_ab-12/exec  '));
  assert.ok(!validGasUrl('https://script.google.com/macros/s/AKfycbx/dev'));
  assert.ok(!validGasUrl('http://script.google.com/macros/s/AKfycbx/exec'));
  assert.ok(!validGasUrl('https://evil.example.com/macros/s/x/exec'));
  assert.ok(!validGasUrl(''));
});

test('AI 設定：網址和密語都有才算設定好', () => {
  const url = 'https://script.google.com/macros/s/AKfycbx/exec';
  assert.ok(aiReady({ url, pass: 'p' }));
  assert.ok(!aiReady({ url, pass: '' }));
  assert.ok(!aiReady({ url: '', pass: 'p' }));
  assert.ok(!aiReady(null));
});

test('AI 錯誤訊息：每種錯誤都有中文說明，不認得的有預設', () => {
  for (const c of ['pass', 'not_setup', 'daily_limit', 'quota', 'not_free', 'no_model', 'key', 'region', 'empty', 'offline', 'timeout', 'network']) {
    assert.match(aiErrorMessage(c), /[\u4e00-\u9fff]/, c);
    assert.notEqual(aiErrorMessage(c), aiErrorMessage('???'), c);
  }
  assert.equal(aiErrorMessage('???'), 'AI 認字失敗');
});

test('送出的照片：長邊縮到 1600，小的不放大', () => {
  assert.deepEqual(sendSize(4032, 3024), { w: 1600, h: 1200 });
  assert.deepEqual(sendSize(3024, 4032), { w: 1200, h: 1600 });
  assert.deepEqual(sendSize(800, 600), { w: 800, h: 600 });
});
