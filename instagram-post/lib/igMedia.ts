import { GRAPH_BASE } from "./instagram";

// 過去の投稿をInstagramから読み出す（新しい順）

export interface IgPost {
  id: string;
  caption: string;
  timestamp: string;
  permalink: string;
  /** 取得できない設定のアカウントではnull */
  likeCount: number | null;
  commentsCount: number | null;
}

const PAGE_SIZE = 100;
const BASE_FIELDS = "id,caption,timestamp,permalink";
const ENGAGEMENT_FIELDS = "like_count,comments_count";

interface MediaPage {
  data?: Array<{
    id: string;
    caption?: string;
    timestamp?: string;
    permalink?: string;
    like_count?: number;
    comments_count?: number;
  }>;
  paging?: { cursors?: { after?: string }; next?: string };
}

export type FetchPostsResult = { ok: true; posts: IgPost[] } | { ok: false; status: number | null };

export async function fetchRecentPosts(
  igUserId: string,
  accessToken: string,
  max: number,
): Promise<FetchPostsResult> {
  // いいね数・コメント数は権限の都合で取れないことがあるので、だめなら外して取り直す
  const withEngagement = await fetchPages(igUserId, accessToken, max, `${BASE_FIELDS},${ENGAGEMENT_FIELDS}`);
  if (withEngagement.ok) return withEngagement;
  console.warn("[igMedia] retrying without engagement fields", withEngagement.status);
  return fetchPages(igUserId, accessToken, max, BASE_FIELDS);
}

async function fetchPages(
  igUserId: string,
  accessToken: string,
  max: number,
  fields: string,
): Promise<FetchPostsResult> {
  const posts: IgPost[] = [];
  let after: string | undefined;
  try {
    while (posts.length < max) {
      const url = new URL(`${GRAPH_BASE}/${igUserId}/media`);
      url.searchParams.set("fields", fields);
      url.searchParams.set("limit", String(PAGE_SIZE));
      if (after) url.searchParams.set("after", after);
      const res = await fetch(url, {
        headers: { authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!res.ok) {
        console.error("[igMedia] fetch failed", res.status, await res.text().catch(() => ""));
        return { ok: false, status: res.status };
      }
      const page = (await res.json()) as MediaPage;
      for (const m of page.data ?? []) {
        posts.push({
          id: m.id,
          caption: m.caption ?? "",
          timestamp: m.timestamp ?? "",
          permalink: m.permalink ?? "",
          likeCount: typeof m.like_count === "number" ? m.like_count : null,
          commentsCount: typeof m.comments_count === "number" ? m.comments_count : null,
        });
      }
      after = page.paging?.cursors?.after;
      // 次のページがなければ終わり
      if (!page.paging?.next || !after || (page.data ?? []).length === 0) break;
    }
  } catch (err) {
    console.error("[igMedia] request failed", err);
    return { ok: false, status: null };
  }
  return { ok: true, posts: posts.slice(0, max) };
}
