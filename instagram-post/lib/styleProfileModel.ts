// 過去の投稿から学んだ「お店らしい書き方」のデータの形。
// 画面（ブラウザ）とサーバーの両方から使うため、保存処理などサーバー専用のものは styleProfile.ts に分けている

export interface StyleProfile {
  /** 書き方の傾向のまとめ（お店の人が画面で直せる） */
  guide: string;
  /** お手本にする過去の投稿のキャプション（実際の投稿そのまま） */
  examples: string[];
  /** キャプション作成に使うかどうか */
  enabled: boolean;
  /** 分析に使った投稿の数 */
  analyzedPostCount: number;
  analyzedAt: string;
  updatedAt: string;
}

export const STYLE_GUIDE_MAX = 2000;

// 画面からの編集内容の検証
export function parseStyleEdit(value: unknown): Pick<StyleProfile, "guide" | "enabled"> | null {
  const v = value as Partial<StyleProfile>;
  if (typeof v?.guide !== "string" || typeof v?.enabled !== "boolean") return null;
  const guide = v.guide.trim();
  if (guide.length > STYLE_GUIDE_MAX) return null;
  return { guide, enabled: v.enabled };
}
