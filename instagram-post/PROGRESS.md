# 進捗サマリー（次のセッション用）

このファイルは、セッションをまたいで作業を再開できるようにするための引き継ぎメモ。
次にこのプロジェクトの続きを依頼するときは、このファイルの内容を伝えれば続きから進められる。

## リポジトリ・デプロイ構成
- GitHubリポジトリ: `yoshi-5772/my-first-project`（`instagram-post/` サブディレクトリ内に実装）
- Vercelプロジェクト: チーム`golot`配下、Root Directory = `instagram-post`
- 棚卸しアプリ（リポジトリ直下`index.html`）とは別ドメイン・別ホスティング（GitHub Pages）で共存

## 実装済み機能
- Next.js (App Router) + TypeScript + Tailwind CSS
- パスワード認証（`middleware.ts` + Cookie、`APP_PASSWORD`で保護）
- 写真加工（`lib/imageEnhance.ts`）: 4:5クロップ、写真ごとに測って足りない分だけ補う控えめな補正（暗い写真だけ明るく・白飛びさせない・くすんだ色だけ鮮やかに）、JPEG圧縮。「加工あり／加工なし」を選んで投稿できる
- キャプション生成（`app/api/generate-caption`、本体は`lib/caption.ts`）: Claude API（`claude-opus-5-5`、公式SDK）で日本語・英語キャプション＋ハッシュタグ5個を生成。料理の見立てを画面に表示、決まりの自動チェック＋1回の自動作り直し、お店メモ（`/notes`）から店の情報を読み込む（詳細はREADME「キャプション生成の仕組み」）
  - お店の公式発信トーン（です・ます調、来店意欲を誘う文章）
  - ハッシュタグは盛岡/岩手系＋ステーキ系を必須、残り3個は写真内容に関連
  - 店舗の特徴（デミグラス4〜5日仕込み・胡椒4種調合、隠れ家的、カウンター8席+2階テーブル席、
    ワイン/日本酒、お弁当対応、希少部位「はと肉」、2週間熟成ステーキソース、自家製フレンチドレッシング、
    炭火焼き）は**お店メモ（`/notes`画面）**でお店の人が自分で編集できる。写真の料理が条件に合う時だけ・
    ときどき（3〜4回に1回程度）・最大1つだけ触れるよう指示。「毎回必ず」「期限つき」のメモも作れる
- キャプション短縮ボタン（`app/api/shorten-caption`）
- 写真アップロード（`app/api/upload` → Vercel Blob、Public設定で接続済み）
- Instagram投稿（`app/api/publish`）: media作成→status_codeポーリング→media_publish、実行前に確認ダイアログ
  （取り消し不可の明示・二重送信ガード）
- アクセストークン自動リフレッシュ（`app/api/refresh-token` + Vercel Cron）
- 下書き自動保存（localStorage）、投稿文まるごとコピー機能
- UIコンポーネント: `PhotoStep`（撮影/選択+キーワード）, `DraftEditor`（キャプション編集+作り直す+短くする+コピー）,
  `ConfirmDialog`
- 【実装完了】写真プール＋自動下書き＋メール承認（詳細はREADME.mdの同名セクション参照）
  - `/pool`画面: 写真＋キーワードをプールに追加・一覧・削除、自動下書き作成時刻の設定（デフォルト23:00 JST）
  - `/api/auto-draft`（`CRON_SECRET`保護、`vercel.json`で1日1回23:00 JST固定のVercel Cron登録済み）:
    設定時刻を過ぎていて今日未実行ならプールからランダムに1枚選出→キャプション自動生成→下書き保存→
    Resendでメール通知。プールが空ならスキップメール
  - `/draft/[token]`: メール内リンクからCookie認証なしで開ける確認・編集・投稿画面（トークン自体が認証）
  - Vercel Hobbyプランはcronが1日1回までのため、23:00より後の時刻に変更した場合は組み込みcronだけでは
    反応しない。より正確な時刻に対応させたい場合は外部の無料`cron-job.org`等で`/api/auto-draft`を
    15〜30分おきに叩く運用が必要（README参照、未設定）
  - 併せてキャプション生成・Instagram投稿・投稿文組み立てのロジックを`lib/caption.ts`・`lib/instagram.ts`・
    `lib/postText.ts`に切り出し、手動投稿フローと自動下書きフローの両方から共有するようリファクタリング済み

## 環境変数の設定状況（Vercel）
- `APP_PASSWORD` 設定済み
- `ANTHROPIC_API_KEY` 設定済み・動作確認済み
- `BLOB_READ_WRITE_TOKEN` Blob Store接続済み（Public）
- `CRON_SECRET` 設定済み
- `IG_USER_ID` 設定済み（`17841426498082079` = steak_golot）
- `IG_ACCESS_TOKEN` 設定済み（統合ログインのシステムユーザーアクセストークン、無期限）
- `IG_TOKEN_IS_PERMANENT` = `true`（無期限トークンのため自動リフレッシュを無効化）
- `IG_GRAPH_HOST` 未設定（既定の`graph.facebook.com`で正常動作するため設定不要）
- `RESEND_API_KEY` 設定済み
- `RESEND_FROM_EMAIL` 設定済み
- `NOTIFY_EMAIL` 設定済み

## Instagram連携（2026-11-30 完了・投稿成功済み）
Meta for Developersへの登録を阻んでいた「普段使っていないデバイス」の警告は、Facebookアカウントを
数か月寝かせたことで解消した（アカウントの利用実績不足が原因だったと考えられる）。

現在の構成:

- アプリ名: **golot-post**（Meta for Developers）／ビジネスポートフォリオ「盛岡市　熟成肉のステーキ　Golot」
- 認証方式: **統合ログイン（システムユーザーアクセストークン）**。Metaが新規アプリでの
  「Instagramログイン方式」を廃止したため、これしか選べない。トークンは**無期限**
- APIホスト: **`graph.facebook.com`**（`graph.instagram.com`は401になる。`/api/ig-check`で検証済み）
- Instagramアカウント: `steak_golot`（Instagramテスターとして承認済み）
- アプリのURL: **https://my-first-project-beta-sandy.vercel.app**
  （Vercelプロジェクト名は`my-first-project`。`golot-post`ではないので注意）

発行手順でつまずいた点は README.md の「Instagramアクセストークンの発行手順とつまずきやすいポイント」
に記録済み。特に、認証ポップアップがループする場合はSafariの「サイト越えトラッキングを防ぐ」が原因。

接続確認は `/api/ig-check` をアプリにログインした状態で開く（`recommendedHost`が使うべきホスト）。

## 次にやること
1. 写真プール（`/pool`）に写真をためて、毎晩23時の自動下書き→メール通知→`/draft/[token]`からの
   承認投稿という半自動フローを一度通しで検証する（手動投稿フローは検証済み）
2. 時刻をデフォルト（23:00 JST）以外にしたい場合はcron-job.org等の外部Cron設定（任意・README参照）
3. キャプションの文面は実際の投稿を見ながら育てていく。お店の情報はお店メモ（`/notes`）で、
   書き口のバリエーションは`lib/caption.ts`の`WRITING_ANGLES`、部位の知識は`lib/meatKnowledge.ts`
4. お店メモ画面の「過去の投稿を分析する」を一度実行し、できたまとめを読んで違うところを直す
5. モデルを`claude-opus-5-5`に上げたので、数日使ったらAnthropicのコンソールで実際の料金を確認する
   （Vercelのログにも1回ごとの使用トークン数が出る）
