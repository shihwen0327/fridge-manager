// 預設常買品項（之後可以在 App 裡自己改）。
// 這裡只放一般食材，不放任何個人資料。

export const LOCATIONS = [
  { id: 'fridge', label: '冷藏' },
  { id: 'freezer', label: '冷凍' },
  { id: 'room', label: '常溫' },
];

export const STORES = [
  { id: 'trial', label: 'トライアル' },
  { id: 'gyomu', label: '業務スーパー' },
  { id: 'any', label: '都可以' },
];

export const CATEGORIES = ['肉類', '魚', '蛋奶豆製品', '蔬菜', '冷凍食品', '其他'];

// 不在常買品項裡的東西，入庫時用這組預設值
export const FALLBACK = { category: '其他', unit: '個', qty: 1, location: 'fridge', days: 5, store: 'any' };

// 肉類改位置時的天數
export const MEAT_CATEGORY = '肉類';
export const FREEZE_DAYS = 30;
export const THAW_DAYS = 2;

// 剩幾天以內算「快到期」（橘色）
export const SOON_DAYS = 2;

// 幾天沒備份就提醒
export const BACKUP_REMIND_DAYS = 7;

// 收據（レシート）上常見的叫法，用來把收據文字對應到常買品項。
// 片假名和平假名、全形半形都會自動視為相同。
export const DEFAULT_KEYWORDS = {
  雞肉: ['鶏', 'とり', 'チキン', 'ささみ', '手羽'],
  豬肉: ['豚', 'ポーク'],
  牛肉: ['牛', 'ビーフ'],
  魚: ['魚', '鮭', 'さけ', 'サーモン', 'さば', '鯖', 'あじ', '鯵', 'いわし', 'ぶり', 'たら', '刺身', '切身'],
  雞蛋: ['卵', 'たまご', '玉子'],
  牛奶: ['牛乳', 'ミルク'],
  豆腐: ['豆腐', 'とうふ'],
  葉菜: ['ほうれん草', '小松菜', 'レタス', '水菜', 'チンゲン菜', '白菜', '春菊', 'ニラ'],
  菇類: ['しめじ', 'えのき', '椎茸', 'しいたけ', 'エリンギ', 'まいたけ', '舞茸', 'マッシュルーム', 'きのこ'],
  高麗菜: ['キャベツ'],
  紅蘿蔔: ['人参', 'にんじん'],
  洋蔥: ['玉ねぎ', '玉葱', 'たまねぎ'],
  馬鈴薯: ['じゃがいも', '馬鈴薯', 'メークイン', '男爵'],
  冷凍蔬菜: ['冷凍野菜', '冷凍ほうれん草', '冷凍ブロッコリー', '冷凍枝豆', '冷凍いんげん', '冷凍コーン', 'ミックスベジ'],
  冷凍肉: ['冷凍鶏', '冷凍豚', '冷凍牛', '冷凍肉'],
};

const P = (name, category, unit, location, days) => ({
  name, category, unit, qty: 1, location, days, store: 'any', keywords: DEFAULT_KEYWORDS[name] || [],
});

export const DEFAULT_PRESETS = [
  P('雞肉', '肉類', '包', 'fridge', 2),
  P('豬肉', '肉類', '包', 'fridge', 2),
  P('牛肉', '肉類', '包', 'fridge', 2),
  P('魚', '魚', '包', 'fridge', 2),
  P('雞蛋', '蛋奶豆製品', '盒', 'fridge', 14),
  P('牛奶', '蛋奶豆製品', '瓶', 'fridge', 5),
  P('豆腐', '蛋奶豆製品', '盒', 'fridge', 5),
  P('葉菜', '蔬菜', '把', 'fridge', 4),
  P('菇類', '蔬菜', '包', 'fridge', 4),
  P('高麗菜', '蔬菜', '包', 'fridge', 10),
  P('紅蘿蔔', '蔬菜', '袋', 'room', 14),
  P('洋蔥', '蔬菜', '袋', 'room', 14),
  P('馬鈴薯', '蔬菜', '袋', 'room', 14),
  P('冷凍蔬菜', '冷凍食品', '包', 'freezer', 30),
  P('冷凍肉', '冷凍食品', '包', 'freezer', 30),
];
