import { CHARCOAL_DISHES, DEMI_GLACE_DISHES, type DishCategory } from "./dish";
import { findMeatKnowledge } from "./meatKnowledge";

// 生成されたキャプションが、お店で決めたルールを守っているかを機械的に確かめる。
// AIへの指示（プロンプト）は「お願い」にすぎず守られる保証がないため、結果をプログラムで検査する。
// サーバー（違反があれば自動で作り直す）とブラウザ（編集中に警告を出す）の両方から使う純粋な関数

export interface CaptionCheckInput {
  captionJa: string;
  captionEn: string;
  hashtags: string[];
  /** AIが写真から判断した料理。不明なとき（古い下書きなど）は料理に関するチェックを省く */
  dish: DishCategory | null;
  /** ひとことキーワード。部位名はここで指定されたときだけ書いてよい */
  keyword: string;
}

export interface CaptionIssue {
  code:
    | "cheap_word"
    | "origin_brand"
    | "cut_name"
    | "vague_word"
    | "charcoal"
    | "demi_glace"
    | "hashtag_count"
    | "hashtag_location"
    | "hashtag_steak";
  /** 画面にそのまま出す、お店の人向けの説明 */
  message: string;
}

// 安売りに聞こえる言葉（このお店は値段の安さで選ばれたいわけではない）
// お店の人が「自分は言わない」と言った、雰囲気でぼかす言い方。ソースなどは名前や中身で書く
const VAGUE_WORDS = ["艶やか", "つややか", "glossy"];

const CHEAP_WORDS = ["絶品", "激安", "お得", "コスパ", "格安", "破格", "cheap", "bargain", "affordable"];

// 産地・銘柄（仕入れが日によって変わるため書かない）
const ORIGIN_BRAND_WORDS = [
  "和牛",
  "黒毛",
  "短角",
  "前沢牛",
  "いわて牛",
  "神戸牛",
  "松阪牛",
  "米沢牛",
  "近江牛",
  "但馬",
  "A5",
  "A4",
  "wagyu",
  "kobe",
];

// 部位名。写真からは部位を見分けられないため、キーワードで指定されたとき以外は書かない。
// 辞書（meatKnowledge）の別名をそのまま使うと誤検知するため、紛らわしくない表記だけに絞っている:
//   「俵」→「俵型ハンバーグ」、「しんしん」→「雪がしんしんと」、「ランプ」→ 照明のランプ、
//   「赤身」→ 一般的な表現、「メス」「経産牛」→ 部位ではなく牛の種別
const CUT_NAMES = [
  "サーロイン",
  "ヒレ",
  "フィレ",
  "シャトーブリアン",
  "テンダーロイン",
  "イチボ",
  "ミスジ",
  "はと肉",
  "ハト肉",
  "内もも",
  "ウチモモ",
  "外もも",
  "ソトモモ",
  "ナカニク",
  "シキンボ",
  "ハバキ",
  "シンタマ",
  "芯玉",
  "シンシン",
  "マルシン",
  "カメノコ",
  "亀の子",
  "マルカワ",
  "丸皮",
  "トモサンカク",
  "ウデ三角",
  "腕三角",
  "クリミ",
  "肩三角",
  "ランプ肉",
  "sirloin",
  "tenderloin",
  "fillet",
  "filet",
  "rump",
];

const STEW_CUT_NAMES = ["はと肉", "ハト肉"];

const CHARCOAL_WORDS = ["炭火", "炭焼", "備長炭", "charcoal", "binchotan"];
const DEMI_GLACE_WORDS = ["デミグラス", "デミソース", "demi-glace", "demiglace", "demi glace"];

const LOCATION_TAG_WORDS = ["盛岡", "岩手", "morioka", "iwate"];
const STEAK_TAG_WORDS = ["ステーキ", "steak"];

export const REQUIRED_HASHTAG_COUNT = 5;

export function checkCaption(input: CaptionCheckInput): CaptionIssue[] {
  const issues: CaptionIssue[] = [];
  // 本文だけでなくハッシュタグも調べる（ハンバーグに「#炭火焼き」が付く、などを見逃さないため）
  const body = `${input.captionJa}\n${input.captionEn}`;
  const tagText = input.hashtags.join(" ");
  const find = (words: string[]) => {
    const inBody = words.filter((w) => containsWord(body, w));
    const inTags = words.filter((w) => containsWord(tagText, w));
    const hits = [...new Set([...inBody, ...inTags])];
    const where =
      inBody.length > 0 && inTags.length > 0 ? "本文とハッシュタグ" : inTags.length > 0 ? "ハッシュタグ" : "本文";
    return { hits, where };
  };

  const cheap = find(CHEAP_WORDS);
  if (cheap.hits.length > 0) {
    issues.push({
      code: "cheap_word",
      message: `${cheap.where}に安売りに聞こえる言葉が入っています（${cheap.hits.join("・")}）`,
    });
  }

  const brand = find(ORIGIN_BRAND_WORDS);
  if (brand.hits.length > 0) {
    issues.push({
      code: "origin_brand",
      message: `${brand.where}に産地・銘柄が入っています（${brand.hits.join("・")}）。仕入れは日によって変わります`,
    });
  }

  const vague = find(VAGUE_WORDS);
  if (vague.hits.length > 0) {
    issues.push({
      code: "vague_word",
      message: `${vague.where}に、お店では使わない言い方が入っています（${vague.hits.join("・")}）。ソースなどは名前や使っている食材で書きます`,
    });
  }

  // キーワードで指定された部位の表記は書いてよい
  const allowedCutWords = findMeatKnowledge(input.keyword)
    .flatMap((term) => term.aliases)
    .map((a) => a.toLowerCase());
  // 煮込みに使う「はと肉（俵）」はお店の特徴として紹介してよい部位なので、煮込みの写真では許可する
  if (input.dish === "stew") allowedCutWords.push(...STEW_CUT_NAMES);
  const isAllowedCut = (w: string) =>
    allowedCutWords.some((a) => a.includes(w.toLowerCase()) || w.toLowerCase().includes(a));
  const cuts = find(CUT_NAMES.filter((w) => !isAllowedCut(w)));
  if (cuts.hits.length > 0) {
    issues.push({
      code: "cut_name",
      message: `${cuts.where}に部位名が入っています（${cuts.hits.join("・")}）。部位はキーワードで指定したときだけ書けます`,
    });
  }

  if (input.dish && !CHARCOAL_DISHES.includes(input.dish)) {
    const charcoal = find(CHARCOAL_WORDS);
    if (charcoal.hits.length > 0) {
      issues.push({
        code: "charcoal",
        message: `${charcoal.where}で炭火に触れていますが、炭火で焼くのはステーキだけです`,
      });
    }
  }

  if (input.dish && !DEMI_GLACE_DISHES.includes(input.dish)) {
    const demi = find(DEMI_GLACE_WORDS);
    if (demi.hits.length > 0) {
      issues.push({
        code: "demi_glace",
        message: `${demi.where}でデミグラスに触れていますが、写真はデミグラスを使う料理（ハンバーグ・煮込み・オムライス）ではないようです`,
      });
    }
  }

  const tags = input.hashtags.map((t) => t.toLowerCase());
  if (input.hashtags.length !== REQUIRED_HASHTAG_COUNT) {
    issues.push({
      code: "hashtag_count",
      message: `ハッシュタグが${input.hashtags.length}個です（${REQUIRED_HASHTAG_COUNT}個にする決まりです）`,
    });
  }
  if (!tags.some((t) => LOCATION_TAG_WORDS.some((w) => t.includes(w)))) {
    issues.push({
      code: "hashtag_location",
      message: "盛岡・岩手のハッシュタグがありません",
    });
  }
  if (!tags.some((t) => STEAK_TAG_WORDS.some((w) => t.includes(w)))) {
    issues.push({
      code: "hashtag_steak",
      message: "ステーキのハッシュタグがありません",
    });
  }

  return issues;
}

// 英単語は単語の区切りで判定する（「rump」が「crumpet」に、「kobe」が別の単語の一部に反応しないように）。
// 日本語は単語の区切りがないので、含まれているかどうかで判定する
function containsWord(text: string, word: string): boolean {
  if (/^[\x20-\x7e]+$/.test(word)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(text);
  }
  return text.includes(word);
}
