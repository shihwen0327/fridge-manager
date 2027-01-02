// 食材的 Q 版二次元圖（自己畫的 SVG，免費、沒有版權問題、可以離線）。
// 常買品項各有一張；自己新增的食材先看名字裡有沒有包含常買品項的名字，再用分類的圖。

import { SUPPLY_CATEGORY } from './defaults.js';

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
  // ---- 第 2 版加的食材 ----
  絞肉: () => line(`<rect x="8" y="40" width="48" height="12" rx="4" fill="#cfe3f0"/><path d="M13 42q0-16 19-17q19 1 19 17z" fill="#f28b8b"/>`
    + `<circle cx="22" cy="35" r="1.6" fill="#ffd0d0" stroke="none"/><circle cx="42" cy="34" r="1.6" fill="#ffd0d0" stroke="none"/><circle cx="34" cy="29" r="1.6" fill="#ffd0d0" stroke="none"/>`) + face(32, 36, 0.7),
  培根: () => line(`<path d="M6 20q9-8 17 0t17 0t18 0v20q-9-8-18 0t-17 0t-17 0z" fill="#e8736b"/>`
    + `<path d="M6 27q9-8 17 0t17 0t18 0" fill="none" stroke="#fff3e6" stroke-width="3"/>`) + face(32, 33, 0.7),
  火腿: () => line(`<circle cx="32" cy="32" r="23" fill="#ff9fb2"/><circle cx="32" cy="32" r="17" fill="#ffc9d3" stroke="none"/>`) + face(32, 32, 0.85),
  香腸: () => line(`<rect x="7" y="24" width="50" height="18" rx="9" fill="#c8643b" transform="rotate(-18 32 33)"/>`
    + `<path d="M16 32q10-5 22-8" fill="none" stroke="#f3a77f" stroke-width="2.4" transform="rotate(-6 32 33)"/>`) + face(32, 34, 0.7),
  蝦: () => line(`<path d="M42 10q16 10 8 30q-8 16-26 14q-11-2-13-11q11 4 21-2q11-8 6-23z" fill="#ff8a5c"/>`
    + `<path d="M12 44l-8-7l1 12z" fill="#ff6b3d"/><path d="M30 44q4-4 3-9M40 38q4-5 3-11" fill="none" stroke="#e5603a"/>`) + face(40, 26, 0.55),
  魚板: () => line(`<rect x="8" y="44" width="48" height="9" rx="2" fill="#d9a46c"/><path d="M11 44q0-27 21-27t21 27z" fill="#ff8fa3"/>`
    + `<path d="M16 44q0-21 16-21t16 21z" fill="#fff" stroke="none"/>`) + face(32, 36, 0.7),
  優格: () => line(`<path d="M16 22h32l-4 32h-24z" fill="#fff"/><rect x="12" y="15" width="40" height="8" rx="3" fill="#8fd0ff"/>`
    + `<circle cx="32" cy="46" r="4" fill="#ff8fb1" stroke="none"/>`) + face(32, 34, 0.7),
  起司: () => line(`<path d="M8 40l38-22l10 7v15z" fill="#ffe066"/><path d="M8 40h48v12h-48z" fill="#f5c22e"/>`
    + `<circle cx="18" cy="46" r="2.6" fill="#d9a514"/><circle cx="46" cy="47" r="2" fill="#d9a514"/><circle cx="40" cy="30" r="2.4" fill="#e8b830"/>`) + face(32, 45, 0.55),
  奶油: () => line(`<rect x="6" y="42" width="52" height="10" rx="5" fill="#dfe9f5"/><path d="M14 42v-16l8-6h28v22z" fill="#fff3b0"/>`
    + `<path d="M14 26h28l8-6M42 26v16" fill="none"/>`) + face(28, 34, 0.6),
  納豆: () => line(`<path d="M10 22l4-9h36l4 9z" fill="#f1f1f1"/><rect x="10" y="22" width="44" height="30" rx="3" fill="#fff"/>`
    + `<ellipse cx="20" cy="28" rx="3.4" ry="2.6" fill="#c49a4a"/><ellipse cx="28" cy="27" rx="3.4" ry="2.6" fill="#c49a4a"/><ellipse cx="36" cy="28" rx="3.4" ry="2.6" fill="#c49a4a"/><ellipse cx="44" cy="27" rx="3.4" ry="2.6" fill="#c49a4a"/>`) + face(32, 40, 0.7),
  油豆腐: () => line(`<path d="M12 26l8-8h32l-8 8z" fill="#f2c063"/><path d="M44 26l8-8v26l-8 8z" fill="#c9852a"/><rect x="12" y="26" width="32" height="26" fill="#e8a840"/>`) + face(28, 38, 0.7),
  豆漿: () => line(`<path d="M20 20l12-10l12 10z" fill="#e8f5c8"/><rect x="20" y="20" width="24" height="36" rx="2" fill="#fffbe8"/>`
    + `<ellipse cx="32" cy="48" rx="6" ry="4" fill="#c9d97a"/>`) + face(32, 33, 0.7),
  番茄: () => line(`<circle cx="32" cy="36" r="20" fill="#ff5a4a"/><path d="M32 19l4-7l2 7l7-1l-5 5l-8 1l-8-1l-5-5l7 1l2-7z" fill="#4caf50"/>`) + face(32, 38, 0.8),
  小黃瓜: () => line(`<rect x="5" y="24" width="54" height="16" rx="8" fill="#5cb85c" transform="rotate(-25 32 32)"/>`
    + `<circle cx="18" cy="40" r="1.4" fill="#a6e3a1" stroke="none"/><circle cx="46" cy="25" r="1.4" fill="#a6e3a1" stroke="none"/><circle cx="40" cy="32" r="1.4" fill="#a6e3a1" stroke="none"/>`) + face(30, 32, 0.6),
  青椒: () => line(`<path d="M30 20q0-8 6-10" fill="none" stroke-width="3"/><path d="M17 22q-6 20 4 30q11 6 22 0q10-10 4-30q-15-6-30 0z" fill="#3fae49"/>`) + face(32, 36, 0.75),
  茄子: () => line(`<path d="M40 14q12 4 10 18q-2 18-18 22q-14 2-18-8q-2-10 10-16q12-6 16-16z" fill="#7b4fa0"/><path d="M37 11q7-1 9 6q-6 3-11-2z" fill="#4caf50"/>`) + face(30, 38, 0.7),
  白蘿蔔: () => line(`<path d="M28 18q-6-11-13-9q4 7 11 9M36 18q6-11 13-9q-4 7-11 9M32 18v-12" fill="#6cc46a"/><path d="M23 18h18v26q0 12-9 14q-9-2-9-14z" fill="#fff"/>`) + face(32, 31, 0.7),
  蔥: () => line(`<path d="M25 36q-5-18-1-30h5l1 30zM35 36q1-18 7-30h4q-3 16-5 30z" fill="#58b85a"/><rect x="24" y="34" width="16" height="22" rx="5" fill="#fff"/>`) + face(32, 45, 0.55),
  豆芽菜: () => line(`<path d="M20 56q-2-20 6-32M32 58q0-22 0-34M44 56q2-20-6-32" fill="none" stroke="#efe9cf" stroke-width="5"/>`
    + `<ellipse cx="26" cy="22" rx="4" ry="3" fill="#f5d76e"/><circle cx="32" cy="20" r="7" fill="#f5d76e"/><ellipse cx="38" cy="22" rx="4" ry="3" fill="#f5d76e"/>`) + face(32, 20, 0.45),
  綠花椰: () => line(`<path d="M26 56l2-18h8l2 18z" fill="#a6d98a"/><circle cx="21" cy="32" r="10" fill="#3e9b48"/><circle cx="43" cy="32" r="10" fill="#3e9b48"/><circle cx="32" cy="23" r="13" fill="#46a851"/>`) + face(32, 28, 0.7),
  南瓜: () => line(`<path d="M30 20q0-7 5-9" fill="none" stroke-width="3"/><path d="M9 37q0-17 23-17t23 17q0 18-23 18t-23-18z" fill="#f0a030"/>`
    + `<path d="M20 23q-6 14 0 30M44 23q6 14 0 30" fill="none" stroke="#c97a14"/>`) + face(32, 37, 0.75),
  薑: () => line(`<path d="M9 40q0-10 10-10q2-8 10-6q6-6 12 0q10 0 11 10q4 10-6 14h-31q-8-2-6-8z" fill="#e0c07a"/>`) + face(32, 41, 0.7),
  大蒜: () => line(`<path d="M32 10q2 6 6 10q14 6 14 20q0 14-20 14t-20-14q0-14 14-20q4-4 6-10z" fill="#fbf6ee"/>`
    + `<path d="M32 21q-9 10 0 33M32 21q9 10 0 33" fill="none" stroke="#e0d2bc"/>`) + face(32, 41, 0.65),
  香蕉: () => line(`<path d="M12 20l-3-7l6 2z" fill="#7a5a2c"/><path d="M12 20q4 28 32 30q10 0 14-7q-24 2-34-25z" fill="#ffd93b"/>`) + face(38, 40, 0.6),
  蘋果: () => line(`<path d="M32 16q-2-8 3-11" fill="none"/><path d="M34 13q8-8 15-3q-6 8-15 3z" fill="#6cc46a"/>`
    + `<path d="M32 18q-8-6-16-1q-8 6-6 19q3 16 14 19q4 1 8-1q4 2 8 1q11-3 14-19q2-13-6-19q-8-5-16 1z" fill="#ef5b5b"/>`
    + `<path d="M18 26q2-4 6-5" fill="none" stroke="#fff" stroke-width="2.4" opacity=".8"/>`) + face(32, 36, 0.8),
  橘子: () => line(`<circle cx="32" cy="37" r="20" fill="#ff9f1c"/><path d="M32 17q6-9 15-6q-5 8-15 6z" fill="#6cc46a"/>`
    + `<circle cx="32" cy="18" r="1.6" fill="#c46f00" stroke="none"/>`) + face(32, 39, 0.8),
  草莓: () => line(`<path d="M13 24q19-8 38 0q2 18-19 32q-21-14-19-32z" fill="#ff4d6d"/><path d="M18 24q6-8 14-4q8-4 14 4q-14 4-28 0z" fill="#4caf50"/>`
    + `<circle cx="20" cy="32" r="1.2" fill="#ffe08a" stroke="none"/><circle cx="44" cy="32" r="1.2" fill="#ffe08a" stroke="none"/><circle cx="32" cy="48" r="1.2" fill="#ffe08a" stroke="none"/>`) + face(32, 35, 0.7),
  米: () => line(`<path d="M16 18q16-6 32 0l4 32q-20 8-40 0z" fill="#f7f1e1"/><path d="M16 18q2-6 8-6h16q6 0 8 6" fill="#e7dcc0"/>`
    + `<rect x="21" y="38" width="22" height="9" rx="2" fill="#7fc8f8"/>`) + face(32, 28, 0.65),
  吐司: () => line(`<path d="M14 26q-7-15 8-16h20q15 1 8 16v26h-36z" fill="#d99a4e"/><path d="M18 27q-4-12 6-13h16q10 1 6 13v22h-28z" fill="#fff2d6" stroke="none"/>`) + face(32, 35, 0.75),
  烏龍麵: () => line(`<path d="M14 30q4-9 8 0t8 0t8 0t8 0t5 0" fill="none" stroke="#fffaf0" stroke-width="5"/><path d="M8 30h48q-2 20-24 24q-22-4-24-24z" fill="#c0392b"/>`
    + `<path d="M22 54h20l-2 4h-16z" fill="#8e2a1f"/>`) + face(32, 40, 0.7),
  麵條: () => line(`<path d="M22 8h20l-3 48h-14z" fill="#ffe08a"/><path d="M27 8l1 48M32 8v48M37 8l-1 48" fill="none" stroke="#e8c45a" stroke-width="1.4"/>`
    + `<rect x="20" y="26" width="24" height="8" rx="2" fill="#e74c3c"/>`) + face(32, 44, 0.5),
  冷凍餃子: () => line(`<path d="M8 42q4-24 24-24t24 24z" fill="#f6e2b8"/><path d="M14 31q3 4 6 0q3 4 6 0q3 4 6 0q3 4 6 0q3 4 6 0q3 4 6 0" fill="none"/>`
    + `<circle cx="51" cy="13" r="8" fill="#7cc4f5"/>`) + snow(51, 13) + face(32, 36, 0.7),
  冷凍烏龍麵: () => line(`<rect x="10" y="12" width="44" height="42" rx="6" fill="#d8d0ff"/><path d="M15 42q4-7 8 0t8 0t9 0t9 0" fill="none" stroke="#fff" stroke-width="5"/>`)
    + snow(46, 20) + face(28, 26, 0.7),
  冷凍炸物: () => line(`<path d="M8 46q-2-12 10-12q10 0 10 10q0 8-10 8q-8 0-10-6z" fill="#d9902f"/><path d="M36 46q-2-12 10-12q12 0 10 10q-2 8-10 8q-8 0-10-6z" fill="#d9902f"/>`
    + `<path d="M18 32q-2-14 14-14q16 0 14 14q-2 10-14 10t-14-10z" fill="#e8a83f"/><circle cx="52" cy="14" r="8" fill="#7cc4f5"/>`) + snow(52, 14) + face(32, 29, 0.65),
  布丁: () => line(`<ellipse cx="32" cy="54" rx="24" ry="5" fill="#fff"/>`
    + `<path d="M18 52l4-30h20l4 30z" fill="#ffd66b"/><path d="M22 22h20l1 6q-4 4-6 0q-4 5-8 0q-3 4-6 0z" fill="#a8582a"/>`
    + `<path d="M24 32v12" fill="none" stroke="#fff" stroke-width="2.4" opacity=".7"/>`) + face(32, 40, 0.75),
  蛋糕: () => line(`<path d="M10 30l34-14l10 10v26h-44z" fill="#fff6ea"/><path d="M10 34h44v6h-44z" fill="#ffb3c6"/>`
    + `<path d="M40 16q4-7 8 0q0 6-4 8q-4-2-4-8z" fill="#ff4d6d"/>`) + face(30, 46, 0.6),
  果凍: () => line(`<path d="M16 24h32l-4 28h-24z" fill="#b388ff"/><ellipse cx="32" cy="24" rx="16" ry="4" fill="#d1b3ff"/>`
    + `<path d="M22 30v14" fill="none" stroke="#fff" stroke-width="2.4" opacity=".6"/>`) + face(32, 38, 0.7),
  冰淇淋: () => line(`<path d="M21 32l11 26l11-26z" fill="#e3a857"/><path d="M24 36l10 10M30 34l10 10M38 34l-12 12" fill="none" stroke="#c4893c" stroke-width="1.4"/>`
    + `<circle cx="32" cy="24" r="14" fill="#ffd1e3"/>`) + face(32, 24, 0.7),
  零食: () => line(`<path d="M16 10h32l-3 6l3 6v28l-3 6h-26l-3-6v-28l3-6z" fill="#ff6b6b"/><ellipse cx="32" cy="42" rx="10" ry="6" fill="#ffd54a"/>`) + face(32, 27, 0.65),
  和菓子: () => line(`<path d="M32 4v56" stroke-width="3" stroke="#c49a6c"/><circle cx="32" cy="15" r="9" fill="#ffb3c6"/><circle cx="32" cy="31" r="9" fill="#fff"/><circle cx="32" cy="47" r="9" fill="#9ed58a"/>`) + face(32, 31, 0.5),
};

// 分類的圖：自己新增的食材用這些
const CATEGORY = {
  肉類: () => line(`<path d="M10 44l44-24" stroke-width="8" stroke="${O}"/><path d="M10 44l44-24" stroke-width="4.4" stroke="#fffaf0"/>`
    + `<circle cx="8" cy="42" r="4" fill="#fffaf0"/><circle cx="11" cy="48" r="4" fill="#fffaf0"/><circle cx="56" cy="17" r="4" fill="#fffaf0"/><circle cx="53" cy="23" r="4" fill="#fffaf0"/>`
    + `<ellipse cx="32" cy="32" rx="17" ry="14" fill="#c9733f" transform="rotate(-28 32 32)"/>`) + face(32, 32, 0.85),
  // 魚：鮭魚切片
  魚: () => line(`<path d="M10 40q2-22 24-24q18 0 22 14q-6 18-26 20q-16 0-20-10z" fill="#ff9a76"/>`
    + `<path d="M18 36q10-8 22-6M20 44q12-6 26-6" fill="none" stroke="#fff3e6" stroke-width="2.4"/>`) + face(32, 30, 0.7),
  // 蛋奶豆製品：一杯牛奶＋蛋
  蛋奶豆製品: () => line(`<path d="M14 16h22l-3 38h-16z" fill="#fff"/><path d="M15 24h20" fill="none" stroke="#dcecff" stroke-width="2"/>`
    + `<ellipse cx="46" cy="44" rx="9" ry="11" fill="#fff4e0"/>`) + face(25, 36, 0.6),
  // 蔬菜：一籃菜（紅蘿蔔、葉子、番茄）
  蔬菜: () => line(`<path d="M24 26q-4-14 2-20q4 8 2 20z" fill="#6cc46a"/><path d="M36 28l6-18l4 2l-4 18z" fill="#ff8a3d"/><circle cx="18" cy="26" r="7" fill="#ff5a4a"/>`
    + `<path d="M8 28h48l-6 26h-36z" fill="#d9a46c"/><path d="M12 38h40M14 46h36" fill="none" stroke="#b9824c"/>`) + face(32, 40, 0.6),
  // 水果：一串葡萄
  水果: () => line(`<path d="M32 12q2-6 8-7" fill="none" stroke-width="2.4"/><path d="M34 12q8-6 14 0q-7 5-14 0z" fill="#6cc46a"/>`
    + `<circle cx="24" cy="22" r="7" fill="#8e5cc4"/><circle cx="38" cy="22" r="7" fill="#8e5cc4"/><circle cx="31" cy="33" r="7" fill="#9b6ad0"/>`
    + `<circle cx="20" cy="34" r="7" fill="#8e5cc4"/><circle cx="42" cy="34" r="7" fill="#8e5cc4"/><circle cx="26" cy="45" r="7" fill="#9b6ad0"/><circle cx="38" cy="45" r="7" fill="#9b6ad0"/><circle cx="32" cy="55" r="6" fill="#8e5cc4"/>`) + face(31, 34, 0.55),
  // 主食：一碗白飯
  主食: () => line(`<path d="M12 30q0-16 20-16t20 16z" fill="#fffaf0"/>`
    + `<path d="M8 30h48q-2 20-24 24q-22-4-24-24z" fill="#7fb6e8"/><path d="M22 54h20l-2 4h-16z" fill="#5d97cf"/>`
    + `<path d="M20 20l2-1M30 17l2 1M40 20l2-1" fill="none" stroke="#e8dcc0"/>`) + face(32, 40, 0.75),
  // 甜點：甜甜圈
  甜點: () => line(`<circle cx="32" cy="34" r="22" fill="#e8b06a"/><path d="M12 30q4-16 20-16t20 16q-4 6-10 2q-6 6-10 0q-6 6-10 0q-6 4-10-2z" fill="#ff9ec4"/>`
    + `<circle cx="32" cy="34" r="6" fill="#fff" stroke-width="2"/>`
    + `<path d="M22 22l3 1M40 20l2 2M30 18l-1 2" fill="none" stroke="#fff" stroke-width="2"/>`) + face(32, 46, 0.5),
  // 冷凍食品：冰塊
  冷凍食品: () => line(`<path d="M12 24l20-10l20 10v22l-20 10l-20-10z" fill="#cdeeff"/><path d="M12 24l20 10l20-10M32 34v22" fill="none" stroke="#9fd3f5"/>`)
    + snow(42, 22) + face(22, 40, 0.55),
  其他: () => line(`<rect x="16" y="10" width="32" height="9" rx="3" fill="#ffcf5a"/><path d="M18 19h28v31q0 6-6 6h-16q-6 0-6-6z" fill="#fff1d6"/>`
    + `<rect x="18" y="30" width="28" height="12" fill="#ffe2a3"/>`) + face(32, 36, 0.8),
};

// 日用品（分類是「日用品」時才用，不會跟食材的名字搞混）
const SUPPLY = {
  洗髮乳: () => line(`<path d="M30 8h12v5h-8v6h-4z" fill="#fff"/><rect x="25" y="17" width="14" height="6" rx="2" fill="#fff"/><rect x="16" y="23" width="32" height="34" rx="8" fill="#b9a2f0"/>`) + face(32, 39, 0.9),
  潤髮乳: () => line(`<path d="M30 8h12v5h-8v6h-4z" fill="#fff"/><rect x="25" y="17" width="14" height="6" rx="2" fill="#fff"/><rect x="16" y="23" width="32" height="34" rx="8" fill="#ffb3cf"/>`) + face(32, 39, 0.9),
  沐浴乳: () => line(`<path d="M30 8h12v5h-8v6h-4z" fill="#fff"/><rect x="25" y="17" width="14" height="6" rx="2" fill="#fff"/><rect x="14" y="23" width="36" height="34" rx="14" fill="#8fd6c1"/>`) + face(32, 39, 0.9),
  洗手乳: () => line(`<path d="M28 12h14v5h-9v5h-5z" fill="#fff"/><path d="M18 30q0-8 14-8t14 8v20q0 7-7 7h-14q-7 0-7-7z" fill="#ffd879"/>`) + face(32, 40, 0.9),
  牙膏: () => line(`<path d="M25 8h14v9h-14z" fill="#fff"/><path d="M22 17h20l5 39h-30z" fill="#7fc4f2"/><path d="M17 51h30" fill="none" stroke="#fff" stroke-width="3"/>`) + face(32, 34, 0.8),
  洗衣精: () => line(`<path d="M18 10h16v9h-16z" fill="#ffcf5a"/><path d="M14 19h24q14 4 14 18v14q0 6-6 6h-32q-4 0-4-4v-28q0-6 4-6z" fill="#6aa9ff"/><path d="M40 28q6 3 5 12h-6z" fill="#fff"/>`) + face(25, 40, 0.9),
  洗碗精: () => line(`<path d="M28 7h8v9h-8z" fill="#fff"/><path d="M24 16h16q8 10 8 20v15q0 6-6 6h-20q-6 0-6-6v-15q0-10 8-20z" fill="#9bdc6b"/>`) + face(32, 39, 0.9),
  海綿: () => line(`<rect x="8" y="20" width="48" height="28" rx="6" fill="#ffd95c"/><path d="M8 24q0-4 6-4h36q6 0 6 4v5h-48z" fill="#5fbf7a"/>`) + face(32, 38, 0.8),
  衛生紙: () => line(`<path d="M42 24h12v32l-4-3l-4 3l-4-3z" fill="#fff"/><path d="M12 22v26q0 8 18 8t18-8v-26z" fill="#fff"/><ellipse cx="30" cy="22" rx="18" ry="9" fill="#f4efe6"/><ellipse cx="30" cy="22" rx="6" ry="3" fill="#c9a27a"/>`) + face(30, 41, 0.9),
  面紙: () => line(`<path d="M22 28q0-16 8-18q3 6 10 2q4 6 2 16z" fill="#fff"/><rect x="8" y="26" width="48" height="28" rx="5" fill="#9fd0f5"/>`) + face(32, 39, 0.9),
  廚房紙巾: () => line(`<path d="M44 14h9v38h-9z" fill="#fff"/><path d="M14 14v36q0 6 15 6t15-6v-36z" fill="#fffdf3"/><ellipse cx="29" cy="14" rx="15" ry="6" fill="#f4efe6"/><ellipse cx="29" cy="14" rx="5" ry="2" fill="#c9a27a"/><path d="M15 48q14 6 28 0" fill="none" stroke="#ff9a8a"/>`) + face(29, 33, 0.9),
  保鮮膜: () => line(`<rect x="6" y="26" width="52" height="24" rx="4" fill="#ff9a6b"/><path d="M8 26l5-9h38l5 9z" fill="#dff1fb"/><path d="M10 46h44" fill="none" stroke="#fff" stroke-dasharray="3 4"/>`) + face(32, 35, 0.8),
  垃圾袋: () => line(`<path d="M24 20l-6-10q7 2 14 0q7 2 14 0l-6 10z" fill="#9aa7b4"/><path d="M24 20h16q14 10 14 24q0 13-12 13h-20q-12 0-12-13q0-14 14-24z" fill="#b5c1cc"/>`) + face(32, 39, 0.9),
  其他: () => line(`<path d="M22 20q0-10 10-10t10 10" fill="none" stroke-width="3"/><path d="M10 20h44l-4 36h-36z" fill="#ffc9a8"/>`) + face(32, 37, 0.9),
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
  const draw = category === SUPPLY_CATEGORY ? SUPPLY[String(name).trim()] || SUPPLY.其他 : key.startsWith('分類:') ? CATEGORY[key.slice(3)] : DRAW[key];
  return `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${draw()}</svg>`;
}

export const ART_NAMES = Object.keys(DRAW);
export const ART_CATEGORIES = Object.keys(CATEGORY);
