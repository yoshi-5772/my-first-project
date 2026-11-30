import Anthropic from "@anthropic-ai/sdk";

// Claude APIの共通設定。キャプション生成と過去の投稿の分析の両方から使う

// 写真の見分けと文章の質を上げるため、上位のモデルを使う
export const CLAUDE_MODEL = "claude-opus-5-5";
// このモデルは考えてから答える（考える分もここに含まれる）ため、返答だけを想定した小さな値にしない
export const CLAUDE_MAX_TOKENS = 16000;
// 安全確認でまれに断られた場合に、自動で別のモデルが引き継ぐ設定
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export function createClaudeClient(apiKey: string): Anthropic {
  return new Anthropic({ apiKey });
}

// 1回あたりの料金を後から確かめられるよう、使ったトークン数をログ（Vercelのログ）に残す
export function logClaudeUsage(kind: string, message: Anthropic.Beta.BetaMessage) {
  console.info(
    `[claude] ${kind} model=${message.model} input=${message.usage.input_tokens} output=${message.usage.output_tokens}`,
  );
}

export function logClaudeError(kind: string, err: unknown) {
  if (err instanceof Anthropic.APIError) {
    console.error(`[claude] ${kind} api error`, err.status, err.message);
  } else {
    console.error(`[claude] ${kind} failed`, err);
  }
}
