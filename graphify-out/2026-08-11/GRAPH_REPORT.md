# Graph Report - twitter-likejs-download  (2026-08-11)

## Corpus Check
- 49 files · ~66,760 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 533 nodes · 934 edges · 25 communities (24 shown, 1 thin omitted)
- Extraction: 90% EXTRACTED · 10% INFERRED · 0% AMBIGUOUS · INFERRED: 97 edges (avg confidence: 0.5)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `43c8d600`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- redownload-status-only.js
- Error Handling
- media-check-and-download.js
- Script Packaging
- Redownload Images with Originals
- migrate-from-json.js
- getDb
- download-tweets.js
- Dependencies Management
- Image Exif Addition
- capture-likes-api-spec-playwright.js
- Following List Generation
- Playwright Authentication
- Word Cloud Generation
- Download Analysis
- Tagging and Uploading
- User Likes Analysis
- Word Cloud Generation
- twitter-likejs-download

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 47 edges
2. `ErrorManager` - 21 edges
3. `scripts` - 19 edges
4. `main()` - 19 edges
5. `main()` - 16 edges
6. `main()` - 16 edges
7. `main()` - 12 edges
8. `markStatusDirty()` - 11 edges
9. `processTweetDir()` - 11 edges
10. `readRettiwtApiKey()` - 10 edges

## Surprising Connections (you probably didn't know these)
- `loadRettiwtApiKeyFromConfig()` --calls--> `readRettiwtApiKey()`  [EXTRACTED]
  src/lib/likes-sync.js → src/lib/config.js
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `downloadTweet()` --calls--> `determineErrorType()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/error-manager.js
- `downloadTweet()` --calls--> `fetchTweetById()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/twitter/client.js
- `downloadTweet()` --calls--> `toTweetDataJson()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/twitter/normalize.js

## Import Cycles
- None detected.

## Communities (25 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.07
Nodes (66): buildLikeExportItems(), checkpointRepo, findBoundaryCutoff(), findTailOverlap(), fs, getTopLikedTweetIds(), { getXHandle, readRettiwtApiKey }, indexOfSubsequence() (+58 more)

### Community 1 - "redownload-status-only.js"
Cohesion: 0.06
Nodes (53): { fetchTweetById }, main(), { readCookieFromEnv, readRettiwtApiKey, warnIfLegacyConfig }, { rettiwtProvider }, { scraperProvider }, tryProvider(), dotenv, ensureEnvLoaded() (+45 more)

### Community 2 - "Error Handling"
Cohesion: 0.07
Nodes (27): processBatch(), ERROR_TYPES, ErrorManager, tweetErrorsRepo, errorManager, { ErrorManager, ERROR_TYPES }, existsTweetJson(), fs (+19 more)

### Community 3 - "media-check-and-download.js"
Cohesion: 0.07
Nodes (45): addOrigToImageUrl(), buildImageUrlCandidates(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), downloadImageWithFallback(), envPositiveInt(), fs (+37 more)

### Community 4 - "Script Packaging"
Cohesion: 0.07
Nodes (28): author, description, engines, node, keywords, license, name, scripts (+20 more)

### Community 5 - "Redownload Images with Originals"
Cohesion: 0.12
Nodes (23): addOrigToImageUrl(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, findImageUrlInMedia(), fs (+15 more)

### Community 6 - "migrate-from-json.js"
Cohesion: 0.08
Nodes (29): main(), { migrateFromJson }, { warnIfLegacyConfig }, fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs() (+21 more)

### Community 7 - "getDb"
Cohesion: 0.06
Nodes (51): Database, fs, getDb(), path, paths, { runMigrations }, withTransaction(), runMigrations() (+43 more)

### Community 8 - "download-tweets.js"
Cohesion: 0.11
Nodes (23): insertLikedTweets(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, FAILED_RETRY_LIMIT_PER_RUN, { fetchTweetById }, formatErrorOutput(), fs, getPendingTweetIds() (+15 more)

### Community 9 - "Dependencies Management"
Cohesion: 0.11
Nodes (19): better-sqlite3, dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs (+11 more)

### Community 10 - "Image Exif Addition"
Cohesion: 0.18
Nodes (15): addExifToImage(), createExifData(), EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile(), main() (+7 more)

### Community 11 - "capture-likes-api-spec-playwright.js"
Cohesion: 0.26
Nodes (11): loadConfigForHandle(), { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle }, main(), parseArgs(), parseLikesUrl() (+3 more)

### Community 12 - "Following List Generation"
Cohesion: 0.13
Nodes (14): FOLLOWING_JS_FILE, followingAccountIdSet, followingJsText, followingUsernameSet, fs, ID_USERNAME_MAP_FILE, idToUsername, likedUsernameSet (+6 more)

### Community 13 - "Playwright Authentication"
Cohesion: 0.20
Nodes (12): ensureLoggedIn(), waitForLoginOrHome(), { chromium }, cookiesToRettiwtApiKey(), DEFAULT_OUTPUT, { ensureLoggedIn }, fs, main() (+4 more)

### Community 14 - "Word Cloud Generation"
Cohesion: 0.31
Nodes (12): Counter, Path, Tokenizer, WordCloud, clean_tweet_text(), find_font(), _keep_word(), load_texts() (+4 more)

### Community 15 - "Download Analysis"
Cohesion: 0.18
Nodes (10): DOWNLOADS_DIR, fs, FULL_TWEET_KEYS, LIGHT_TWEET_KEYS, path, STATUS_ONLY_KEYS, STATUS_ONLY_OUTPUT_FILE, statusOnlyTweetIds (+2 more)

### Community 18 - "Tagging and Uploading"
Cohesion: 0.39
Nodes (3): main(), VLMAgent, WD14Tagger

### Community 19 - "User Likes Analysis"
Cohesion: 0.25
Nodes (7): DOWNLOADS_DIR, fs, OUTPUT_FILE, path, sorted, tweetDirs, userData

### Community 29 - "twitter-likejs-download"
Cohesion: 0.18
Nodes (10): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+2 more)

## Knowledge Gaps
- **228 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+223 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `ErrorManager` connect `Error Handling` to `download-tweets.js`, `redownload-status-only.js`, `media-check-and-download.js`, `Redownload Images with Originals`?**
  _High betweenness centrality (0.060) - this node is a cross-community bridge._
- **Why does `getDb()` connect `getDb` to `migrate-from-json.js`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **Why does `ERROR_TYPES` connect `Error Handling` to `download-tweets.js`, `redownload-status-only.js`, `media-check-and-download.js`, `Redownload Images with Originals`?**
  _High betweenness centrality (0.020) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _228 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.07243460764587525 - nodes in this community are weakly interconnected._
- **Should `redownload-status-only.js` be split into smaller, more focused modules?**
  _Cohesion score 0.060655737704918035 - nodes in this community are weakly interconnected._
- **Should `Error Handling` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._