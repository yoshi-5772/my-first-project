"use client";

import { useEffect, useState } from "react";
import { STYLE_GUIDE_MAX, type StyleProfile } from "@/lib/styleProfileModel";

const ANALYZE_ERRORS: Record<string, string> = {
  ig_fetch_failed: "Instagramから投稿を読み込めませんでした。少し時間をおいてお試しください。",
  no_posts: "分析できる投稿が見つかりませんでした（キャプションのある投稿が必要です）。",
  analysis_failed: "分析に失敗しました。もう一度お試しください。",
};

// 過去の投稿から「お店らしい書き方」を学ぶ機能の画面部分（お店メモ画面の中に置く）
export default function StyleSection() {
  const [profile, setProfile] = useState<StyleProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [confirmReanalyze, setConfirmReanalyze] = useState(false);
  const [guide, setGuide] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/style");
        if (!res.ok) throw new Error();
        const json = await res.json();
        setProfile(json.profile);
        setGuide(json.profile?.guide ?? "");
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleAnalyze() {
    // 手直しした内容が上書きされるので、分析し直すときは2回押してもらう
    if (profile && !confirmReanalyze) {
      setConfirmReanalyze(true);
      return;
    }
    setConfirmReanalyze(false);
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const res = await fetch("/api/style/analyze", { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.profile) {
        setAnalyzeError(ANALYZE_ERRORS[json?.error] ?? ANALYZE_ERRORS.analysis_failed);
        return;
      }
      setProfile(json.profile);
      setGuide(json.profile.guide);
    } catch {
      setAnalyzeError(ANALYZE_ERRORS.analysis_failed);
    } finally {
      setAnalyzing(false);
    }
  }

  async function save(next: { guide: string; enabled: boolean }) {
    setSaving(true);
    setSaveError(false);
    setSaved(false);
    try {
      const res = await fetch("/api/style", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!res.ok) throw new Error();
      const json = await res.json();
      setProfile(json.profile);
      setGuide(json.profile.guide);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  const guideChanged = profile !== null && guide.trim() !== profile.guide;

  return (
    <section className="bg-card rounded-2xl shadow-sm p-5 space-y-4">
      <h2 className="text-base font-bold">過去の投稿から学んだ書き方</h2>
      <p className="text-sm text-neutral-600">
        これまでのInstagramの投稿を読み込んで、お店らしい口調や構成、反応が良かった投稿の特徴をまとめます。
        まとめはキャプションを作るたびに参考にされます（お店の決まりのほうが優先されます）。
        このアプリから投稿したものは、AIが書いた文章なので分析に含めません。
      </p>

      {loading && <p className="text-sm text-neutral-500">読み込み中...</p>}
      {loadError && (
        <p role="alert" className="text-sm text-danger">
          ⚠ 読み込みに失敗しました。ページを再読み込みしてください。
        </p>
      )}

      {analyzing ? (
        <div className="flex items-center gap-2 text-sm text-neutral-500 py-2" aria-live="polite">
          <span className="inline-block h-4 w-4 rounded-full border-2 border-accent border-t-transparent animate-spin" />
          過去の投稿を読んでいます...（1分ほどかかります。この画面を開いたままお待ちください）
        </div>
      ) : (
        !loading &&
        !loadError && (
          <button
            type="button"
            onClick={handleAnalyze}
            className={`w-full min-h-11 rounded-xl font-bold py-3 ${
              profile
                ? confirmReanalyze
                  ? "border border-danger text-danger"
                  : "border border-neutral-300 text-neutral-700"
                : "bg-accent text-white"
            }`}
          >
            {!profile
              ? "過去の投稿を分析する"
              : confirmReanalyze
                ? "手直しした内容は上書きされます。分析し直す"
                : "分析し直す"}
          </button>
        )
      )}

      {analyzeError && (
        <p role="alert" className="text-sm text-danger">
          ⚠ {analyzeError}
        </p>
      )}

      {profile && !analyzing && (
        <div className="space-y-4">
          <p className="text-xs text-neutral-500">
            {new Date(profile.analyzedAt).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}に
            {profile.analyzedPostCount}件の投稿を分析
          </p>

          <div className="space-y-1">
            <p className="text-sm font-medium text-neutral-700">キャプション作成に使う？</p>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1">
              {[
                { value: true, label: "使う" },
                { value: false, label: "使わない" },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={profile.enabled === opt.value}
                  disabled={saving}
                  onClick={() => profile.enabled !== opt.value && save({ guide: profile.guide, enabled: opt.value })}
                  className={`min-h-11 rounded-lg text-sm font-medium ${
                    profile.enabled === opt.value ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="style-guide" className="text-sm font-medium text-neutral-700">
              まとめ（違うところは直せます）
            </label>
            <textarea
              id="style-guide"
              value={guide}
              maxLength={STYLE_GUIDE_MAX}
              onChange={(e) => setGuide(e.target.value)}
              rows={12}
              className="w-full text-sm leading-relaxed rounded-xl border border-neutral-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {saveError && (
              <p role="alert" className="text-sm text-danger">
                ⚠ 保存に失敗しました。もう一度お試しください。
              </p>
            )}
            <button
              type="button"
              onClick={() => save({ guide, enabled: profile.enabled })}
              disabled={!guideChanged || saving || !guide.trim()}
              className="w-full min-h-11 rounded-xl bg-accent text-white font-bold py-3 disabled:opacity-40"
            >
              {saving ? "保存中..." : saved ? "保存しました ✓" : "まとめを保存"}
            </button>
          </div>

          {profile.examples.length > 0 && (
            <details className="rounded-xl border border-neutral-200 p-3">
              <summary className="text-sm font-medium text-neutral-700 cursor-pointer min-h-11 flex items-center">
                お手本にしている過去の投稿（{profile.examples.length}件）
              </summary>
              <ul className="mt-2 space-y-3">
                {profile.examples.map((ex, i) => (
                  <li key={i} className="text-sm text-neutral-700 whitespace-pre-wrap border-t border-neutral-100 pt-3">
                    {ex}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
