import { DISH_LABELS, isDishCategory, type DishCategory } from "./dish";

// お店メモのデータの形と、入力チェック・表示用の関数。
// 画面（ブラウザ）とサーバーの両方から使うため、保存処理などサーバー専用のものは storeNotes.ts に分けている

export interface StoreNote {
  id: string;
  /** キャプションに使ってよい情報そのもの */
  text: string;
  /** どの料理の写真のときに使ってよいか。空なら「どの写真でも」 */
  dishes: DishCategory[];
  /** 料理の分類だけでは表せない細かい条件（例:「ソースが写っているときだけ」）。任意 */
  extraCondition: string;
  /** true: 条件に合う写真では毎回触れる / false: ときどき（3〜4回に1回程度）触れる */
  always: boolean;
  /** この日（日本時間）を過ぎたら使わない。"YYYY-MM-DD"。期限なしならnull */
  until: string | null;
  enabled: boolean;
  updatedAt: string;
}

export const NOTE_TEXT_MAX = 300;
export const NOTE_CONDITION_MAX = 100;

// 画面からの入力（id・updatedAt以外）の検証。正しければ整えた値を、だめならnullを返す
export function parseNoteInput(value: unknown): Omit<StoreNote, "id" | "updatedAt"> | null {
  const v = value as Partial<StoreNote>;
  if (typeof v?.text !== "string") return null;
  const text = v.text.trim();
  if (text.length === 0 || text.length > NOTE_TEXT_MAX) return null;
  if (!Array.isArray(v.dishes) || !v.dishes.every(isDishCategory)) return null;
  const extraCondition = typeof v.extraCondition === "string" ? v.extraCondition.trim() : "";
  if (extraCondition.length > NOTE_CONDITION_MAX) return null;
  if (typeof v.always !== "boolean" || typeof v.enabled !== "boolean") return null;
  const until = v.until ?? null;
  if (until !== null && (typeof until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(until))) return null;
  return { text, dishes: [...new Set(v.dishes)], extraCondition, always: v.always, until, enabled: v.enabled };
}

// プロンプト用に「どの写真のときに使ってよいか」を日本語で表す
export function describeNoteCondition(note: Pick<StoreNote, "dishes" | "extraCondition">): string {
  const dishPart =
    note.dishes.length === 0 ? "どの写真でも" : `${note.dishes.map((d) => DISH_LABELS[d]).join("・")}の写真`;
  return note.extraCondition ? `${dishPart}／${note.extraCondition}` : dishPart;
}
