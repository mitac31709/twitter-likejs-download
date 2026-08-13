# Graph Report - twitter-likejs-download  (2026-08-13)

## Corpus Check
- 62 files · ~35,867 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 711 nodes · 1373 edges · 32 communities (31 shown, 1 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 120 edges (avg confidence: 0.55)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ef6ecee9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- config.js
- state-store.js
- app-context.js
- scripts
- Redownload Images with Originals
- migrate-from-json.js
- server.js
- paths.js
- dependencies
- add-exif-to-images.js
- capture-likes-api-spec-playwright.js
- Following List Generation
- createStateStore
- Word Cloud Generation
- Download Analysis
- config.test.js
- Tagging and Uploading
- User Likes Analysis
- app.js
- media-check-and-download.js
- state-store.test.js
- twitter-likejs-download
- redownload-status-only.js
- db.js
- package.json
- rettiwt-api

## God Nodes (most connected - your core abstractions)
1. `createAppContext()` - 30 edges
2. `resolveConfig()` - 29 edges
3. `createViewerServer()` - 25 edges
4. `ensureEnvLoaded()` - 24 edges
5. `createStateStore()` - 23 edges
6. `scripts` - 22 edges
7. `ErrorManager` - 21 edges
8. `main()` - 19 edges
9. `createMediaDownloader()` - 16 edges
10. `main()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `loadRettiwtApiKeyFromConfig()` --calls--> `readRettiwtApiKey()`  [EXTRACTED]
  src/lib/likes-sync.js → src/lib/config.js
- `createStateStore()` --indirect_call--> `determineErrorType()`  [INFERRED]
  src/lib/state-store.js → src/lib/error-types.js
- `downloadTweet()` --calls--> `toTweetDataJson()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/twitter/normalize.js
- `createViewerQueries()` --indirect_call--> `listErrors()`  [INFERRED]
  src/viewer/queries.js → src/tools/error-utils.js

## Import Cycles
- None detected.

## Communities (32 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.06
Nodes (80): buildLikeExportItems(), CHECKPOINT_TOP_COUNT(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), findBoundaryCutoff(), findTailOverlap(), fs, getTopLikedTweetIds() (+72 more)

### Community 1 - "config.js"
Cohesion: 0.06
Nodes (57): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+49 more)

### Community 2 - "state-store.js"
Cohesion: 0.14
Nodes (13): createMediaRepo(), { getDb }, createTweetStatusRepo(), { getDb }, createTweetsRepo(), { getDb }, { createCheckpointRepo }, { createLikedTweetsRepo } (+5 more)

### Community 3 - "app-context.js"
Cohesion: 0.05
Nodes (54): { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader }, { createStateStore }, { createStatusPanel }, { createTwitterClient } (+46 more)

### Community 4 - "scripts"
Cohesion: 0.09
Nodes (22): scripts, add-exif, all, auth:cookie, browse, check, db:migrate, download (+14 more)

### Community 5 - "Redownload Images with Originals"
Cohesion: 0.12
Nodes (23): addOrigToImageUrl(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, findImageUrlInMedia(), fs (+15 more)

### Community 6 - "migrate-from-json.js"
Cohesion: 0.11
Nodes (19): { createAppContext }, main(), { migrateFromJson }, checkpointRepo, errorsRepo, fs, fsNative, fsp (+11 more)

### Community 7 - "server.js"
Cohesion: 0.06
Nodes (69): assertSafeFilename(), assertSafeTweetId(), extOf(), filenameFromUrl(), fs, IMAGE_EXT, isInsideDir(), isMediaFilename() (+61 more)

### Community 8 - "paths.js"
Cohesion: 0.20
Nodes (9): fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs(), streamParseLikeJs(), path, paths (+1 more)

### Community 9 - "dependencies"
Cohesion: 0.12
Nodes (17): dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs, playwright (+9 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.16
Nodes (17): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+9 more)

### Community 11 - "capture-likes-api-spec-playwright.js"
Cohesion: 0.22
Nodes (12): _cfg, { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle }, main(), parseArgs(), parseLikesUrl() (+4 more)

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
Cohesion: 0.12
Nodes (47): api(), appendNewItems(), applyGallerySize(), applyLocation(), authorCardHtml(), bind(), canvas, cellPreview() (+39 more)

### Community 22 - "media-check-and-download.js"
Cohesion: 0.08
Nodes (35): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, formatErrorListItem(), inferClassifyContext() (+27 more)

### Community 28 - "state-store.test.js"
Cohesion: 0.22
Nodes (8): assert, { createStateStore }, { describe, it, beforeEach, afterEach }, { ERROR_TYPES }, fs, { openDatabase }, os, path

### Community 29 - "twitter-likejs-download"
Cohesion: 0.17
Nodes (11): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+3 more)

### Community 30 - "redownload-status-only.js"
Cohesion: 0.06
Nodes (46): { createRettiwtProvider }, { createScraperProvider }, createTwitterClient(), _default, fromRettiwt(), fromTwitterScraper(), toTweetDataJson(), createRettiwtProvider() (+38 more)

### Community 31 - "db.js"
Cohesion: 0.16
Nodes (12): Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), openDatabase(), path, { runMigrations }, withTransaction() (+4 more)

### Community 33 - "package.json"
Cohesion: 0.20
Nodes (9): author, description, engines, node, keywords, license, name, type (+1 more)

## Knowledge Gaps
- **310 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+305 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `resolveConfig()` connect `config.js` to `fetch-likes-api-direct.js`, `app-context.js`, `server.js`, `add-exif-to-images.js`, `capture-likes-api-spec-playwright.js`, `db.js`?**
  _High betweenness centrality (0.072) - this node is a cross-community bridge._
- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `config.js`, `migrate-from-json.js`, `createStateStore`, `media-check-and-download.js`, `redownload-status-only.js`, `db.js`?**
  _High betweenness centrality (0.055) - this node is a cross-community bridge._
- **Why does `ensureEnvLoaded()` connect `config.js` to `fetch-likes-api-direct.js`, `server.js`, `add-exif-to-images.js`, `capture-likes-api-spec-playwright.js`, `db.js`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `createStateStore()` (e.g. with `state-store.js` and `.addError()`) actually correct?**
  _`createStateStore()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _310 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.057946069994262765 - nodes in this community are weakly interconnected._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0629800307219662 - nodes in this community are weakly interconnected._