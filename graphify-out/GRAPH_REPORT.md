# Graph Report - twitter-likejs-download  (2026-08-13)

## Corpus Check
- 57 files · ~71,194 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 583 nodes · 1054 edges · 31 communities (30 shown, 1 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 97 edges (avg confidence: 0.56)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `dcb2745f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- config.js
- media-check-and-download.js
- media-download.js
- scripts
- Redownload Images with Originals
- migrate-from-json.js
- createStateStore
- app-context.js
- dependencies
- add-exif-to-images.js
- capture-likes-api-spec-playwright.js
- Following List Generation
- export-cookie-from-playwright.js
- Word Cloud Generation
- Download Analysis
- redownload-status-only.js
- config.test.js
- Tagging and Uploading
- User Likes Analysis
- state-store.js
- db.js
- Word Cloud Generation
- twitter-likejs-download
- like-js.js

## God Nodes (most connected - your core abstractions)
1. `createAppContext()` - 30 edges
2. `resolveConfig()` - 27 edges
3. `ensureEnvLoaded()` - 22 edges
4. `createStateStore()` - 22 edges
5. `scripts` - 21 edges
6. `ErrorManager` - 21 edges
7. `main()` - 19 edges
8. `createMediaDownloader()` - 16 edges
9. `main()` - 16 edges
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
- `main()` --calls--> `createAppContext()`  [EXTRACTED]
  src/cli/db-migrate.js → src/lib/app-context.js

## Import Cycles
- None detected.

## Communities (31 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.06
Nodes (79): buildLikeExportItems(), CHECKPOINT_TOP_COUNT(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), findBoundaryCutoff(), findTailOverlap(), fs, getTopLikedTweetIds() (+71 more)

### Community 1 - "config.js"
Cohesion: 0.09
Nodes (40): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+32 more)

### Community 2 - "media-check-and-download.js"
Cohesion: 0.06
Nodes (41): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, inferClassifyContext(), { createAppContext } (+33 more)

### Community 3 - "media-download.js"
Cohesion: 0.16
Nodes (20): addOrigToImageUrl(), buildImageUrlCandidates(), ConcurrencyLimiter, createMediaDownloader(), downloadFile(), downloadImageWithFallback(), envPositiveInt(), fs (+12 more)

### Community 4 - "scripts"
Cohesion: 0.06
Nodes (30): author, description, engines, node, keywords, license, name, scripts (+22 more)

### Community 5 - "Redownload Images with Originals"
Cohesion: 0.12
Nodes (23): addOrigToImageUrl(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, findImageUrlInMedia(), fs (+15 more)

### Community 6 - "migrate-from-json.js"
Cohesion: 0.11
Nodes (21): { createAppContext }, main(), { migrateFromJson }, parseLikeJsTweetIds(), checkpointRepo, errorsRepo, fs, fsNative (+13 more)

### Community 7 - "createStateStore"
Cohesion: 0.16
Nodes (4): ErrorManager, formatErrorListItem(), createTweetErrorsRepo(), createStateStore()

### Community 8 - "app-context.js"
Cohesion: 0.07
Nodes (34): { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader }, { createStateStore }, { createStatusPanel }, { createTwitterClient } (+26 more)

### Community 9 - "dependencies"
Cohesion: 0.11
Nodes (19): dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs, playwright (+11 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.18
Nodes (15): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+7 more)

### Community 11 - "capture-likes-api-spec-playwright.js"
Cohesion: 0.15
Nodes (15): path, paths, ROOT, _cfg, { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle } (+7 more)

### Community 12 - "Following List Generation"
Cohesion: 0.13
Nodes (14): FOLLOWING_JS_FILE, followingAccountIdSet, followingJsText, followingUsernameSet, fs, ID_USERNAME_MAP_FILE, idToUsername, likedUsernameSet (+6 more)

### Community 13 - "export-cookie-from-playwright.js"
Cohesion: 0.15
Nodes (17): { chromium }, cookiesToHeaderString(), cookiesToRettiwtApiKey(), DEFAULT_COOKIE_FILE, DEFAULT_RETTIWT_FILE, ensureEnvCookieFile(), ensureEnvRettiwtFile(), { ensureLoggedIn } (+9 more)

### Community 14 - "Word Cloud Generation"
Cohesion: 0.31
Nodes (12): Counter, Path, Tokenizer, WordCloud, clean_tweet_text(), find_font(), _keep_word(), load_texts() (+4 more)

### Community 15 - "Download Analysis"
Cohesion: 0.18
Nodes (10): DOWNLOADS_DIR, fs, FULL_TWEET_KEYS, LIGHT_TWEET_KEYS, path, STATUS_ONLY_KEYS, STATUS_ONLY_OUTPUT_FILE, statusOnlyTweetIds (+2 more)

### Community 16 - "redownload-status-only.js"
Cohesion: 0.06
Nodes (46): syncLikedTweetsFromLikeJs(), { createRettiwtProvider }, { createScraperProvider }, _default, fromRettiwt(), fromTwitterScraper(), toTweetDataJson(), createRettiwtProvider() (+38 more)

### Community 17 - "config.test.js"
Cohesion: 0.29
Nodes (5): assert, { describe, it, beforeEach, afterEach }, fs, os, path

### Community 18 - "Tagging and Uploading"
Cohesion: 0.39
Nodes (3): main(), VLMAgent, WD14Tagger

### Community 19 - "User Likes Analysis"
Cohesion: 0.25
Nodes (7): DOWNLOADS_DIR, fs, OUTPUT_FILE, path, sorted, tweetDirs, userData

### Community 21 - "state-store.js"
Cohesion: 0.14
Nodes (13): createMediaRepo(), { getDb }, createTweetStatusRepo(), { getDb }, createTweetsRepo(), { getDb }, { createCheckpointRepo }, { createLikedTweetsRepo } (+5 more)

### Community 22 - "db.js"
Cohesion: 0.17
Nodes (10): Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), path, { runMigrations }, withTransaction(), runMigrations() (+2 more)

### Community 29 - "twitter-likejs-download"
Cohesion: 0.17
Nodes (11): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+3 more)

### Community 30 - "like-js.js"
Cohesion: 0.33
Nodes (4): fs, likedRepo, paths, { getDb }

## Knowledge Gaps
- **270 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+265 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `config.js`, `media-check-and-download.js`, `media-download.js`, `migrate-from-json.js`, `createStateStore`, `redownload-status-only.js`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **Why does `resolveConfig()` connect `config.js` to `fetch-likes-api-direct.js`, `app-context.js`, `add-exif-to-images.js`, `capture-likes-api-spec-playwright.js`, `export-cookie-from-playwright.js`, `db.js`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Why does `ErrorManager` connect `createStateStore` to `media-check-and-download.js`, `Redownload Images with Originals`, `app-context.js`, `redownload-status-only.js`, `db.js`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `createStateStore()` (e.g. with `state-store.js` and `.addError()`) actually correct?**
  _`createStateStore()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _270 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05906553041434029 - nodes in this community are weakly interconnected._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09494949494949495 - nodes in this community are weakly interconnected._