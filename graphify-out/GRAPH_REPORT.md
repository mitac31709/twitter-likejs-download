# Graph Report - twitter-likejs-download  (2026-08-14)

## Corpus Check
- 67 files · ~42,181 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 798 nodes · 1587 edges · 43 communities
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 133 edges (avg confidence: 0.55)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `404395c6`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- config.js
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
- fetch-likes-playwright.js
- fetch-likes-rettiwt.js
- export-cookie-from-playwright.js
- inspectBoundarySearch
- playwright-auth.js

## God Nodes (most connected - your core abstractions)
1. `createAppContext()` - 32 edges
2. `resolveConfig()` - 29 edges
3. `scripts` - 24 edges
4. `ensureEnvLoaded()` - 24 edges
5. `createStateStore()` - 24 edges
6. `bind()` - 24 edges
7. `main()` - 23 edges
8. `createViewerServer()` - 23 edges
9. `ErrorManager` - 21 edges
10. `esc()` - 19 edges

## Surprising Connections (you probably didn't know these)
- `loadRettiwtApiKeyFromConfig()` --calls--> `readRettiwtApiKey()`  [EXTRACTED]
  src/lib/likes-sync.js → src/lib/config.js
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `createStateStore()` --indirect_call--> `determineErrorType()`  [INFERRED]
  src/lib/state-store.js → src/lib/error-types.js
- `main()` --indirect_call--> `CHECKPOINT_TOP_COUNT()`  [INFERRED]
  src/likes/fetch-likes-playwright.js → src/lib/likes-sync.js
- `main()` --indirect_call--> `CHECKPOINT_TOP_COUNT()`  [INFERRED]
  src/tools/fetch-likes-rettiwt.js → src/lib/likes-sync.js

## Import Cycles
- None detected.

## Communities (43 total, 0 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.13
Nodes (27): CHECKPOINT_TOP_COUNT(), buildCookieHeader(), _cfg, collectNewTweetIdsViaDirectApi(), compute429BackoffMs(), { createAppContext }, decodeApiKeyToCookies(), deepCollectValues() (+19 more)

### Community 1 - "config.js"
Cohesion: 0.19
Nodes (22): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+14 more)

### Community 2 - "error-utils.js"
Cohesion: 0.26
Nodes (12): args, clearAllErrors(), clearError(), { createAppContext }, { ERROR_TYPES }, listErrors(), main(), printReclassifyResult() (+4 more)

### Community 3 - "media-download.js"
Cohesion: 0.16
Nodes (20): addOrigToImageUrl(), buildImageUrlCandidates(), ConcurrencyLimiter, createMediaDownloader(), downloadFile(), downloadImageWithFallback(), envPositiveInt(), fs (+12 more)

### Community 4 - "scripts"
Cohesion: 0.08
Nodes (24): scripts, add-exif, all, archive:import, auth:cookie, auth:cookie:rettiwt, browse, check (+16 more)

### Community 5 - "Redownload Images with Originals"
Cohesion: 0.12
Nodes (23): addOrigToImageUrl(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, findImageUrlInMedia(), fs (+15 more)

### Community 6 - "migrate-from-json.js"
Cohesion: 0.05
Nodes (40): { createAppContext }, main(), { migrateFromJson }, fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs() (+32 more)

### Community 7 - "server.js"
Cohesion: 0.05
Nodes (76): assertSafeFilename(), assertSafeTweetId(), extOf(), filenameFromUrl(), fs, IMAGE_EXT, isInsideDir(), isMediaFilename() (+68 more)

### Community 8 - "import-archive.js"
Cohesion: 0.08
Nodes (36): backfillAuthorIds(), { createAppContext }, {
  discoverArchiveDir,
  findArchiveDataDir,
  loadYtdAccountIds,
  loadYtdFirstObject,
}, { extractAuthorIdFromDetailsJson }, fs, importArchive(), main(), path (+28 more)

### Community 9 - "dependencies"
Cohesion: 0.11
Nodes (19): dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs, playwright (+11 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.16
Nodes (17): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+9 more)

### Community 11 - "db.js"
Cohesion: 0.18
Nodes (11): closeDb(), Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), openDatabase(), path, { runMigrations } (+3 more)

### Community 12 - "Following List Generation"
Cohesion: 0.13
Nodes (14): FOLLOWING_JS_FILE, followingAccountIdSet, followingJsText, followingUsernameSet, fs, ID_USERNAME_MAP_FILE, idToUsername, likedUsernameSet (+6 more)

### Community 13 - "createStateStore"
Cohesion: 0.17
Nodes (3): ErrorManager, createTweetErrorsRepo(), createStateStore()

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
Nodes (69): api(), appendNewItems(), applyGallerySize(), applyImageFit(), applyLocation(), applyTheme(), authorCardHtml(), avatarHtml() (+61 more)

### Community 22 - "error-manager.js"
Cohesion: 0.21
Nodes (11): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, formatErrorListItem(), inferClassifyContext() (+3 more)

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
Cohesion: 0.06
Nodes (47): getPipelineConfig(), { createRettiwtProvider }, { createScraperProvider }, createTwitterClient(), _default, fromRettiwt(), fromTwitterScraper(), toTweetDataJson() (+39 more)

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
Cohesion: 0.14
Nodes (20): BOUNDARY_MIN_MATCHES(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), formatBoundaryDebug(), formatIdList(), fs, { getXHandle, readRettiwtApiKey, resolveConfig, ensureEnvLoaded }, indexOfSubsequence() (+12 more)

### Community 38 - "fetch-likes-playwright.js"
Cohesion: 0.13
Nodes (20): loadCheckpoint(), logBoundaryDebug(), parseCommonArgs(), saveCheckpoint(), createCheckpointRepo(), { getDb }, _cfg, { chromium } (+12 more)

### Community 39 - "fetch-likes-rettiwt.js"
Cohesion: 0.18
Nodes (18): buildLikeExportItems(), getTopLikedTweetIds(), insertLikedTweets(), loadConfigForHandle(), resolveBoundarySequence(), writeDiffOutputs(), createLikedTweetsRepo(), collectNewTweetIdsViaApi() (+10 more)

### Community 40 - "export-cookie-from-playwright.js"
Cohesion: 0.15
Nodes (17): { chromium }, cookiesToHeaderString(), cookiesToRettiwtApiKey(), DEFAULT_COOKIE_FILE, DEFAULT_RETTIWT_FILE, ensureEnvCookieFile(), ensureEnvRettiwtFile(), { ensureLoggedIn } (+9 more)

### Community 41 - "inspectBoundarySearch"
Cohesion: 0.33
Nodes (5): findBoundaryCutoff(), inspectBoundarySearch(), assert, { describe, it }, { findBoundaryCutoff, inspectBoundarySearch }

### Community 42 - "playwright-auth.js"
Cohesion: 0.48
Nodes (6): ensureLoggedIn(), LOGIN_WAIT_MS(), NAV_TIMEOUT_MS(), playwrightTiming(), { resolveConfig, ensureEnvLoaded }, waitForLoginOrHome()

## Knowledge Gaps
- **336 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+331 more)
  These have ≤1 connection - possible missing edges or undocumented components.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `resolveConfig()` connect `config.js` to `capture-likes-api-spec-playwright.js`, `fetch-likes-api-direct.js`, `likes-sync.js`, `fetch-likes-playwright.js`, `migrate-from-json.js`, `export-cookie-from-playwright.js`, `fetch-likes-rettiwt.js`, `playwright-auth.js`, `db.js`, `add-exif-to-images.js`, `server.js`, `app-context.js`, `redownload-status-only.js`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `config.js`, `check-success-fail.js`, `media-download.js`, `runtime-context.test.js`, `error-utils.js`, `migrate-from-json.js`, `fetch-likes-playwright.js`, `import-archive.js`, `fetch-likes-rettiwt.js`, `db.js`, `createStateStore`, `redownload-status-only.js`, `media-check-and-download.js`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Why does `ensureEnvLoaded()` connect `config.js` to `capture-likes-api-spec-playwright.js`, `fetch-likes-api-direct.js`, `likes-sync.js`, `fetch-likes-playwright.js`, `migrate-from-json.js`, `export-cookie-from-playwright.js`, `fetch-likes-rettiwt.js`, `add-exif-to-images.js`, `playwright-auth.js`, `db.js`, `server.js`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `createStateStore()` (e.g. with `state-store.js` and `.addError()`) actually correct?**
  _`createStateStore()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _336 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.12962962962962962 - nodes in this community are weakly interconnected._
- **Should `scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.08333333333333333 - nodes in this community are weakly interconnected._