import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getAppPublished, normalizePermalink } from "./appPublished";
import { getJson, putJson } from "./blobStore";
import { checkCaption } from "./captionCheck";
import {
  CLAUDE_MAX_TOKENS,
  CLAUDE_MODEL,
  FALLBACK_BETA,
  createClaudeClient,
  logClaudeError,
  logClaudeUsage,
} from "./claude";
import type { IgPost } from "./igMedia";
import type { StyleProfile } from "./styleProfileModel";

export type { StyleProfile } from "./styleProfileModel";

// 過去の投稿を読んで「お店らしい書き方」をまとめ、キャプション作成のたびに参考として渡す。
// 毎回すべての投稿をAIに渡すと料金も時間もかかるため、分析は「分析する」を押したときだけ行い、
// 結果（短いまとめ＋お手本数件）を保存して使い回す。

const PROFILE_PATH = "settings/style-profile.json";

// 分析する投稿の上限（新しい順）。古すぎる投稿は今の書き方と違うことも多いため、ここまでで十分
export const MAX_POSTS_TO_ANALYZE = 300;
// 1件あたりのキャプションの上限文字数（長い投稿で全体が膨らみすぎないように）
const CAPTION_CHARS_FOR_ANALYSIS = 500;
// 生成のたびに渡すお手本の1件あたりの上限文字数
const EXAMPLE_CHARS = 400;
// 分析は量が多いので、時間内に終わるよう考える深さは控えめにする
const ANALYSIS_EFFORT = "low";

export async function getStyleProfile(): Promise<StyleProfile | null> {
  return getJson<StyleProfile>(PROFILE_PATH);
}

export async function saveStyleProfile(profile: StyleProfile): Promise<void> {
  await putJson(PROFILE_PATH, profile);
}

// このアプリから投稿したもの（AIが書いたもの）と、キャプションのない投稿を外す
export async function selectOwnerPosts(posts: IgPost[]): Promise<IgPost[]> {
  const published = await getAppPublished();
  return posts.filter(
    (p) =>
      p.caption.trim().length > 0 &&
      !published.mediaIds.has(p.id) &&
      !(p.permalink && published.permalinks.has(normalizePermalink(p.permalink))),
  );
}

const AnalysisSchema = z.object({
  guide: z.string(),
  example_numbers: z.array(z.number().int()),
});

export type AnalyzeResult =
  | { ok: true; profile: StyleProfile }
  | { ok: false; error: "no_posts" | "analysis_failed" };

export async function analyzeStyle(apiKey: string, posts: IgPost[]): Promise<AnalyzeResult> {
  if (posts.length === 0) return { ok: false, error: "no_posts" };

  const client = createClaudeClient(apiKey);
  try {
    const message = await client.beta.messages.parse({
      model: CLAUDE_MODEL,
      max_tokens: CLAUDE_MAX_TOKENS,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: ANALYSIS_EFFORT, format: betaZodOutputFormat(AnalysisSchema) },
      messages: [{ role: "user", content: buildAnalysisPrompt(posts) }],
    });
    logClaudeUsage("style-analysis", message);
    if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
      console.error("[style] analysis stopped", message.stop_reason);
      return { ok: false, error: "analysis_failed" };
    }
    const out = message.parsed_output;
    if (!out || !out.guide.trim()) return { ok: false, error: "analysis_failed" };

    // お手本はAIに文章を作らせず、選ばせた番号から実際の投稿をそのまま取り出す（作り話の混入を防ぐ）
    // 今は使わない言葉（安売り表現・産地銘柄・部位名）を含む投稿は、真似されると困るのでお手本にしない
    const examples = [...new Set(out.example_numbers)]
      .filter((n) => n >= 1 && n <= posts.length)
      .map((n) => posts[n - 1].caption.trim())
      .filter((caption) => !containsBannedWords(caption))
      .slice(0, 5)
      .map((caption) => caption.slice(0, EXAMPLE_CHARS));

    const now = new Date().toISOString();
    return {
      ok: true,
      profile: {
        guide: out.guide.trim(),
        examples,
        enabled: true,
        analyzedPostCount: posts.length,
        analyzedAt: now,
        updatedAt: now,
      },
    };
  } catch (err) {
    logClaudeError("style-analysis", err);
    return { ok: false, error: "analysis_failed" };
  }
}

const BANNED_CODES = new Set(["cheap_word", "origin_brand", "cut_name"]);

function containsBannedWords(caption: string): boolean {
  return checkCaption({ captionJa: caption, captionEn: "", hashtags: [], dish: null, keyword: "" }).some((i) =>
    BANNED_CODES.has(i.code),
  );
}

function buildAnalysisPrompt(posts: IgPost[]): string {
  const hasEngagement = posts.some((p) => p.likeCount !== null);
  const list = posts
    .map((p, i) => {
      const date = p.timestamp
        ? new Date(p.timestamp).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })
        : "日付不明";
      const reaction =
        p.likeCount !== null ? ` いいね${p.likeCount} コメント${p.commentsCount ?? 0}` : "";
      return `[${i + 1}] ${date}${reaction}\n${p.caption.trim().slice(0, CAPTION_CHARS_FOR_ANALYSIS)}`;
    })
    .join("\n\n");

  return `以下は、岩手県盛岡市のステーキ店「Golot」のInstagramアカウントに、お店の人がこれまで投稿してきた
キャプションです（新しい順${hasEngagement ? "。いいね数・コメント数つき" : ""}）。これらを読み、このお店らしい書き方の
傾向をまとめてください。まとめは、今後AIがこのお店のキャプションを書くときの手引きとして使います。

まとめに含めること:
- 文体・口調（敬語の度合い、お客様への語りかけ方、文末の形など）
- 長さと構成（日本語と英語の並べ方、改行の使い方、区切りの記号、ハッシュタグの付け方）
- 絵文字や記号の使い方（使わないなら、使わないこと）
- よく取り上げる話題や季節感、お知らせの出し方
- よく使う言い回しや言葉選びの癖${hasEngagement ? "\n- 反応（いいね・コメント）が多い投稿に共通する特徴" : ""}

注意:
- 実際の投稿から読み取れることだけを書く。推測で補わない
- 次のものはこのお店の決まりで今後は使わないため、過去の投稿にあっても手引きには含めない:
  「絶品」「激安」「お得」「コスパ」など安売りに聞こえる表現／牛の産地・銘柄／肉の部位名
- 特定の日付や期間限定の内容（「明日は臨時休業」など）はそのまま書かず、「お知らせの出し方」として一般化する

出力の各項目:
- guide: 箇条書きの手引き（日本語。全体で800字程度まで）
- example_numbers: 文体のお手本として特に代表的な投稿の番号を3〜5個。お知らせだけの投稿や、
  期間限定の内容が中心の投稿は選ばない

${list}`;
}

// キャプション作成のプロンプトに入れる部分
export function buildStyleSection(profile: StyleProfile | null): string {
  if (!profile || !profile.enabled || !profile.guide.trim()) return "";
  let section = `このお店の過去の投稿から分かった、お店らしい書き方の傾向（これを参考に、このお店らしいキャプションにする。
ただし、ここに書いてあるほかの決まりと食い違うところは、ほかの決まりを優先する）:
${profile.guide.trim()}`;
  if (profile.examples.length > 0) {
    section += `

お店の人が実際に書いた過去の投稿の例（語り口や雰囲気の参考にする。言い回しや内容をそのまま使い回さず、
今回の写真と関係のない話題や、過去の日付・お知らせを持ち込まない）:
${profile.examples.map((e) => `---\n${e}`).join("\n")}
---`;
  }
  return section;
}
