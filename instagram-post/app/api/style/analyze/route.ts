import { NextResponse } from "next/server";
import { fetchRecentPosts } from "@/lib/igMedia";
import { getCurrentAccessToken } from "@/lib/igToken";
import {
  MAX_POSTS_TO_ANALYZE,
  analyzeStyle,
  saveStyleProfile,
  selectOwnerPosts,
} from "@/lib/styleProfile";

// 過去の投稿を読み込んで書き方の傾向を分析し、保存する。
// 数百件の投稿をAIに読ませるため時間がかかる
export const maxDuration = 60;

export async function POST() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const igUserId = process.env.IG_USER_ID;
  const accessToken = await getCurrentAccessToken();
  if (!apiKey || !igUserId || !accessToken) {
    console.error("[style] missing configuration", { apiKey: !!apiKey, igUserId: !!igUserId, accessToken: !!accessToken });
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  const fetched = await fetchRecentPosts(igUserId, accessToken, MAX_POSTS_TO_ANALYZE);
  if (!fetched.ok) {
    return NextResponse.json({ error: "ig_fetch_failed" }, { status: 502 });
  }
  const posts = await selectOwnerPosts(fetched.posts);

  const result = await analyzeStyle(apiKey, posts);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.error === "no_posts" ? 404 : 502 });
  }
  try {
    await saveStyleProfile(result.profile);
  } catch (err) {
    console.error("[style] save failed", err);
    return NextResponse.json({ error: "save_failed" }, { status: 502 });
  }
  return NextResponse.json({ profile: result.profile, fetchedCount: fetched.posts.length });
}
