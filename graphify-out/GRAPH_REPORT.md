# Graph Report - twitter-likejs-download  (2026-08-16)

## Corpus Check
- 67 files · ~42,087 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 798 nodes · 1585 edges · 47 communities (46 shown, 1 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 132 edges (avg confidence: 0.55)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7db274a1`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- fetch-likes-playwright.js
- error-utils.js
- media-download.js
- scripts
- Redownload Images with Originals
- migrate-from-json.js
- server.js
- import-archive.js
- dependencies
- add-exif-to-images.js
- db.js
- Following List Generation
- createStateStore
- Word Cloud Generation
- Download Analysis
- state-store.js
- config.test.js
- Tagging and Uploading
- User Likes Analysis
- app.js
- error-manager.js
- app-context.js
- state-store.test.js
- twitter-likejs-download
- redownload-status-only.js
- media-check-and-download.js
- capture-likes-api-spec-playwright.js
- package.json
- check-success-fail.js
- runtime-context.test.js
- migrations.js
- likes-sync.js
- fetch-likes-rettiwt.js
- queries.js
- config.js
- download-tweets.js
- archive-follow.test.js
- tweets.js
- resolveBoundarySequence
- likes-sync-boundary.test.js
- ConcurrencyLimiter

## God Nodes (most connected - your core abstractions)
1. `createAppContext()` - 32 edges
2. `resolveConfig()` - 29 edges
3. `scripts` - 24 edges
4. `ensureEnvLoaded()` - 24 edges
5. `createStateStore()` - 24 edges
6. `bind()` - 24 edges
7. `createViewerServer()` - 23 edges
8. `main()` - 22 edges
9. `ErrorManager` - 21 edges
10. `esc()` - 19 edges

## Surprising Connections (you probably didn't know these)
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `downloadTweet()` --calls--> `toTweetDataJson()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/twitter/normalize.js
- `createStateStore()` --indirect_call--> `determineErrorType()`  [INFERRED]
  src/lib/state-store.js → src/lib/error-types.js
- `main()` --indirect_call--> `CHECKPOINT_TOP_COUNT()`  [INFERRED]
  src/likes/fetch-likes-playwright.js → src/lib/likes-sync.js
- `main()` --indirect_call--> `CHECKPOINT_TOP_COUNT()`  [INFERRED]
  src/tools/fetch-likes-rettiwt.js → src/lib/likes-sync.js

## Import Cycles
- None detected.

## Communities (47 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.13
Nodes (27): CHECKPOINT_TOP_COUNT(), buildCookieHeader(), _cfg, collectNewTweetIdsViaDirectApi(), compute429BackoffMs(), { createAppContext }, decodeApiKeyToCookies(), deepCollectValues() (+19 more)

### Community 1 - "fetch-likes-playwright.js"
Cohesion: 0.15
Nodes (17): findBoundaryCutoff(), loadCheckpoint(), MAX_SCROLLS(), saveCheckpoint(), createCheckpointRepo(), { getDb }, _cfg, { chromium } (+9 more)

### Community 2 - "error-utils.js"
Cohesion: 0.26
Nodes (12): args, clearAllErrors(), clearError(), { createAppContext }, { ERROR_TYPES }, listErrors(), main(), printReclassifyResult() (+4 more)

### Community 3 - "media-download.js"
Cohesion: 0.19
Nodes (19): addOrigToImageUrl(), buildImageUrlCandidates(), createMediaDownloader(), downloadFile(), downloadImageWithFallback(), envPositiveInt(), fs, getDefault() (+11 more)

### Community 4 - "scripts"
Cohesion: 0.08
Nodes (24): scripts, add-exif, all, archive:import, auth:cookie, auth:cookie:rettiwt, browse, check (+16 more)

### Community 5 - "Redownload Images with Originals"
Cohesion: 0.12
Nodes (23): addOrigToImageUrl(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, findImageUrlInMedia(), fs (+15 more)

### Community 6 - "migrate-from-json.js"
Cohesion: 0.08
Nodes (28): { createAppContext }, main(), { migrateFromJson }, fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs() (+20 more)

### Community 7 - "server.js"
Cohesion: 0.06
Nodes (63): assertSafeFilename(), assertSafeTweetId(), extOf(), fs, IMAGE_EXT, isInsideDir(), isMediaFilename(), kindOf() (+55 more)

### Community 8 - "import-archive.js"
Cohesion: 0.17
Nodes (19): backfillAuthorIds(), { createAppContext }, {
  discoverArchiveDir,
  findArchiveDataDir,
  loadYtdAccountIds,
  loadYtdFirstObject,
}, { extractAuthorIdFromDetailsJson }, fs, importArchive(), main(), path (+11 more)

### Community 9 - "dependencies"
Cohesion: 0.11
Nodes (19): dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs, playwright (+11 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.16
Nodes (17): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+9 more)

### Community 11 - "db.js"
Cohesion: 0.18
Nodes (10): closeDb(), Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), path, { runMigrations }, setDb() (+2 more)

### Community 12 - "Following List Generation"
Cohesion: 0.13
Nodes (14): FOLLOWING_JS_FILE, followingAccountIdSet, followingJsText, followingUsernameSet, fs, ID_USERNAME_MAP_FILE, idToUsername, likedUsernameSet (+6 more)

### Community 13 - "createStateStore"
Cohesion: 0.16
Nodes (4): ErrorManager, formatErrorListItem(), createTweetErrorsRepo(), createStateStore()

### Community 14 - "Word Cloud Generation"
Cohesion: 0.31
Nodes (12): Counter, Path, Tokenizer, WordCloud, clean_tweet_text(), find_font(), _keep_word(), load_texts() (+4 more)

### Community 15 - "Download Analysis"
Cohesion: 0.18
Nodes (10): DOWNLOADS_DIR, fs, FULL_TWEET_KEYS, LIGHT_TWEET_KEYS, path, STATUS_ONLY_KEYS, STATUS_ONLY_OUTPUT_FILE, statusOnlyTweetIds (+2 more)

### Community 16 - "state-store.js"
Cohesion: 0.16
Nodes (11): createMediaRepo(), { getDb }, createTweetStatusRepo(), { getDb }, { createCheckpointRepo }, { createLikedTweetsRepo }, { createMediaRepo }, { createTweetErrorsRepo } (+3 more)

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
Cohesion: 0.08
Nodes (71): api(), appendNewItems(), applyGallerySize(), applyImageFit(), applyLocation(), applyTheme(), authorCardHtml(), avatarHtml() (+63 more)

### Community 22 - "error-manager.js"
Cohesion: 0.23
Nodes (10): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, inferClassifyContext(), assert (+2 more)

### Community 24 - "app-context.js"
Cohesion: 0.18
Nodes (13): { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader }, { createStateStore }, { createStatusPanel }, { createTwitterClient } (+5 more)

### Community 28 - "state-store.test.js"
Cohesion: 0.22
Nodes (8): assert, { createStateStore }, { describe, it, beforeEach, afterEach }, { ERROR_TYPES }, fs, { openDatabase }, os, path

### Community 29 - "twitter-likejs-download"
Cohesion: 0.17
Nodes (11): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+3 more)

### Community 30 - "redownload-status-only.js"
Cohesion: 0.07
Nodes (34): { createRettiwtProvider }, { createScraperProvider }, createTwitterClient(), _default, fromRettiwt(), fromTwitterScraper(), createRettiwtProvider(), _default (+26 more)

### Community 31 - "media-check-and-download.js"
Cohesion: 0.21
Nodes (12): { createAppContext }, { ERROR_TYPES, determineErrorType }, fs, getRecordedMediaSkipReason(), getTweetIds(), loadFailedMedia(), main(), mediaFailureKey() (+4 more)

### Community 32 - "capture-likes-api-spec-playwright.js"
Cohesion: 0.22
Nodes (12): _cfg, { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle }, main(), parseArgs(), parseLikesUrl() (+4 more)

### Community 33 - "package.json"
Cohesion: 0.20
Nodes (9): author, description, engines, node, keywords, license, name, type (+1 more)

### Community 34 - "check-success-fail.js"
Cohesion: 0.22
Nodes (9): processBatch(), { renderStatusLines, clearStatusPanel }, { createAppContext }, { ERROR_TYPES }, fs, { logSticky, clearStatusPanel }, main(), path (+1 more)

### Community 35 - "runtime-context.test.js"
Cohesion: 0.18
Nodes (10): createStatusPanel(), _default, assert, { createAppContext }, { createMediaDownloader }, { createStatusPanel }, { describe, it, beforeEach, afterEach }, fs (+2 more)

### Community 36 - "migrations.js"
Cohesion: 0.67
Nodes (5): currentVersion(), migrateToV2(), migrateToV3(), runMigrations(), tableHasColumn()

### Community 37 - "likes-sync.js"
Cohesion: 0.16
Nodes (17): BOUNDARY_MIN_MATCHES(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), fs, { getXHandle, readRettiwtApiKey, resolveConfig, ensureEnvLoaded }, indexOfSubsequence(), inspectBoundarySearch(), inspectBoundarySearchOne() (+9 more)

### Community 38 - "fetch-likes-rettiwt.js"
Cohesion: 0.17
Nodes (18): buildLikeExportItems(), loadConfigForHandle(), parseCommonArgs(), writeDiffOutputs(), parseArgs(), parseArgs(), collectNewTweetIdsViaApi(), { createAppContext } (+10 more)

### Community 39 - "queries.js"
Cohesion: 0.21
Nodes (14): extractProfileImageUrl(), filenameFromUrl(), { assertReadOnlySql }, clampInt(), columnExists(), createViewerQueries(), escapeLike(), { extractAuthorId, extractProfileImageUrl } (+6 more)

### Community 40 - "config.js"
Cohesion: 0.06
Nodes (59): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+51 more)

### Community 41 - "download-tweets.js"
Cohesion: 0.22
Nodes (12): toTweetDataJson(), { createAppContext }, downloadTweet(), { ERROR_TYPES, determineErrorType }, formatErrorOutput(), fs, getPendingTweetIds(), loadPlaywrightDiffTweetIds() (+4 more)

### Community 42 - "archive-follow.test.js"
Cohesion: 0.18
Nodes (10): assert, { createStateStore }, { createViewerQueries }, { describe, it, beforeEach, afterEach }, { extractAuthorId }, fs, { importArchive }, { openDatabase } (+2 more)

### Community 43 - "tweets.js"
Cohesion: 0.36
Nodes (7): extractAuthorId(), extractAuthorIdFromDetailsJson(), createTweetsRepo(), engagementCounts(), { extractAuthorId }, { getDb }, toCount()

### Community 44 - "resolveBoundarySequence"
Cohesion: 0.33
Nodes (5): getTopLikedTweetIds(), insertLikedTweets(), resolveBoundarySequence(), createLikedTweetsRepo(), { getDb }

### Community 45 - "likes-sync-boundary.test.js"
Cohesion: 0.40
Nodes (3): assert, { describe, it }, { findBoundaryCutoff, inspectBoundarySearch }

## Knowledge Gaps
- **336 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+331 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `resolveConfig()` connect `config.js` to `capture-likes-api-spec-playwright.js`, `fetch-likes-playwright.js`, `fetch-likes-api-direct.js`, `likes-sync.js`, `fetch-likes-rettiwt.js`, `server.js`, `add-exif-to-images.js`, `db.js`, `app-context.js`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `fetch-likes-playwright.js`, `check-success-fail.js`, `media-download.js`, `runtime-context.test.js`, `error-utils.js`, `migrate-from-json.js`, `fetch-likes-rettiwt.js`, `import-archive.js`, `config.js`, `download-tweets.js`, `db.js`, `createStateStore`, `redownload-status-only.js`, `media-check-and-download.js`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._
- **Why does `ensureEnvLoaded()` connect `config.js` to `capture-likes-api-spec-playwright.js`, `fetch-likes-playwright.js`, `fetch-likes-api-direct.js`, `likes-sync.js`, `fetch-likes-rettiwt.js`, `server.js`, `add-exif-to-images.js`, `db.js`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `createStateStore()` (e.g. with `state-store.js` and `.addError()`) actually correct?**
  _`createStateStore()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _336 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.12962962962962962 - nodes in this community are weakly interconnected._
- **Should `scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.08333333333333333 - nodes in this community are weakly interconnected._