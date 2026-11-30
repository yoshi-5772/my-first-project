import { NextResponse } from "next/server";
import { getCurrentAccessToken } from "@/lib/igToken";

export const maxDuration = 30;

// 直近の投稿一覧をInstagramから取得して返す確認用エンドポイント。
// 「投稿が本当に反映されたか」をアプリ側から確かめるために使う。
// middleware.tsのPUBLIC_PATHSに入れていないので、アプリのパスワード認証の内側でのみ開ける。
const GRAPH_HOST = process.env.IG_GRAPH_HOST || "graph.facebook.com";
const GRAPH_VERSION = process.env.IG_GRAPH_VERSION || "v23.0";
const LIMIT = 5;

interface Media {
  id: string;
  caption?: string;
  permalink?: string;
  timestamp?: string;
  media_type?: string;
}

export async function GET() {
  const igUserId = process.env.IG_USER_ID;
  const accessToken = await getCurrentAccessToken();

  if (!igUserId || !accessToken) {
    return NextResponse.json({ ok: false, reason: "環境変数が未設定です" }, { status: 400 });
  }

  const url =
    `https://${GRAPH_HOST}/${GRAPH_VERSION}/${igUserId}/media` +
    `?fields=id,caption,permalink,timestamp,media_type&limit=${LIMIT}`;

  try {
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    const json = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, status: res.status, error: redact(json, accessToken) },
        { status: 502 },
      );
    }

    const posts = ((json.data ?? []) as Media[]).map((m) => ({
      permalink: m.permalink ?? null,
      // 日本時間で読めるように変換する（Metaが返すのはUTCのISO文字列）
      postedAt: m.timestamp ? toJst(m.timestamp) : null,
      mediaType: m.media_type ?? null,
      // キャプションは長いので先頭だけ。全文はInstagramで確認すればよい
      captionHead: m.caption ? m.caption.slice(0, 120) : null,
    }));

    return NextResponse.json({ ok: true, count: posts.length, posts });
  } catch (err) {
    console.error("[ig-recent] request failed", err);
    return NextResponse.json({ ok: false, error: "request_failed" }, { status: 502 });
  }
}

function toJst(isoUtc: string): string {
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return isoUtc;
  return d.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
}

function redact(json: unknown, accessToken: string): unknown {
  return JSON.parse(JSON.stringify(json).split(accessToken).join("***REDACTED***"));
}
