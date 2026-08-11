# twitter-likejs-download

X (Twitter) のいいね一覧を同期し、ツイートメタデータとメディアをローカルに保存する Node.js プロジェクトです。

## セットアップ

1. `cp .env.example .env` を作成し、認証情報を設定
2. `cp config.example.json config.json`（ダウンロード間隔など非秘密の設定）
3. `npm install`
4. Cookie 取得（初回・期限切れ時）: `npm run auth:cookie`（ブラウザで X にログイン → `cookies.txt` 出力）
5. 既存データがある場合: `npm run db:migrate`

### 必須の環境変数（`.env`）

| 変数 | 説明 |
|------|------|
| `X_HANDLE` | いいね URL 用スクリーン名（@ なし） |
| `TWITTER_COOKIE` または `TWITTER_COOKIE_FILE` | ブラウザから取得した Cookie |

### 任意

| 変数 | 説明 |
|------|------|
| `RETTIWT_API_KEY` / `RETTIWT_API_KEY_FILE` | 補助ツール用（Playwright から `npm run likes:export-rettiwt-key` で生成可） |
| `SQLITE_DB_PATH` | DB パス（既定: `data/tweets.db`） |
| `PLAYWRIGHT_PROFILE_DIR` | Playwright 永続プロファイル（既定: `.playwright-twitter-profile`） |
| `DOWNLOAD_FAILED_RETRY_LIMIT` | `npm run download` で failed を再試行する上限（既定: 200） |
| `MEDIA_DOWNLOAD_CONCURRENCY` | メディア同時 DL 数（既定: 6） |
| `MEDIA_DOWNLOAD_BATCH_SIZE` | メディア処理バッチサイズ（既定: 24） |
| `MEDIA_DOWNLOAD_GAP_MS` | メディアリクエスト間隔 ms（既定: 0） |
| `MEDIA_DOWNLOAD_SAVE_FAILED_EVERY` | 失敗記録のバッチ保存間隔（既定: 5） |
| `MEDIA_DOWNLOAD_VERBOSE` | `1` でファイル単位ログ |

### 設定の優先順位

1. コード内の既定値
2. `config.json` の `downloadSettings`（非秘密の間隔など）
3. `.env` / 環境変数（認証・パス・メディア調整）
4. CLI 引数（いいね同期ツールの `--limit` など）

秘密情報は `.env` に置き、`config.json` は `downloadSettings` のみにしてください。

## 典型的なワークフロー

```bash
# 1. Twitter データアーカイブの like.js をプロジェクトルートに置く（手動更新）
# 2. 整合チェック → like.js 同期 → ツイート取得 → メディア DL
npm run all

# 処理状況
npm run status
npm run errors
```

`npm run download`（および `npm run all`）開始時に `like.js` を読み、未登録の tweetId だけを `liked_tweets` に追加します。

## データ保存

- **SQLite** (`data/tweets.db`): いいね ID、処理状態、エラー、ツイート JSON（正規化）
- **downloads/**: メディアファイルと `tweet-data.json`（互換用）
- **like.js**: Twitter エクスポート由来（git 管理外）。手動で置き換えて更新する

## いいね同期

| 方式 | コマンド | 備考 |
|------|---------|------|
| like.js（手動・主） | エクスポートの `like.js` を配置後 `npm run all` | 推奨ワークフロー |
| Playwright | `npm run likes:playwright` | 補助（差分取得） |
| GraphQL 直接 | `npm run likes:api-direct` | 補助 |
| Rettiwt | `npm run likes:rettiwt` | 補助（Node 22 推奨） |

## 鍵アカウントのツイート

ログイン Cookie が必須です。**フォロー承認済み**の鍵アカウントのツイートのみ取得できます（ブラウザで見える範囲と同じ）。

## ライブラリ

ツイート取得は `@the-convocation/twitter-scraper`（主）+ `rettiwt-api`（予備）のアダプタを使用。比較:

```bash
npm run twitter:spike -- 1234567890123456789
```

## セキュリティ

- `.env` / `config.json` / `cookies.txt` は git に含めない
- 公開前に `git log -p -- config.json` で履歴に秘密情報がないか確認
