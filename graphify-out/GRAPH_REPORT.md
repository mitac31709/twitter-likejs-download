# Graph Report - twitter-likejs-download  (2026-08-13)

## Corpus Check
- 62 files · ~37,354 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 732 nodes · 1438 edges · 32 communities (31 shown, 1 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 120 edges (avg confidence: 0.55)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `6dfc6636`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- config.js
- state-store.js
- media-download.js
- scripts
- Redownload Images with Originals
- migrate-from-json.js
- server.js
- dependencies
- add-exif-to-images.js
- Following List Generation
- createStateStore
- Word Cloud Generation
- Download Analysis
- config.test.js
- Tagging and Uploading
- User Likes Analysis
- app.js
- error-manager.js
- app-context.js
- state-store.test.js
- twitter-likejs-download
- redownload-status-only.js
- package.json
- rettiwt-api
- media-check-and-download.js
- export-cookie-from-playwright.js

## God Nodes (most connected - your core abstractions)
1. `createAppContext()` - 30 edges
2. `resolveConfig()` - 29 edges
3. `ensureEnvLoaded()` - 24 edges
4. `createStateStore()` - 23 edges
5. `createViewerServer()` - 23 edges
6. `scripts` - 22 edges
7. `ErrorManager` - 21 edges
8. `bind()` - 20 edges
9. `main()` - 19 edges
10. `esc()` - 18 edges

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

## Communities (32 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.06
Nodes (80): buildLikeExportItems(), CHECKPOINT_TOP_COUNT(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), findBoundaryCutoff(), findTailOverlap(), fs, getTopLikedTweetIds() (+72 more)

### Community 1 - "config.js"
Cohesion: 0.06
Nodes (59): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+51 more)

### Community 2 - "state-store.js"
Cohesion: 0.11
Nodes (17): getDb(), withTransaction(), { getDb }, createMediaRepo(), { getDb }, { getDb }, createTweetStatusRepo(), { getDb } (+9 more)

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
Cohesion: 0.07
Nodes (29): { createAppContext }, main(), { migrateFromJson }, fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs() (+21 more)

### Community 7 - "server.js"
Cohesion: 0.05
Nodes (73): assertSafeFilename(), assertSafeTweetId(), extOf(), filenameFromUrl(), fs, IMAGE_EXT, isInsideDir(), isMediaFilename() (+65 more)

### Community 9 - "dependencies"
Cohesion: 0.12
Nodes (17): dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs, playwright (+9 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.16
Nodes (17): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+9 more)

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
Nodes (63): api(), appendNewItems(), applyGallerySize(), applyImageFit(), applyLocation(), authorCardHtml(), avatarHtml(), bind() (+55 more)

### Community 22 - "error-manager.js"
Cohesion: 0.21
Nodes (11): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, formatErrorListItem(), inferClassifyContext() (+3 more)

### Community 24 - "app-context.js"
Cohesion: 0.06
Nodes (46): { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader }, { createStateStore }, { createStatusPanel }, { createTwitterClient } (+38 more)

### Community 28 - "state-store.test.js"
Cohesion: 0.22
Nodes (8): assert, { createStateStore }, { describe, it, beforeEach, afterEach }, { ERROR_TYPES }, fs, { openDatabase }, os, path

### Community 29 - "twitter-likejs-download"
Cohesion: 0.17
Nodes (11): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+3 more)

### Community 30 - "redownload-status-only.js"
Cohesion: 0.06
Nodes (46): getPipelineConfig(), { createRettiwtProvider }, { createScraperProvider }, _default, fromRettiwt(), fromTwitterScraper(), toTweetDataJson(), createRettiwtProvider() (+38 more)

### Community 33 - "package.json"
Cohesion: 0.20
Nodes (9): author, description, engines, node, keywords, license, name, type (+1 more)

### Community 35 - "media-check-and-download.js"
Cohesion: 0.21
Nodes (12): { createAppContext }, { ERROR_TYPES, determineErrorType }, fs, getRecordedMediaSkipReason(), getTweetIds(), loadFailedMedia(), main(), mediaFailureKey() (+4 more)

### Community 50 - "export-cookie-from-playwright.js"
Cohesion: 0.15
Nodes (17): { chromium }, cookiesToHeaderString(), cookiesToRettiwtApiKey(), DEFAULT_COOKIE_FILE, DEFAULT_RETTIWT_FILE, ensureEnvCookieFile(), ensureEnvRettiwtFile(), { ensureLoggedIn } (+9 more)

## Knowledge Gaps
- **311 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+306 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `resolveConfig()` connect `config.js` to `fetch-likes-api-direct.js`, `server.js`, `add-exif-to-images.js`, `export-cookie-from-playwright.js`, `app-context.js`, `redownload-status-only.js`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._
- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `config.js`, `media-download.js`, `media-check-and-download.js`, `migrate-from-json.js`, `createStateStore`, `redownload-status-only.js`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Why does `ensureEnvLoaded()` connect `config.js` to `fetch-likes-api-direct.js`, `add-exif-to-images.js`, `export-cookie-from-playwright.js`, `server.js`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `createStateStore()` (e.g. with `state-store.js` and `.addError()`) actually correct?**
  _`createStateStore()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _311 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.057703081232493 - nodes in this community are weakly interconnected._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05789235639981909 - nodes in this community are weakly interconnected._