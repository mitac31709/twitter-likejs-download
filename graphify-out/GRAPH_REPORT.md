# Graph Report - twitter-likejs-download  (2026-08-11)

## Corpus Check
- 56 files · ~70,302 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 574 nodes · 1035 edges · 28 communities (27 shown, 1 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 94 edges (avg confidence: 0.56)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `143c8b95`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- config.js
- download-tweets.js
- media-download.js
- scripts
- Redownload Images with Originals
- migrate-from-json.js
- state-store.js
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
- Word Cloud Generation
- twitter-likejs-download

## God Nodes (most connected - your core abstractions)
1. `createAppContext()` - 30 edges
2. `resolveConfig()` - 27 edges
3. `ensureEnvLoaded()` - 22 edges
4. `scripts` - 21 edges
5. `ErrorManager` - 19 edges
6. `createStateStore()` - 19 edges
7. `main()` - 19 edges
8. `createMediaDownloader()` - 16 edges
9. `main()` - 16 edges
10. `main()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `loadRettiwtApiKeyFromConfig()` --calls--> `readRettiwtApiKey()`  [EXTRACTED]
  src/lib/likes-sync.js → src/lib/config.js
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `createStateStore()` --indirect_call--> `determineErrorType()`  [INFERRED]
  src/lib/state-store.js → src/lib/error-types.js
- `createLikedTweetsRepo()` --indirect_call--> `insertLikedTweets()`  [INFERRED]
  src/lib/repositories/liked-tweets.js → src/lib/likes-sync.js
- `downloadTweet()` --calls--> `toTweetDataJson()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/twitter/normalize.js

## Import Cycles
- None detected.

## Communities (28 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.06
Nodes (77): buildLikeExportItems(), CHECKPOINT_TOP_COUNT(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), findBoundaryCutoff(), findTailOverlap(), fs, { getXHandle, readRettiwtApiKey, resolveConfig, ensureEnvLoaded } (+69 more)

### Community 1 - "config.js"
Cohesion: 0.09
Nodes (38): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+30 more)

### Community 2 - "download-tweets.js"
Cohesion: 0.06
Nodes (43): determineErrorType(), ERROR_TYPES, formatErrorListItem(), { createAppContext }, downloadTweet(), { ERROR_TYPES, determineErrorType }, formatErrorOutput(), fs (+35 more)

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
Cohesion: 0.08
Nodes (28): { createAppContext }, main(), { migrateFromJson }, fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs() (+20 more)

### Community 7 - "state-store.js"
Cohesion: 0.06
Nodes (32): Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), path, { runMigrations }, withTransaction(), { createStateStore } (+24 more)

### Community 8 - "app-context.js"
Cohesion: 0.07
Nodes (33): { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader }, { createStateStore }, { createStatusPanel }, { createTwitterClient } (+25 more)

### Community 9 - "dependencies"
Cohesion: 0.11
Nodes (19): dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs, playwright (+11 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.18
Nodes (15): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+7 more)

### Community 11 - "capture-likes-api-spec-playwright.js"
Cohesion: 0.22
Nodes (12): _cfg, { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle }, main(), parseArgs(), parseLikesUrl() (+4 more)

### Community 12 - "Following List Generation"
Cohesion: 0.13
Nodes (14): FOLLOWING_JS_FILE, followingAccountIdSet, followingJsText, followingUsernameSet, fs, ID_USERNAME_MAP_FILE, idToUsername, likedUsernameSet (+6 more)

### Community 13 - "export-cookie-from-playwright.js"
Cohesion: 0.08
Nodes (34): ensureLoggedIn(), LOGIN_WAIT_MS(), NAV_TIMEOUT_MS(), playwrightTiming(), { resolveConfig, ensureEnvLoaded }, waitForLoginOrHome(), { chromium }, cookiesToHeaderString() (+26 more)

### Community 14 - "Word Cloud Generation"
Cohesion: 0.31
Nodes (12): Counter, Path, Tokenizer, WordCloud, clean_tweet_text(), find_font(), _keep_word(), load_texts() (+4 more)

### Community 15 - "Download Analysis"
Cohesion: 0.18
Nodes (10): DOWNLOADS_DIR, fs, FULL_TWEET_KEYS, LIGHT_TWEET_KEYS, path, STATUS_ONLY_KEYS, STATUS_ONLY_OUTPUT_FILE, statusOnlyTweetIds (+2 more)

### Community 16 - "redownload-status-only.js"
Cohesion: 0.13
Nodes (20): getPipelineConfig(), toTweetDataJson(), CONFIG, downloadTweet(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, { fetchTweetById }, fs (+12 more)

### Community 17 - "config.test.js"
Cohesion: 0.25
Nodes (6): assert, { describe, it, beforeEach, afterEach }, fs, os, path, ROOT

### Community 18 - "Tagging and Uploading"
Cohesion: 0.39
Nodes (3): main(), VLMAgent, WD14Tagger

### Community 19 - "User Likes Analysis"
Cohesion: 0.25
Nodes (7): DOWNLOADS_DIR, fs, OUTPUT_FILE, path, sorted, tweetDirs, userData

### Community 29 - "twitter-likejs-download"
Cohesion: 0.17
Nodes (11): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+3 more)

## Knowledge Gaps
- **268 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+263 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `config.js`, `download-tweets.js`, `media-download.js`, `migrate-from-json.js`, `state-store.js`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Why does `resolveConfig()` connect `config.js` to `fetch-likes-api-direct.js`, `state-store.js`, `app-context.js`, `add-exif-to-images.js`, `capture-likes-api-spec-playwright.js`, `export-cookie-from-playwright.js`, `redownload-status-only.js`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Why does `ErrorManager` connect `state-store.js` to `app-context.js`, `redownload-status-only.js`, `Redownload Images with Originals`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _268 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06080246913580247 - nodes in this community are weakly interconnected._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08985507246376812 - nodes in this community are weakly interconnected._
- **Should `download-tweets.js` be split into smaller, more focused modules?**
  _Cohesion score 0.061224489795918366 - nodes in this community are weakly interconnected._