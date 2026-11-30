import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { checkCaption, type CaptionIssue } from "./captionCheck";
import { DISH_CATEGORIES, DISH_LABELS, type DishInfo } from "./dish";
import { findMeatKnowledge } from "./meatKnowledge";
import { describeNoteCondition, type StoreNote } from "./storeNoteModel";
import { getActiveStoreNotes } from "./storeNotes";

// キャプション生成・短縮のロジック本体。
// 手動投稿フロー（/api/generate-caption, /api/shorten-caption）と
// 自動下書き作成フロー（/api/auto-draft, /api/draft/[token]/regenerate）の両方から使う

export interface CaptionResult {
  caption_ja: string;
  caption_en: string;
  hashtags: string[];
  /** AIが写真から判断した料理。お店の人が「見間違えていないか」を確かめられるよう画面に出す */
  dish: DishInfo;
  /** 自動で作り直してもなお残った、決まりに反している可能性のある点（なければ空） */
  warnings: CaptionIssue[];
}

export interface ShortenResult {
  caption_ja: string;
  caption_en: string;
}

// 写真の見分けと文章の質を上げるため、上位のモデルを使う
const MODEL = "claude-opus-5-5";
// このモデルは考えてから答える（考える分もここに含まれる）ため、返答だけを想定した小さな値にしない
const MAX_TOKENS = 16000;
// 回答の質と待ち時間・料金のバランス。生成はこのモデルの標準（medium）、短縮は単純作業なのでlow
const GENERATE_EFFORT = "medium";
const SHORTEN_EFFORT = "low";

// 写真の料理を先に判断させてから文章を書かせるため、dish_*を先頭に置いている
const CaptionSchema = z.object({
  dish_category: z.enum(DISH_CATEGORIES),
  dish_label: z.string(),
  caption_ja: z.string(),
  caption_en: z.string(),
  hashtags: z.array(z.string()),
});
type CaptionOutput = z.infer<typeof CaptionSchema>;

const ShortenSchema = z.object({
  caption_ja: z.string(),
  caption_en: z.string(),
});

type ImageMediaType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

export async function generateCaption(
  apiKey: string,
  imageBase64: string,
  mediaType: string,
  keyword: string,
): Promise<CaptionResult | null> {
  const client = new Anthropic({ apiKey });
  const notes = await getActiveStoreNotes().catch((err) => {
    // メモが読めなくてもキャプション自体は作れるので、メモなしで続ける
    console.error("[caption] failed to load store notes", err);
    return [] as StoreNote[];
  });
  const prompt = buildCaptionPrompt(keyword, notes);

  const first = await requestCaption(client, imageBase64, mediaType, prompt);
  if (!first) return null;
  let best = first;
  let issues = checkCaption({ ...toCheckInput(best), keyword });

  // 決まりに反していたら、どこが駄目だったかを伝えて1回だけ作り直す（料金と待ち時間を抑えるため1回まで）
  if (issues.length > 0) {
    console.info("[caption] retrying after check", issues.map((i) => i.code));
    const retry = await requestCaption(
      client,
      imageBase64,
      mediaType,
      prompt + buildRetryFeedback(first, issues),
    );
    if (retry) {
      const retryIssues = checkCaption({ ...toCheckInput(retry), keyword });
      if (retryIssues.length <= issues.length) {
        best = retry;
        issues = retryIssues;
      }
    }
  }

  return {
    caption_ja: best.caption_ja,
    caption_en: best.caption_en,
    hashtags: best.hashtags,
    dish: { category: best.dish_category, label: best.dish_label },
    warnings: issues,
  };
}

export async function shortenCaption(
  apiKey: string,
  captionJa: string,
  captionEn: string,
): Promise<ShortenResult | null> {
  const client = new Anthropic({ apiKey });
  try {
    const message = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: SHORTEN_EFFORT, format: betaZodOutputFormat(ShortenSchema) },
      messages: [{ role: "user", content: buildShortenPrompt(captionJa, captionEn) }],
    });
    logUsage("shorten", message);
    if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
      console.error("[caption] shorten stopped", message.stop_reason);
      return null;
    }
    const out = message.parsed_output;
    if (!out || !out.caption_ja.trim() || !out.caption_en.trim()) return null;
    return { caption_ja: out.caption_ja.trim(), caption_en: out.caption_en.trim() };
  } catch (err) {
    logApiError("shorten", err);
    return null;
  }
}

async function requestCaption(
  client: Anthropic,
  imageBase64: string,
  mediaType: string,
  prompt: string,
): Promise<CaptionOutput | null> {
  try {
    const message = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      // 安全確認でまれに断られた場合に、自動で別のモデルが引き継ぐ設定
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: GENERATE_EFFORT, format: betaZodOutputFormat(CaptionSchema) },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: toImageMediaType(mediaType), data: imageBase64 },
            },
            { type: "text", text: prompt },
          ],
        },
      ],
    });
    logUsage("generate", message);
    if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
      console.error("[caption] generate stopped", message.stop_reason);
      return null;
    }
    const out = message.parsed_output;
    if (!out) return null;
    return normalizeOutput(out);
  } catch (err) {
    logApiError("generate", err);
    return null;
  }
}

function normalizeOutput(out: CaptionOutput): CaptionOutput | null {
  const caption_ja = out.caption_ja.trim();
  const caption_en = out.caption_en.trim();
  if (!caption_ja || !caption_en) return null;
  const hashtags = [
    ...new Set(
      out.hashtags
        .map((h) => h.trim().replace(/\s+/g, ""))
        .filter((h) => h.length > 0 && h !== "#")
        .map((h) => (h.startsWith("#") ? h : `#${h}`)),
    ),
  ];
  return { ...out, caption_ja, caption_en, hashtags, dish_label: out.dish_label.trim() };
}

function toCheckInput(out: CaptionOutput) {
  return {
    captionJa: out.caption_ja,
    captionEn: out.caption_en,
    hashtags: out.hashtags,
    dish: out.dish_category,
  };
}

function toImageMediaType(mediaType: string): ImageMediaType {
  const allowed: ImageMediaType[] = ["image/jpeg", "image/png", "image/gif", "image/webp"];
  return (allowed as string[]).includes(mediaType) ? (mediaType as ImageMediaType) : "image/jpeg";
}

// 1回あたりの料金を後から確かめられるよう、使ったトークン数をログ（Vercelのログ）に残す
function logUsage(kind: string, message: Anthropic.Beta.BetaMessage) {
  console.info(
    `[caption] ${kind} model=${message.model} input=${message.usage.input_tokens} output=${message.usage.output_tokens}`,
  );
}

function logApiError(kind: string, err: unknown) {
  if (err instanceof Anthropic.APIError) {
    console.error(`[caption] ${kind} api error`, err.status, err.message);
  } else {
    console.error(`[caption] ${kind} failed`, err);
  }
}

// 毎回似た文章にならないよう、リクエストごとに書き口を1つ選んで指示する
const WRITING_ANGLES = [
  "焼ける音や立ちのぼる香りなど、五感に訴える描写を軸にする",
  "断面・照り・焼き色など、写真の中の一点にぐっと寄って描く",
  "どんな気分・シーンで楽しんでほしいかを、お客様に語りかけるように書く",
  "食材や部位そのものの持ち味を主役にして紹介する",
  "説明を削ぎ落とし、短く印象に残るコピーのように書く",
  "その日の時間帯や季節の空気感に軽く触れてから料理につなげる",
  "ひと口目にどんな感覚が広がるかを想像させる書き方にする",
];

function buildCaptionPrompt(keyword: string, notes: StoreNote[]): string {
  const angle = WRITING_ANGLES[Math.floor(Math.random() * WRITING_ANGLES.length)];
  const base = `これは飲食店のInstagram投稿用の写真です。このキャプションは個人の感想や日記ではなく、
**お店の公式アカウントからお客様に向けて発信するもの**です。以下の点を守って書いてください。

- 「食べた」「作った」のような個人の日記調ではなく、料理の魅力を伝えてお客様の来店・注文の意欲を
  そそる、お店からの発信として書く
- 敬体（です・ます調）で、親しみやすいが丁寧なトーンにする
- 誇張しすぎず、写真から読み取れる範囲で具体的な魅力（食感、香り、見た目など）を伝える

まず写真を丁寧に観察し、何の料理が写っているのかを正確に見極めてから書くこと。
ステーキ・ハンバーグ・煮込みなどを取り違えたまま書かない。写真から確実に読み取れないことは書かない。

次のことは絶対に書かない:
- 肉の部位名。ステーキに使う部位は日によって変わるうえ、写真から部位を見分けることはできない。
  キーワードで部位が明示されている場合のみ、その部位に触れてよい
- 牛の産地や銘柄。仕入れは日によって変わるため、特定の産地・ブランド名は一切出さない
- 「絶品」「激安」「お得」「コスパ」など安っぽく響く言葉や、価格の安さ・値ごろ感を訴える表現。
  このお店は安売りで選ばれたいわけではないので、素材と仕事の丁寧さで魅力を伝える

今回の書き口の指定（この方向で書くこと）: ${angle}

文章のバリエーションについて:
- 「〜をご堪能いただけます」「〜が輝き」など、毎回出てきがちな決まり文句に頼らない
- 書き出しのパターンを固定しない（毎回「料理名＋。」で始めない）
- 一文だけの短いキャプションでもよい。長さも毎回変えてよい

${buildNotesSection(notes)}

ハッシュタグ（ちょうど5個、日本語と英語を混ぜる）は以下のルールを必ず守ること:
- 1個は店舗の所在地（岩手県盛岡市）に関するタグを必ず入れる。表記は「#盛岡」「#岩手」「#盛岡グルメ」
  「#Morioka」「#Iwate」「#MoriokaJapan」のように、日本語・英語のどちらでもよく、投稿ごとに変えてよい
- 1個は「ステーキ」に関するタグを必ず入れる（例: 「#ステーキ」「#Steak」「#steaklover」など、
  日本語・英語どちらでもよい）
- 残り3個は、写真に写っている具体的な内容（食材・調理法・盛り付け・シーンなど）に関連するタグにする。
  毎回同じ顔ぶれにならないよう、写真ごとに切り口を変えて選ぶ

出力の各項目:
- dish_category: 写真の主役を次から1つ選ぶ。${DISH_CATEGORIES.map((c) => `${c}=${DISH_LABELS[c]}`).join("、")}
- dish_label: 写真に写っているものを短い日本語で言い表す（例:「デミグラスソースのハンバーグ」）
- caption_ja: お店からお客様へ向けた、短く魅力的な日本語キャプション（1〜2文。指定された書き口に沿って書く）
- caption_en: caption_jaの自然な英訳（直訳ではなく、海外のお客様にも伝わる自然な英語表現。同じくお店発信のトーンを保つ）
- hashtags: 上記ルールに従ったハッシュタグをちょうど5個`;
  if (!keyword) return base;

  let prompt = `${base}\n\nキャプションには次の言葉やテーマを絡めてください: 「${keyword}」`;

  // キーワードで部位・種別が明示されたときだけ、その知識を渡す
  const meatTerms = findMeatKnowledge(keyword);
  if (meatTerms.length > 0) {
    prompt += `\n\nキーワードで指定された肉の部位・種別についての知識（正確な情報なので、この範囲でなら
言及してよい。ただし説明的になりすぎないよう、使うとしても魅力が伝わる一点に絞ること）:
${meatTerms.map(({ label, description }) => `- ${label}: ${description}`).join("\n")}`;
  }

  return prompt;
}

// お店メモ（お店の人が画面から編集できる情報）をプロンプトに組み込む
function buildNotesSection(notes: StoreNote[]): string {
  const sometimes = notes.filter((n) => !n.always);
  const always = notes.filter((n) => n.always);
  const line = (n: StoreNote) => `- 【${describeNoteCondition(n)}】${n.text}`;

  let section = "";
  if (sometimes.length > 0) {
    section += `このお店の特徴（下記）は、キャプションの隠し味程度に使ってよい情報であり、必須の要素ではない。
各項目の【 】内は、その特徴に触れてよい写真の条件:
${sometimes.map(line).join("\n")}

特徴の使い方について、以下を厳守すること:
- 【 】の条件に写真が当てはまらない場合は、その特徴に絶対に触れない。
  特に「炭火」はステーキ肉を焼く場合にのみ使う調理法であり、ハンバーグ・煮込み・その他の料理の
  写真で炭火に言及することは事実として誤りなので、絶対に書かない
- 条件に当てはまる特徴があっても、毎回は使わない。基本的には特徴に触れずに写真の見た目だけで書き、
  体感で3〜4回に1回程度だけ、思い出したように軽く触れる
- 条件に当てはまる特徴が複数あっても、無理に全部盛り込まず、使うとしても多くて1つだけにする`;
  }
  if (always.length > 0) {
    if (section) section += "\n\n";
    section += `次のお知らせは、【 】内の条件に写真が当てはまる場合、今回のキャプションで必ず自然に触れること
（条件に当てはまらない場合は触れない）:
${always.map(line).join("\n")}`;
  }
  return section;
}

// 自動チェックで見つかった問題を伝えて作り直してもらうための追記
function buildRetryFeedback(previous: CaptionOutput, issues: CaptionIssue[]): string {
  return `

---
前回の案は次の決まりを守れていなかったため、作り直してください。写真の料理の見立て（dish_category）が
正しいかも見直すこと:
${issues.map((i) => `- ${i.message}`).join("\n")}

前回の案（参考。そのまま繰り返さない）:
- 料理の見立て: ${previous.dish_category}（${previous.dish_label}）
- 日本語: ${previous.caption_ja}
- 英語: ${previous.caption_en}
- ハッシュタグ: ${previous.hashtags.join(" ")}`;
}

function buildShortenPrompt(captionJa: string, captionEn: string): string {
  return `以下は飲食店の公式Instagramアカウントが投稿するキャプションです。同じ「お店からお客様への発信」
というトーン（敬体・お客様の来店意欲をそそる内容）を保ったまま、もっと短く・端的なキャッチコピー風の
一文に詰めてください。

日本語キャプション: ${captionJa}
英語キャプション: ${captionEn}

出力の各項目:
- caption_ja: 上記を詰めた、短く端的な日本語キャプション（一文）
- caption_en: caption_jaの自然な英訳（直訳ではなく、海外のお客様にも伝わる自然な英語表現）`;
}
