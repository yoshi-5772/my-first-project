import { getJson, putJson } from "./blobStore";

// このアプリから投稿したものの記録。
// 過去の投稿から「お店の人の書き方」を学ぶとき、AIが書いた投稿まで手本にすると
// AIの癖を自分で学び直してしまうため、ここに記録したものは分析から外す。

const PATH = "settings/app-published.json";

interface AppPublishedRecord {
  mediaIds: string[];
  permalinks: string[];
}

// 記録の仕組みを入れる前に、このアプリから投稿したもの
const PUBLISHED_BEFORE_RECORDING = ["https://www.instagram.com/p/DgW3tFnjCPf/"];

export async function recordAppPublished(mediaId: string, permalink: string | null): Promise<void> {
  const current = (await getJson<AppPublishedRecord>(PATH)) ?? { mediaIds: [], permalinks: [] };
  const next: AppPublishedRecord = {
    mediaIds: [...new Set([...current.mediaIds, mediaId])],
    permalinks: permalink
      ? [...new Set([...current.permalinks, normalizePermalink(permalink)])]
      : current.permalinks,
  };
  await putJson(PATH, next);
}

export async function getAppPublished(): Promise<{ mediaIds: Set<string>; permalinks: Set<string> }> {
  // 記録が読めなくても分析自体は続けられるよう、そのときは記録前の分だけで判定する
  const record = await getJson<AppPublishedRecord>(PATH).catch((err) => {
    console.error("[appPublished] failed to read record", err);
    return null;
  });
  return {
    mediaIds: new Set(record?.mediaIds ?? []),
    permalinks: new Set([...(record?.permalinks ?? []), ...PUBLISHED_BEFORE_RECORDING].map(normalizePermalink)),
  };
}

export function normalizePermalink(permalink: string): string {
  return permalink.replace(/\/+$/, "") + "/";
}
