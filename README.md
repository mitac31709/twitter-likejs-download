# twitter-likejs-download

X (Twitter) のいいね一覧を同期し、ツイートメタデータとメディアをローカルに保存・閲覧できる Node.js プロジェクトです。

## 動作要件

- **Node.js 22 以上**（`better-sqlite3@13` / `rettiwt-api@7.2` の要件）
- パッケージ管理: `pnpm`（推奨）または `npm`

## セットアップ

1. `cp .env.example .env` を作成し、認証情報を設定
2. `cp config.example.json config.json`（ダウンロード間隔など非秘密の設定）
3. 依存インストール: `pnpm install`（または `npm install`）
4. Playwright ブラウザ導入（初回・Playwright 更新時）: `npx playwright install chromium`
5. Cookie 取得（初回・期限切れ時）:
   - Cookie のみ: `npm run auth:cookie`（ブラウザで X にログイン → `cookies.txt` 出力）
   - Cookie + Rettiwt / GraphQL 用キー同時出力: `npm run auth:cookie:rettiwt`
6. 既存データがある場合: `npm run db:migrate`

### 必須の環境変数（`.env`）

| 変数 | 説明 |
|------|------|
| `X_HANDLE` | いいね URL 用スクリーン名（@ なし） |
| `TWITTER_COOKIE` または `TWITTER_COOKIE_FILE` | ブラウザから取得した Cookie |

### 任意

| 変数 | 説明 |
|------|------|
| `RETTIWT_API_KEY` / `RETTIWT_API_KEY_FILE` | GraphQL 直接取得・Rettiwt 用キー（`npm run auth:cookie:rettiwt` または `npm run likes:export-rettiwt-key` で生成可） |
| `SQLITE_DB_PATH` | DB パス（既定: `data/tweets.db`） |
| `PLAYWRIGHT_PROFILE_DIR` | Playwright 永続プロファイル（既定: `.playwright-twitter-profile`） |
| `VIEWER_HOST` / `VIEWER_PORT` | ローカルビューワーの待受アドレス / ポート（既定: `0.0.0.0` / `3847`） |
| `DOWNLOAD_FAILED_RETRY_LIMIT` | `npm run download` で failed を再試行する上限（既定: 200） |
| `MEDIA_DOWNLOAD_CONCURRENCY` | メディア同時 DL 数（既定: 6） |
| `MEDIA_DOWNLOAD_BATCH_SIZE` | メディア処理バッチサイズ（既定: 24） |
| `MEDIA_DOWNLOAD_GAP_MS` | メディアリクエスト間隔 ms（既定: 0） |
| `MEDIA_DOWNLOAD_SAVE_FAILED_EVERY` | 失敗記録のバッチ保存間隔（既定: 5） |
| `MEDIA_DOWNLOAD_VERBOSE` | `1` でファイル単位ログ |

### 設定の優先順位

1. コード内の既定値
2. `config.json` の `downloadSettings`（非秘密の間隔など）
3. `.env` / 環境変数（認証・パス・ビューワー・メディア調整）
4. CLI 引数（いいね同期ツールの `--limit` など）

秘密情報は `.env` に置き、`config.json` は `downloadSettings` のみにしてください。

## 典型的なワークフロー

```bash
# 1. いいね一覧を取得（like.js 配置、または GraphQL 直接同期）
npm run likes:api-direct:until-boundary

# 2. 整合チェック → like.js 同期 → ツイート取得 → メディア DL → EXIF 付与
npm run all

# 3. ローカルビューワーを起動して閲覧
npm run browse

# 処理状況・エラー確認 / 失敗一括リセット
npm run status
npm run errors
npm run errors -- retry-all
```

`npm run download`（および `npm run all`）開始時に `like.js` を読み、未登録の tweetId だけを `liked_tweets` に追加します。

## ローカルアーカイブビューワー（`npm run browse`）

SQLite に保存したツイートと `downloads/` のメディアをブラウザから閲覧できます。既定では `0.0.0.0:3847` で待ち受けるため、同一 LAN や Tailscale 経由でスマートフォン等からもアクセスできます（ローカル限定にする場合は `.env` で `VIEWER_HOST=127.0.0.1`）。

主な機能:

- **いいねフィード / ギャラリー**: 全文検索、日付ピッカー・日付前後ナビゲーション（JST）、フォロー状態フィルタ、エンゲージメント順ソート（いいね / RT / リプライ / 表示回数）、フル解像度画像表示・contain モード、アカウントアイコン表示、インスペクターからのツイート URL コピー、ダークモード、モバイル対応
- **ダッシュボード**: 期間指定と日 / 週 / 年（JST）粒度のいいね推移・統計
- **アカウント一覧 / プロフィール**: `users` テーブル集計による一覧と個別プロフィール・メディア一覧
- **フォローネットワーク**: 相互フォローネットワークの可視化（アーカイブ所有者を中央固定、片思いフォローの方向別表示/非表示、サークル内フォロワー数 / フォロー数ランキング、ノードドラッグ・レイアウト一時停止）
- **DB ブラウザ**: テーブル一覧の閲覧と読み取り専用 SQL の実行

## Twitter アーカイブ取り込み・フォローグラフ

Twitter 公式データアーカイブのフォロー関係や、フォロー中アカウント同士のつながり（`FollowersYouKnow`）を取り込んでビューワーに反映できます。

```bash
# 公式アーカイブのフォロー関係・プロフィール情報を取り込む
npm run archive:import

# FollowersYouKnow をクロールして保存（仕様更新が必要な場合は capture-spec）
npm run follow-graph:crawl
npm run follow-graph:rank
npm run follow-graph:capture-spec
```

## データ保存

- **SQLite** (`data/tweets.db`): いいね ID、処理状態、エラー、ツイート JSON（正規化）、ユーザー集計、フォローグラフ
- **downloads/**: メディアファイルと `tweet-data.json`（互換用）
- **like.js**: Twitter エクスポート由来（git 管理外）。手動更新または同期ツールでマージ

## いいね同期

| 方式 | コマンド | 備考 |
|------|---------|------|
| GraphQL 直接（差分） | `npm run likes:api-direct` / `npm run likes:api-direct:until-boundary` | ツイート詳細（本文・ユーザー・メディア）も `tweets` テーブルへ保存し、新着順を維持 |
| GraphQL 仕様再取得 | `npm run likes:capture-spec` | X の仕様変更で `queryId` / `features` が変わった際に Playwright で再取得 |
| like.js（手動） | エクスポートの `like.js` を配置後 `npm run all` | フルアーカイブ取り込み向け |
| Playwright | `npm run likes:playwright` | 補助（ブラウザ経由の差分取得） |
| Rettiwt | `npm run likes:rettiwt` | 補助（`rettiwt-api` 経由） |

## 鍵アカウントのツイート

ログイン Cookie が必須です。**フォロー承認済み**の鍵アカウントのツイートのみ取得できます（ブラウザで見える範囲と同じ）。

## ライブラリ・テスト

ツイート取得は `@the-convocation/twitter-scraper`（主）+ `rettiwt-api`（予備）のアダプタを使用します。

```bash
# プロバイダごとの取得比較
npm run twitter:spike -- 1234567890123456789

# 自動テストの実行
npm test
```

## セキュリティ

- `.env` / `config.json` / `cookies.txt` / `rettiwt-api-key.txt` は git に含めない
- 公開前に `git log -p -- config.json` で履歴に秘密情報がないか確認

## Hydrus 連携（`ToHydrus/`）

Hydrus へタグ付けする補助スクリプト（`AddTag+UpToHydrus.py` / `check.py`）の API キーは、コードではなく `.env`（または環境変数）から読み込みます。

- `HYDRUS_API_KEY`（必須）: Hydrus の設定画面で発行した API キー
- `HYDRUS_API_URL`（任意）: 接続先 URL（既定: `http://localhost:45869`）

公開用に旧バージョンの直書きキーは除去しています。利用前に `.env` に新しいキーを設定してください。

## ビューアの「データ取得」パネル（任意・Linux + systemd user 環境向け）

ローカルビューア（`npm run browse`）のダッシュボードに「データ取得」パネルを表示し、ブラウザからいいね同期・ツイート取得を起動できます。

- **実行方式**: ビューアを動かしている Linux マシン上の `systemd-run --user` から `src/viewer/job-runner.js` を起動し、SSH 経由でリモート PC（Windows 想定）の `npm run` を実行します。完了後にリモートの `data/tweets.db`（＋WAL）を取得して WAL を畳み込み、古い DB を最大2世代バックアップしたうえで差し替え、ビューアの user サービスを再起動します。
- **有効条件**: プロジェクトルートに `job-token` ファイルを置いたときだけ有効です（置かなければ API は 503 を返す fail-closed 仕様）。`job-token` は `.gitignore` 済みです。生成例:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > job-token
  chmod 600 job-token
  ```
  パネル開始時に入力したトークンはブラウザの `localStorage` に保存され、リクエストヘッダ `x-job-token` として送られます。
- **必要な `.env` 設定**:
  - `VIEWER_JOBS_SSH_HOST`: リモート PC の SSH 接続先（`~/.ssh/config` の Host 名など）
  - `VIEWER_JOBS_REMOTE_DIR`: リモート PC 上のプロジェクトディレクトリ（例: `E:/Prog/twitter-likejs-download`）
  - 任意: `VIEWER_JOBS_SERVICE_NAME`（既定: `twitter-likes-viewer.service`）、`VIEWER_JOBS_HEALTH_URL`（既定: `http://localhost:3847/api/stats`）
- **リモート PC 側の前提**: OpenSSH サーバーで `ssh`・`scp -O` がパスワードレスで通ること、リモート側に `.env` / Cookie / `like.js` などの認証情報が設定済みで、手動で `npm run likes:api-direct:until-boundary` や `npm run all` が動くこと。
- **セキュリティ注意**: ビューア本体はログイン認証を持たず、既定では LAN / Tailscale からもアクセス可能です。信頼できるネットワーク内でのみ起動してください。外部ネットワークへ公開（ポート転送や公開プロキシ等）しないでください。
