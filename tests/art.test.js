import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artKey, foodArt, ART_CATEGORIES } from '../js/art.js';
import { DEFAULT_PRESETS, CATEGORIES } from '../js/defaults.js';

test('每個常買品項都有自己的圖', () => {
  for (const p of DEFAULT_PRESETS) assert.equal(artKey(p.name, p.category), p.name);
});

test('圖都不重複：每種食材、每個分類的圖都長得不一樣', () => {
  const seen = new Map();
  const keys = [...DEFAULT_PRESETS.map((p) => [p.name, p.category]), ...CATEGORIES.map((c) => ['', c])];
  for (const [name, cat] of keys) {
    const svg = foodArt(name, cat);
    const who = name || `分類:${cat}`;
    assert.ok(!seen.has(svg), `${who} 跟 ${seen.get(svg)} 的圖一樣`);
    seen.set(svg, who);
  }
});

test('每個分類都有圖', () => {
  for (const c of CATEGORIES) assert.ok(ART_CATEGORIES.includes(c), c);
});

test('自己新增的食材：名字有包含常買品項就用那張，否則用分類的圖', () => {
  assert.equal(artKey('冷凍雞肉', '肉類'), '雞肉');
  assert.equal(artKey('鮭魚', '魚'), '魚');
  assert.equal(artKey('豆皮', '蛋奶豆製品'), '分類:蛋奶豆製品');
  assert.equal(artKey('青蔥', '蔬菜'), '蔥');
  assert.equal(artKey('海苔', '不存在的分類'), '分類:其他');
  assert.equal(artKey('', undefined), '分類:其他');
});

test('圖是 SVG，而且不會被螢幕閱讀器念出來', () => {
  const svg = foodArt('雞蛋', '蛋奶豆製品', 'art art-card');
  assert.match(svg, /^<svg class="art art-card" viewBox="0 0 64 64" aria-hidden="true"/);
  assert.match(svg, /<\/svg>$/);
});
