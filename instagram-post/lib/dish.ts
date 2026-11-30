// 写真に写っている料理の分類。
// AIにキャプションと一緒に「何の料理と判断したか」をこの中から答えさせ、
// ・炭火やデミグラスなど、料理によって書いてはいけない表現の自動チェック
// ・お店メモの「どの料理の写真のときに使うか」の条件
// の両方で同じ分類を使う。ブラウザとサーバーの両方から読み込むため、サーバー専用の処理は置かない

export const DISH_CATEGORIES = [
  "steak",
  "hamburg",
  "stew",
  "omurice",
  "roast_beef",
  "salad",
  "bento",
  "drink",
  "interior",
  "other",
] as const;

export type DishCategory = (typeof DISH_CATEGORIES)[number];

export const DISH_LABELS: Record<DishCategory, string> = {
  steak: "ステーキ",
  hamburg: "ハンバーグ",
  stew: "煮込み・ビーフシチュー",
  omurice: "オムライス",
  roast_beef: "ローストビーフ",
  salad: "サラダ",
  bento: "お弁当・テイクアウト",
  drink: "ワイン・日本酒などの飲み物",
  interior: "店内・カウンター・外観",
  other: "その他",
};

// 炭火で焼くのはステーキだけ
export const CHARCOAL_DISHES: readonly DishCategory[] = ["steak"];

// 自家製デミグラスソースを使う料理
export const DEMI_GLACE_DISHES: readonly DishCategory[] = ["hamburg", "stew", "omurice"];

export function isDishCategory(value: unknown): value is DishCategory {
  return typeof value === "string" && (DISH_CATEGORIES as readonly string[]).includes(value);
}

// AIが写真から判断した料理
export interface DishInfo {
  category: DishCategory;
  /** 写真の内容を短く言い表したもの（例:「デミグラスソースのハンバーグ」）。画面表示用 */
  label: string;
}
