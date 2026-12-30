// 食材的 Q 版二次元圖（自己畫的 SVG，免費、沒有版權問題、可以離線）。
// 常買品項各有一張；自己新增的食材先看名字裡有沒有包含常買品項的名字，再用分類的圖。

const O = '#4a3428'; // 描邊顏色（深咖啡，比純黑柔和）

/** 臉：大眼睛＋亮點＋腮紅＋小嘴巴。cx、cy 是兩眼中間，s 是大小。 */
function face(cx, cy, s = 1) {
  const e = (x) => `<ellipse cx="${x}" cy="${cy}" rx="${2.3 * s}" ry="${2.9 * s}" fill="#2b1d17"/>`
    + `<circle cx="${x + 0.8 * s}" cy="${cy - 1.1 * s}" r="${0.9 * s}" fill="#fff"/>`;
  const b = (x) => `<ellipse cx="${x}" cy="${cy + 3.6 * s}" rx="${2.6 * s}" ry="${1.5 * s}" fill="#ff8fa3" opacity=".75"/>`;
  return `<g>${e(cx - 6 * s)}${e(cx + 6 * s)}${b(cx - 10 * s)}${b(cx + 10 * s)}`
    + `<path d="M${cx - 2.2 * s} ${cy + 2.6 * s}q${2.2 * s} ${2.4 * s} ${4.4 * s} 0" fill="none" stroke="${O}" stroke-width="${1.6 * s}" stroke-linecap="round"/></g>`;
}

const line = (body) => `<g stroke="${O}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}</g>`;
const snow = (x, y) => `<g stroke="#fff" stroke-width="1.6" stroke-linecap="round"><path d="M${x} ${y - 5}v10M${x - 4.3} ${y - 2.5}l8.6 5M${x - 4.3} ${y + 2.5}l8.6 -5"/></g>`;

const DRAW = {
  雞肉: () => line(`<path d="M40 40l9 9" stroke-width="7" stroke="${O}"/><path d="M40 40l9 9" stroke-width="3.6" stroke="#fffaf0"/>`
    + `<circle cx="52" cy="47" r="4" fill="#fffaf0"/><circle cx="47" cy="52" r="4" fill="#fffaf0"/>`
    + `<ellipse cx="28" cy="28" rx="19" ry="17" fill="#f2b366" transform="rotate(-35 28 28)"/>`
    + `<path d="M18 18q4-4 9-4" fill="none" stroke="#fff" stroke-width="2.4" opacity=".7"/>`) + face(28, 29),
  豬肉: () => line(`<rect x="9" y="18" width="46" height="30" rx="11" fill="#ffb7bd"/>`
    + `<path d="M14 27q9-5 18 0t18 0M16 39q8-4 16 0t16 0" fill="none" stroke="#fff" stroke-width="3"/>`) + face(32, 33),
  牛肉: () => line(`<path d="M10 30q0-14 18-15q18-2 25 9q6 12-6 20q-12 7-26 3q-11-4-11-17z" fill="#e05a52"/>`
    + `<path d="M20 22q4 3 2 7M40 20q-3 4 1 7M46 36q-4 1-5 5" fill="none" stroke="#ffd9d0" stroke-width="2"/>`) + face(31, 31),
  魚: () => line(`<path d="M46 32l13-11v22z" fill="#5fb1e6"/><ellipse cx="29" cy="32" rx="21" ry="13" fill="#86c9f2"/>`
    + `<path d="M26 20q6-6 12 0" fill="#5fb1e6"/><path d="M40 27q3 5 0 10" fill="none"/>`) + face(24, 31, 0.9),
  雞蛋: () => line(`<path d="M32 8c11 0 19 16 19 29s-8 20-19 20s-19-7-19-20s8-29 19-29z" fill="#fffaf0"/>`
    + `<path d="M22 22q3-7 8-9" fill="none" stroke="#fff" stroke-width="3"/>`) + face(32, 38),
  牛奶: () => line(`<path d="M18 22l14-12l14 12z" fill="#dcecff"/><rect x="18" y="22" width="28" height="34" rx="3" fill="#fff"/>`
    + `<rect x="18" y="47" width="28" height="9" fill="#6aa9ff"/><path d="M27 16h10" fill="none"/>`) + face(32, 34, 0.85),
  豆腐: () => line(`<path d="M12 26l8-8h32l-8 8z" fill="#fff"/><path d="M44 26l8-8v26l-8 8z" fill="#efe9d8"/>`
    + `<rect x="12" y="26" width="32" height="26" rx="2" fill="#fffdf3"/>`) + face(28, 37, 0.85),
  葉菜: () => line(`<path d="M32 56c-10-8-20-22-14-38c8 2 14 14 14 38z" fill="#6cc46a"/>`
    + `<path d="M32 56c10-8 20-22 14-38c-8 2-14 14-14 38z" fill="#58b456"/>`
    + `<path d="M32 56c-6-14-6-30 0-44c6 14 6 30 0 44z" fill="#86d97f"/>`
    + `<path d="M28 56h8" stroke-width="4" stroke="#f4f7e8"/>`) + face(32, 36, 0.75),
  菇類: () => line(`<rect x="24" y="30" width="16" height="24" rx="7" fill="#fff3dc"/>`
    + `<path d="M8 32q2-22 24-22t24 22z" fill="#c9845a"/>`
    + `<circle cx="22" cy="21" r="3" fill="#fff" stroke="none"/><circle cx="38" cy="17" r="2.4" fill="#fff" stroke="none"/><circle cx="45" cy="25" r="2" fill="#fff" stroke="none"/>`) + face(32, 41, 0.7),
  高麗菜: () => line(`<circle cx="32" cy="34" r="22" fill="#bfe58f"/><path d="M32 12q-8 12 0 22q8 10 0 22M14 26q10 2 18 8q8 6 18 6M14 44q10-4 18-10" fill="none" stroke="#8fc45f" stroke-width="2"/>`
    + `<circle cx="32" cy="34" r="22" fill="none"/>`) + face(32, 36),
  紅蘿蔔: () => line(`<path d="M30 14q-6-8-10-6q2 6 8 8M34 14q2-9 8-9q0 7-6 10M32 14v-6" fill="#6cc46a"/>`
    + `<path d="M20 16h24q2 0 1 3l-11 38q-2 4-4 0l-11-38q-1-3 1-3z" fill="#ff9a3d"/>`
    + `<path d="M24 30h5M36 40h5M27 48h4" fill="none" stroke="#e67a22"/>`) + face(32, 25, 0.8),
  洋蔥: () => line(`<path d="M32 6q2 6 4 9q16 8 16 25q0 16-20 16t-20-16q0-17 16-25q2-3 4-9z" fill="#ecb46e"/>`
    + `<path d="M32 16q-8 12-8 22t8 18M32 16q8 12 8 22t-8 18" fill="none" stroke="#c98a45" stroke-width="1.6"/><path d="M28 56q4 4 8 0" fill="none"/>`) + face(32, 36),
  馬鈴薯: () => line(`<path d="M12 34q-2-16 16-20q20-4 25 10q5 16-10 22q-16 6-25-2q-5-4-6-10z" fill="#d9b27c"/>`
    + `<circle cx="20" cy="26" r="1.4" fill="${O}" stroke="none"/><circle cx="46" cy="24" r="1.4" fill="${O}" stroke="none"/><circle cx="44" cy="44" r="1.4" fill="${O}" stroke="none"/>`) + face(31, 33),
  冷凍蔬菜: () => line(`<path d="M14 14h36l-2 6l2 6v26q0 4-4 4h-28q-4 0-4-4v-26l2-6z" fill="#a8d8f7"/>`
    + `<circle cx="22" cy="48" r="3.4" fill="#7dd36f"/><circle cx="30" cy="51" r="3.4" fill="#7dd36f"/><circle cx="42" cy="49" r="3.4" fill="#ffd34d"/>`)
    + snow(41, 22) + face(30, 34, 0.8),
  冷凍肉: () => line(`<rect x="10" y="12" width="44" height="42" rx="10" fill="#cdeeff"/>`
    + `<rect x="17" y="24" width="30" height="20" rx="7" fill="#ffb7bd"/><path d="M14 16q8-3 14 0" fill="none" stroke="#fff" stroke-width="3"/>`)
    + snow(47, 19) + face(32, 33, 0.8),
};

// 分類的圖：自己新增的食材用這些
const CATEGORY = {
  肉類: () => line(`<path d="M10 44l44-24" stroke-width="8" stroke="${O}"/><path d="M10 44l44-24" stroke-width="4.4" stroke="#fffaf0"/>`
    + `<circle cx="8" cy="42" r="4" fill="#fffaf0"/><circle cx="11" cy="48" r="4" fill="#fffaf0"/><circle cx="56" cy="17" r="4" fill="#fffaf0"/><circle cx="53" cy="23" r="4" fill="#fffaf0"/>`
    + `<ellipse cx="32" cy="32" rx="17" ry="14" fill="#c9733f" transform="rotate(-28 32 32)"/>`) + face(32, 32, 0.85),
  魚: DRAW['魚'],
  蛋奶豆製品: DRAW['牛奶'],
  蔬菜: () => line(`<path d="M28 56l2-18h4l2 18z" fill="#a6d98a"/>`
    + `<path d="M16 34q-6-12 6-16q2-10 12-8q10-4 14 6q10 2 6 14q-2 6-10 6h-22q-6 0-6-2z" fill="#5fb85a"/>`) + face(33, 26, 0.75),
  // 水果：紅蘋果＋葉子
  水果: () => line(`<path d="M32 16q-2-8 3-11" fill="none"/><path d="M34 13q8-8 15-3q-6 8-15 3z" fill="#6cc46a"/>`
    + `<path d="M32 18q-8-6-16-1q-8 6-6 19q3 16 14 19q4 1 8-1q4 2 8 1q11-3 14-19q2-13-6-19q-8-5-16 1z" fill="#ef5b5b"/>`
    + `<path d="M18 26q2-4 6-5" fill="none" stroke="#fff" stroke-width="2.4" opacity=".8"/>`) + face(32, 36, 0.8),
  // 主食：一碗白飯
  主食: () => line(`<path d="M12 30q0-16 20-16t20 16z" fill="#fffaf0"/>`
    + `<path d="M8 30h48q-2 20-24 24q-22-4-24-24z" fill="#7fb6e8"/><path d="M22 54h20l-2 4h-16z" fill="#5d97cf"/>`
    + `<path d="M20 20l2-1M30 17l2 1M40 20l2-1" fill="none" stroke="#e8dcc0"/>`) + face(32, 40, 0.75),
  // 甜點：焦糖布丁
  甜點: () => line(`<ellipse cx="32" cy="54" rx="24" ry="5" fill="#fff"/>`
    + `<path d="M18 52l4-30h20l4 30z" fill="#ffd66b"/><path d="M22 22h20l1 6q-4 4-6 0q-4 5-8 0q-3 4-6 0z" fill="#a8582a"/>`
    + `<path d="M24 32v12" fill="none" stroke="#fff" stroke-width="2.4" opacity=".7"/>`) + face(32, 40, 0.75),
  冷凍食品: DRAW['冷凍蔬菜'],
  其他: () => line(`<rect x="16" y="10" width="32" height="9" rx="3" fill="#ffcf5a"/><path d="M18 19h28v31q0 6-6 6h-16q-6 0-6-6z" fill="#fff1d6"/>`
    + `<rect x="18" y="30" width="28" height="12" fill="#ffe2a3"/>`) + face(32, 36, 0.8),
};

const NAMES = Object.keys(DRAW).sort((a, b) => b.length - a.length); // 長的名字先比（「冷凍肉」比「肉」優先）

/** 這個食材用哪一張圖（回傳圖的名字）。 */
export function artKey(name, category) {
  const n = String(name || '').trim();
  if (DRAW[n]) return n;
  const hit = NAMES.find((k) => n.includes(k));
  if (hit) return hit;
  if (CATEGORY[category]) return `分類:${category}`;
  return '分類:其他';
}

/** 食材的 Q 版圖（SVG 字串）。 */
export function foodArt(name, category, cls = 'art') {
  const key = artKey(name, category);
  const draw = key.startsWith('分類:') ? CATEGORY[key.slice(3)] : DRAW[key];
  return `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${draw()}</svg>`;
}

export const ART_NAMES = Object.keys(DRAW);
export const ART_CATEGORIES = Object.keys(CATEGORY);
