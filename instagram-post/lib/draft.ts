// 離脱・再訪時に下書き（キーワード・編集済みキャプション）を復元するための最小限の永続化。
// 写真そのものは保存しない（撮り直せば済むうえ、容量的にlocalStorage向きではないため）

import { isDishCategory, type DishInfo } from "./dish";

const DRAFT_KEY = "ig-post-draft-v1";

export interface DraftText {
  keyword: string;
  captionJa: string;
  captionEn: string;
  hashtags: string[];
  /** AIが写真から判断した料理。この項目が無い頃に保存された下書きでは未設定 */
  dish?: DishInfo | null;
}

export function loadDraft(): DraftText | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (
      typeof data.keyword === "string" &&
      typeof data.captionJa === "string" &&
      typeof data.captionEn === "string" &&
      Array.isArray(data.hashtags)
    ) {
      const dish =
        data.dish && isDishCategory(data.dish.category) && typeof data.dish.label === "string"
          ? (data.dish as DishInfo)
          : null;
      return { ...(data as DraftText), dish };
    }
  } catch {
    return null;
  }
  return null;
}

export function saveDraft(draft: DraftText): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
}

export function clearDraft(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(DRAFT_KEY);
}
