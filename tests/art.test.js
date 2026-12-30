import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artKey, foodArt, ART_CATEGORIES } from '../js/art.js';
import { DEFAULT_PRESETS, CATEGORIES } from '../js/defaults.js';

test('原本的常買品項有自己的圖，新的至少有分類的圖（不是「其他」）', () => {
  for (const p of DEFAULT_PRESETS.slice(0, 15)) assert.equal(artKey(p.name, p.category), p.name);
  for (const p of DEFAULT_PRESETS) assert.notEqual(artKey(p.name, p.category), '分類:其他', p.name);
});

test('每個分類都有圖', () => {
  for (const c of CATEGORIES) assert.ok(ART_CATEGORIES.includes(c), c);
});

test('自己新增的食材：名字有包含常買品項就用那張，否則用分類的圖', () => {
  assert.equal(artKey('冷凍雞肉', '肉類'), '雞肉');
  assert.equal(artKey('鮭魚', '魚'), '魚');
  assert.equal(artKey('優格', '蛋奶豆製品'), '分類:蛋奶豆製品');
  assert.equal(artKey('起司', '不存在的分類'), '分類:其他');
  assert.equal(artKey('', undefined), '分類:其他');
});

test('圖是 SVG，而且不會被螢幕閱讀器念出來', () => {
  const svg = foodArt('雞蛋', '蛋奶豆製品', 'art art-card');
  assert.match(svg, /^<svg class="art art-card" viewBox="0 0 64 64" aria-hidden="true"/);
  assert.match(svg, /<\/svg>$/);
});
