import { NextResponse } from "next/server";
import { getCurrentAccessToken } from "@/lib/igToken";

export const maxDuration = 30;

// Instagram連携の接続確認用。
// Metaの認証方式（Facebookログイン方式 / Instagramログイン方式 / 統合ログインのシステムユーザー）に
// よって叩くべきホストが変わり、トークンに互換性がない。どちらのホストで動くトークンなのかは
// 実際に叩いてみないと分からないため、両方試して結果を返す。
// middleware.tsのPUBLIC_PATHSに入れていないので、アプリのパスワード認証の内側でのみ開ける。
const VERSION = process.env.IG_GRAPH_VERSION || "v23.0";
const HOSTS = ["graph.facebook.com", "graph.instagram.com"] as const;

interface HostResult {
  host: string;
  ok: boolean;
  status: number | null;
  body: string;
}

export async function GET() {
  const igUserId = process.env.IG_USER_ID;
  const accessToken = await getCurrentAccessToken();

  if (!igUserId || !accessToken) {
    return NextResponse.json(
      {
        ok: false,
        reason: "環境変数が未設定です",
        igUserIdSet: Boolean(igUserId),
        accessTokenSet: Boolean(accessToken),
      },
      { status: 400 },
    );
  }

  const results: HostResult[] = [];
  for (const host of HOSTS) {
    results.push(await probe(host, igUserId, accessToken));
  }

  const working = results.find((r) => r.ok);
  return NextResponse.json({
    ok: Boolean(working),
    // 「どちらのホストを使うべきか」が知りたい値。lib/instagram.ts の IG_GRAPH_HOST に設定する
    recommendedHost: working?.host ?? null,
    configuredHost: process.env.IG_GRAPH_HOST || "(未設定 — 既定値を使用)",
    version: VERSION,
    results,
  });
}

async function probe(host: string, igUserId: string, accessToken: string): Promise<HostResult> {
  try {
    const res = await fetch(`https://${host}/${VERSION}/${igUserId}?fields=id,username`, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    const text = await res.text();
    return {
      host,
      ok: res.ok,
      status: res.status,
      // レスポンスにトークンが含まれて漏れることがないよう念のため伏せる。
      // 長さも上限を設けて、想定外の巨大なレスポンスをそのまま返さないようにする
      body: redact(text, accessToken).slice(0, 500),
    };
  } catch (err) {
    return {
      host,
      ok: false,
      status: null,
      body: redact(String(err), accessToken).slice(0, 500),
    };
  }
}

function redact(text: string, accessToken: string): string {
  return text.split(accessToken).join("***REDACTED***");
}
