# Graph Report - twitter-likejs-download  (2026-08-13)

## Corpus Check
- 62 files · ~34,168 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 696 nodes · 1317 edges · 37 communities (36 shown, 1 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 117 edges (avg confidence: 0.56)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5850605f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- export-cookie-from-playwright.js
- state-store.js
- media-download.js
- scripts
- Redownload Images with Originals
- migrate-from-json.js
- server.js
- app-context.js
- dependencies
- add-exif-to-images.js
- capture-likes-api-spec-playwright.js
- Following List Generation
- createStateStore
- Word Cloud Generation
- Download Analysis
- config.js
- config.test.js
- Tagging and Uploading
- User Likes Analysis
- app.js
- error-manager.js
- media-check-and-download.js
- state-store.test.js
- twitter-likejs-download
- redownload-status-only.js
- db.js
- error-utils.js
- package.json
- rettiwt-api
- runtime-context.test.js
- check-success-fail.js

## God Nodes (most connected - your core abstractions)
1. `createAppContext()` - 30 edges
2. `resolveConfig()` - 29 edges
3. `ensureEnvLoaded()` - 24 edges
4. `createViewerServer()` - 24 edges
5. `createStateStore()` - 23 edges
6. `scripts` - 22 edges
7. `ErrorManager` - 21 edges
8. `main()` - 19 edges
9. `createMediaDownloader()` - 16 edges
10. `main()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `createStateStore()` --indirect_call--> `determineErrorType()`  [INFERRED]
  src/lib/state-store.js → src/lib/error-types.js
- `downloadTweet()` --calls--> `toTweetDataJson()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/twitter/normalize.js
- `createViewerQueries()` --indirect_call--> `listErrors()`  [INFERRED]
  src/viewer/queries.js → src/tools/error-utils.js
- `main()` --calls--> `createAppContext()`  [EXTRACTED]
  src/cli/db-migrate.js → src/lib/app-context.js

## Import Cycles
- None detected.

## Communities (37 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.06
Nodes (81): buildLikeExportItems(), CHECKPOINT_TOP_COUNT(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), findBoundaryCutoff(), findTailOverlap(), fs, getTopLikedTweetIds() (+73 more)

### Community 1 - "export-cookie-from-playwright.js"
Cohesion: 0.08
Nodes (34): ensureLoggedIn(), LOGIN_WAIT_MS(), NAV_TIMEOUT_MS(), playwrightTiming(), { resolveConfig, ensureEnvLoaded }, waitForLoginOrHome(), { chromium }, cookiesToHeaderString() (+26 more)

### Community 2 - "state-store.js"
Cohesion: 0.14
Nodes (13): createMediaRepo(), { getDb }, createTweetStatusRepo(), { getDb }, createTweetsRepo(), { getDb }, { createCheckpointRepo }, { createLikedTweetsRepo } (+5 more)

### Community 3 - "media-download.js"
Cohesion: 0.16
Nodes (20): addOrigToImageUrl(), buildImageUrlCandidates(), ConcurrencyLimiter, createMediaDownloader(), downloadFile(), downloadImageWithFallback(), envPositiveInt(), fs (+12 more)

### Community 4 - "scripts"
Cohesion: 0.09
Nodes (22): scripts, add-exif, all, auth:cookie, browse, check, db:migrate, download (+14 more)

### Community 5 - "Redownload Images with Originals"
Cohesion: 0.12
Nodes (23): addOrigToImageUrl(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, findImageUrlInMedia(), fs (+15 more)

### Community 6 - "migrate-from-json.js"
Cohesion: 0.11
Nodes (21): { createAppContext }, main(), { migrateFromJson }, parseLikeJsTweetIds(), checkpointRepo, errorsRepo, fs, fsNative (+13 more)

### Community 7 - "server.js"
Cohesion: 0.06
Nodes (61): assertSafeFilename(), assertSafeTweetId(), extOf(), filenameFromUrl(), fs, IMAGE_EXT, isInsideDir(), isMediaFilename() (+53 more)

### Community 8 - "app-context.js"
Cohesion: 0.18
Nodes (13): { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader }, { createStateStore }, { createStatusPanel }, { createTwitterClient } (+5 more)

### Community 9 - "dependencies"
Cohesion: 0.12
Nodes (17): dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs, playwright (+9 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.16
Nodes (17): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+9 more)

### Community 11 - "capture-likes-api-spec-playwright.js"
Cohesion: 0.15
Nodes (15): path, paths, ROOT, _cfg, { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle } (+7 more)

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

### Community 16 - "config.js"
Cohesion: 0.08
Nodes (41): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+33 more)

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
Cohesion: 0.13
Nodes (40): api(), appendNewItems(), applyGallerySize(), bind(), canvas, cellPreview(), cellTitle(), collectLightboxItems() (+32 more)

### Community 22 - "error-manager.js"
Cohesion: 0.21
Nodes (11): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, formatErrorListItem(), inferClassifyContext() (+3 more)

### Community 24 - "media-check-and-download.js"
Cohesion: 0.21
Nodes (12): { createAppContext }, { ERROR_TYPES, determineErrorType }, fs, getRecordedMediaSkipReason(), getTweetIds(), loadFailedMedia(), main(), mediaFailureKey() (+4 more)

### Community 28 - "state-store.test.js"
Cohesion: 0.22
Nodes (8): assert, { createStateStore }, { describe, it, beforeEach, afterEach }, { ERROR_TYPES }, fs, { openDatabase }, os, path

### Community 29 - "twitter-likejs-download"
Cohesion: 0.17
Nodes (11): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+3 more)

### Community 30 - "redownload-status-only.js"
Cohesion: 0.08
Nodes (34): fs, likedRepo, paths, syncLikedTweetsFromLikeJs(), toTweetDataJson(), { createAppContext }, downloadTweet(), { ERROR_TYPES, determineErrorType } (+26 more)

### Community 31 - "db.js"
Cohesion: 0.16
Nodes (11): closeDb(), Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), path, { runMigrations }, setDb() (+3 more)

### Community 32 - "error-utils.js"
Cohesion: 0.26
Nodes (12): args, clearAllErrors(), clearError(), { createAppContext }, { ERROR_TYPES }, listErrors(), main(), printReclassifyResult() (+4 more)

### Community 33 - "package.json"
Cohesion: 0.20
Nodes (9): author, description, engines, node, keywords, license, name, type (+1 more)

### Community 35 - "runtime-context.test.js"
Cohesion: 0.18
Nodes (10): createStatusPanel(), _default, assert, { createAppContext }, { createMediaDownloader }, { createStatusPanel }, { describe, it, beforeEach, afterEach }, fs (+2 more)

### Community 36 - "check-success-fail.js"
Cohesion: 0.22
Nodes (9): processBatch(), { renderStatusLines, clearStatusPanel }, { createAppContext }, { ERROR_TYPES }, fs, { logSticky, clearStatusPanel }, main(), path (+1 more)

## Knowledge Gaps
- **309 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+304 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `resolveConfig()` connect `config.js` to `fetch-likes-api-direct.js`, `export-cookie-from-playwright.js`, `server.js`, `app-context.js`, `add-exif-to-images.js`, `capture-likes-api-spec-playwright.js`, `db.js`?**
  _High betweenness centrality (0.072) - this node is a cross-community bridge._
- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `error-utils.js`, `media-download.js`, `runtime-context.test.js`, `check-success-fail.js`, `migrate-from-json.js`, `createStateStore`, `config.js`, `media-check-and-download.js`, `redownload-status-only.js`, `db.js`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._
- **Why does `ensureEnvLoaded()` connect `config.js` to `fetch-likes-api-direct.js`, `export-cookie-from-playwright.js`, `server.js`, `add-exif-to-images.js`, `capture-likes-api-spec-playwright.js`, `db.js`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `createStateStore()` (e.g. with `state-store.js` and `.addError()`) actually correct?**
  _`createStateStore()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _309 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05533279871692061 - nodes in this community are weakly interconnected._
- **Should `export-cookie-from-playwright.js` be split into smaller, more focused modules?**
  _Cohesion score 0.07807807807807808 - nodes in this community are weakly interconnected._