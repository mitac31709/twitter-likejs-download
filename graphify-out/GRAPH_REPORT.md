# Graph Report - twitter-likejs-download  (2026-12-13)

## Corpus Check
- 78 files · ~60,914 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 986 nodes · 2051 edges · 50 communities (49 shown, 1 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 159 edges (avg confidence: 0.54)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c55afcfa`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- openDateBrowse
- config.js
- media-download.js
- scripts
- Redownload Images with Originals
- db.js
- server.js
- queries.js
- dependencies
- add-exif-to-images.js
- app-context.js
- Following List Generation
- createStateStore
- Word Cloud Generation
- Download Analysis
- migrate-from-json.js
- config.test.js
- Tagging and Uploading
- User Likes Analysis
- app.js
- state-store.js
- download-tweets.js
- state-store.test.js
- twitter-likejs-download
- redownload-status-only.js
- media-check-and-download.js
- capture-likes-api-spec-playwright.js
- package.json
- error-utils.js
- check-success-fail.js
- from-graphql-tweet.test.js
- esc
- api
- renderDashboard
- loadMore
- inspectorMediaHtml
- import-archive.js
- migrations.js
- runtime-context.test.js
- normalize.js
- crawl-followers-you-know.js
- from-graphql-tweet.js
- client.js
- ConcurrencyLimiter

## God Nodes (most connected - your core abstractions)
1. `bind()` - 39 edges
2. `createAppContext()` - 34 edges
3. `resolveConfig()` - 30 edges
4. `scripts` - 27 edges
5. `createStateStore()` - 26 edges
6. `esc()` - 26 edges
7. `ensureEnvLoaded()` - 25 edges
8. `main()` - 23 edges
9. `openDateBrowse()` - 23 edges
10. `createViewerServer()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `createStateStore()` --indirect_call--> `determineErrorType()`  [INFERRED]
  src/lib/state-store.js → src/lib/error-types.js
- `downloadTweet()` --calls--> `toTweetDataJson()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/twitter/normalize.js
- `createViewerQueries()` --indirect_call--> `listErrors()`  [INFERRED]
  src/viewer/queries.js → src/tools/error-utils.js
- `seedTargets()` --calls--> `loadYtdAccountIds()`  [EXTRACTED]
  src/cli/crawl-followers-you-know.js → src/lib/archive-ytd.js

## Import Cycles
- None detected.

## Communities (50 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.05
Nodes (85): BOUNDARY_MIN_MATCHES(), buildLikeExportItems(), CHECKPOINT_TOP_COUNT(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), findBoundaryCutoff(), fs, getTopLikedTweetIds() (+77 more)

### Community 1 - "openDateBrowse"
Cohesion: 0.21
Nodes (21): applyLocation(), clearDateBrowse(), exitDateBrowse(), hideDateLoadPending(), loadNetwork(), openAuthor(), openDateBrowse(), renderNetwork() (+13 more)

### Community 2 - "config.js"
Cohesion: 0.05
Nodes (69): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+61 more)

### Community 3 - "media-download.js"
Cohesion: 0.19
Nodes (19): addOrigToImageUrl(), buildImageUrlCandidates(), createMediaDownloader(), downloadFile(), downloadImageWithFallback(), envPositiveInt(), fs, getDefault() (+11 more)

### Community 4 - "scripts"
Cohesion: 0.07
Nodes (27): scripts, add-exif, all, archive:import, auth:cookie, auth:cookie:rettiwt, browse, check (+19 more)

### Community 5 - "Redownload Images with Originals"
Cohesion: 0.12
Nodes (23): addOrigToImageUrl(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, findImageUrlInMedia(), fs (+15 more)

### Community 6 - "db.js"
Cohesion: 0.13
Nodes (15): Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), openDatabase(), path, { runMigrations }, withTransaction() (+7 more)

### Community 7 - "server.js"
Cohesion: 0.06
Nodes (63): assertSafeFilename(), assertSafeTweetId(), extOf(), fs, IMAGE_EXT, isInsideDir(), isMediaFilename(), kindOf() (+55 more)

### Community 8 - "queries.js"
Cohesion: 0.06
Nodes (50): extractAuthorId(), extractProfileImageUrl(), createFollowGraphRepo(), { getDb }, createTweetsRepo(), engagementCounts(), { extractAuthorId }, { getDb } (+42 more)

### Community 9 - "dependencies"
Cohesion: 0.11
Nodes (19): dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs, playwright (+11 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.16
Nodes (17): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+9 more)

### Community 11 - "app-context.js"
Cohesion: 0.14
Nodes (18): { createAppContext }, main(), { migrateFromJson }, { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader } (+10 more)

### Community 12 - "Following List Generation"
Cohesion: 0.13
Nodes (14): FOLLOWING_JS_FILE, followingAccountIdSet, followingJsText, followingUsernameSet, fs, ID_USERNAME_MAP_FILE, idToUsername, likedUsernameSet (+6 more)

### Community 13 - "createStateStore"
Cohesion: 0.16
Nodes (3): ErrorManager, createTweetErrorsRepo(), createStateStore()

### Community 14 - "Word Cloud Generation"
Cohesion: 0.31
Nodes (12): Counter, Path, Tokenizer, WordCloud, clean_tweet_text(), find_font(), _keep_word(), load_texts() (+4 more)

### Community 15 - "Download Analysis"
Cohesion: 0.18
Nodes (10): DOWNLOADS_DIR, fs, FULL_TWEET_KEYS, LIGHT_TWEET_KEYS, path, STATUS_ONLY_KEYS, STATUS_ONLY_OUTPUT_FILE, statusOnlyTweetIds (+2 more)

### Community 16 - "migrate-from-json.js"
Cohesion: 0.09
Nodes (25): fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs(), checkpointRepo, errorsRepo, fs (+17 more)

### Community 17 - "config.test.js"
Cohesion: 0.29
Nodes (5): assert, { describe, it, beforeEach, afterEach }, fs, os, path

### Community 18 - "Tagging and Uploading"
Cohesion: 0.39
Nodes (3): main(), VLMAgent, WD14Tagger

### Community 19 - "User Likes Analysis"
Cohesion: 0.25
Nodes (7): DOWNLOADS_DIR, fs, OUTPUT_FILE, path, sorted, tweetDirs, userData

### Community 21 - "app.js"
Cohesion: 0.09
Nodes (39): applyDashboardPeriod(), applyGallerySize(), applyImageFit(), applyNetworkLayoutDefaults(), applyTheme(), bind(), bindLightboxSwipe(), canvas (+31 more)

### Community 22 - "state-store.js"
Cohesion: 0.13
Nodes (19): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, formatErrorListItem(), inferClassifyContext() (+11 more)

### Community 24 - "download-tweets.js"
Cohesion: 0.23
Nodes (11): { createAppContext }, downloadTweet(), { ERROR_TYPES, determineErrorType }, formatErrorOutput(), fs, getPendingTweetIds(), loadPlaywrightDiffTweetIds(), main() (+3 more)

### Community 28 - "state-store.test.js"
Cohesion: 0.20
Nodes (9): assert, { createStateStore }, { describe, it, beforeEach, afterEach }, { ERROR_TYPES }, fs, { openDatabase }, os, path (+1 more)

### Community 29 - "twitter-likejs-download"
Cohesion: 0.13
Nodes (14): twitter-likejs-download, Twitter アーカイブ取り込み・フォローグラフ, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ・テスト, ローカルアーカイブビューワー（`npm run browse`） (+6 more)

### Community 30 - "redownload-status-only.js"
Cohesion: 0.13
Nodes (20): toTweetDataJson(), saveTweetRecordsForIds(), CONFIG, downloadTweet(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, { fetchTweetById }, fs (+12 more)

### Community 31 - "media-check-and-download.js"
Cohesion: 0.21
Nodes (12): { createAppContext }, { ERROR_TYPES, determineErrorType }, fs, getRecordedMediaSkipReason(), getTweetIds(), loadFailedMedia(), main(), mediaFailureKey() (+4 more)

### Community 32 - "capture-likes-api-spec-playwright.js"
Cohesion: 0.22
Nodes (12): _cfg, { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle }, main(), parseArgs(), parseLikesUrl() (+4 more)

### Community 33 - "package.json"
Cohesion: 0.20
Nodes (9): author, description, engines, node, keywords, license, name, type (+1 more)

### Community 34 - "error-utils.js"
Cohesion: 0.26
Nodes (12): args, clearAllErrors(), clearError(), { createAppContext }, { ERROR_TYPES }, listErrors(), main(), printReclassifyResult() (+4 more)

### Community 35 - "check-success-fail.js"
Cohesion: 0.22
Nodes (9): processBatch(), { renderStatusLines, clearStatusPanel }, { createAppContext }, { ERROR_TYPES }, fs, { logSticky, clearStatusPanel }, main(), path (+1 more)

### Community 36 - "from-graphql-tweet.test.js"
Cohesion: 0.16
Nodes (14): unwrapTweetResult(), deepCollectValues(), extractCursor(), extractTweetIdsFromLikesResponse(), extractTweetsFromLikesResponse(), { fromGraphqlTweet, unwrapTweetResult }, normalizeTweetId(), pickRawTweetResultFromEntry() (+6 more)

### Community 37 - "esc"
Cohesion: 0.20
Nodes (19): applyDateBounds(), authorCardHtml(), avatarHtml(), engagementMeta(), errorRowHtml(), esc(), feedCardHtml(), fmtCount() (+11 more)

### Community 38 - "api"
Cohesion: 0.21
Nodes (14): api(), cellPreview(), cellTitle(), collectLightboxItems(), dashboardQueryString(), loadAdjacentDate(), loadDashboard(), loadDayTweets() (+6 more)

### Community 39 - "renderDashboard"
Cohesion: 0.24
Nodes (14): bindDashboardCharts(), dashboardGranularityMeta(), dashboardPeriodLabel(), dashboardPersonality(), dashboardSeriesStats(), dashboardSourceRows(), drawBarChart(), drawDashboardChart() (+6 more)

### Community 40 - "loadMore"
Cohesion: 0.25
Nodes (11): appendNewItems(), bindLoadMoreObserver(), ensureListShell(), feedDateSepHtml(), galleryItemHtml(), insertFeedItems(), loadMore(), maybePrefetchMore() (+3 more)

### Community 41 - "inspectorMediaHtml"
Cohesion: 0.29
Nodes (11): bindMediaMeta(), fmtBytes(), fmtDims(), fmtDuration(), inspectorMediaHtml(), matchMediaItem(), mediaDetailParts(), mediaHoverText() (+3 more)

### Community 42 - "import-archive.js"
Cohesion: 0.16
Nodes (20): backfillAuthorIds(), { createAppContext }, {
  discoverArchiveDir,
  findArchiveDataDir,
  loadYtdAccountIds,
  loadYtdFirstObject,
}, { extractAuthorIdFromDetailsJson }, fs, importArchive(), main(), path (+12 more)

### Community 43 - "migrations.js"
Cohesion: 0.38
Nodes (10): currentVersion(), migrateToV2(), migrateToV3(), migrateToV4(), migrateToV5(), migrateToV6(), migrateToV7(), repairReversedPrependedLikes() (+2 more)

### Community 44 - "runtime-context.test.js"
Cohesion: 0.20
Nodes (9): createStatusPanel(), assert, { createAppContext }, { createMediaDownloader }, { createStatusPanel }, { describe, it, beforeEach, afterEach }, fs, os (+1 more)

### Community 45 - "normalize.js"
Cohesion: 0.24
Nodes (8): { fromGraphqlTweet, unwrapTweetResult }, fromTwitterScraper(), cookieHeaderToPairs(), createScraperProvider(), _default, { fromTwitterScraper }, { readCookieFromEnv }, { Scraper }

### Community 46 - "crawl-followers-you-know.js"
Cohesion: 0.07
Nodes (47): crawlOne(), { createAppContext }, { createFollowGraphRepo }, {
  DEFAULT_COUNT,
  DEFAULT_QUERY_ID,
  loadSpec,
  fetchFollowersYouKnowPage,
}, fs, { loadGraphqlCookies, sleep }, { loadYtdAccountIds }, main() (+39 more)

### Community 49 - "from-graphql-tweet.js"
Cohesion: 0.42
Nodes (8): fromGraphqlTweet(), mapGraphqlMedia(), mediaListFromLegacy(), parseTwitterDate(), pickAuthor(), pickBestVideoVariant(), pickNoteTweetText(), toCount()

### Community 50 - "client.js"
Cohesion: 0.24
Nodes (9): { createRettiwtProvider }, { createScraperProvider }, createTwitterClient(), _default, fromRettiwt(), createRettiwtProvider(), _default, { fromRettiwt } (+1 more)

## Knowledge Gaps
- **400 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+395 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `resolveConfig()` connect `config.js` to `fetch-likes-api-direct.js`, `capture-likes-api-spec-playwright.js`, `db.js`, `server.js`, `add-exif-to-images.js`, `app-context.js`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `config.js`, `media-download.js`, `check-success-fail.js`, `error-utils.js`, `db.js`, `import-archive.js`, `runtime-context.test.js`, `createStateStore`, `crawl-followers-you-know.js`, `client.js`, `download-tweets.js`, `media-check-and-download.js`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Why does `ensureEnvLoaded()` connect `config.js` to `fetch-likes-api-direct.js`, `capture-likes-api-spec-playwright.js`, `db.js`, `server.js`, `add-exif-to-images.js`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `bind()` (e.g. with `onCanvasClick()` and `onDateBrowseWheel()`) actually correct?**
  _`bind()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Are the 9 inferred relationships involving `createStateStore()` (e.g. with `state-store.js` and `.addError()`) actually correct?**
  _`createStateStore()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _400 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05025712949976625 - nodes in this community are weakly interconnected._