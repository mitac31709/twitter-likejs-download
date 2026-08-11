# Graph Report - twitter-likejs-download  (2026-08-11)

## Corpus Check
- 48 files · ~66,557 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 525 nodes · 918 edges · 30 communities (29 shown, 1 thin omitted)
- Extraction: 90% EXTRACTED · 10% INFERRED · 0% AMBIGUOUS · INFERRED: 95 edges (avg confidence: 0.5)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b8d4698b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Status Management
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
- Path and Configuration Parsing
- Following List Generation
- Playwright Authentication
- Word Cloud Generation
- Download Analysis
- Database Operations
- Liked Tweets Management
- Tagging and Uploading
- User Likes Analysis
- tweet-status.js
- Tweet Record Management
- Checkpoint Management
- Word Cloud Generation
- twitter-likejs-download

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 47 edges
2. `ErrorManager` - 21 edges
3. `scripts` - 19 edges
4. `main()` - 19 edges
5. `main()` - 16 edges
6. `main()` - 16 edges
7. `markStatusDirty()` - 11 edges
8. `main()` - 11 edges
9. `processTweetDir()` - 11 edges
10. `readRettiwtApiKey()` - 10 edges

## Surprising Connections (you probably didn't know these)
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `loadCheckpoint()` --calls--> `getDb()`  [EXTRACTED]
  src/lib/repositories/checkpoint.js → src/lib/db.js
- `bulkInsertLikedTweetsFromExport()` --calls--> `getDb()`  [EXTRACTED]
  src/lib/repositories/liked-tweets.js → src/lib/db.js
- `getAllLikedTweetIds()` --calls--> `getDb()`  [EXTRACTED]
  src/lib/repositories/liked-tweets.js → src/lib/db.js
- `getLikedCount()` --calls--> `getDb()`  [EXTRACTED]
  src/lib/repositories/liked-tweets.js → src/lib/db.js

## Import Cycles
- None detected.

## Communities (30 total, 1 thin omitted)

### Community 0 - "Status Management"
Cohesion: 0.08
Nodes (66): buildLikeExportItems(), checkpointRepo, findBoundaryCutoff(), findTailOverlap(), fs, getTopLikedTweetIds(), { getXHandle, readRettiwtApiKey }, indexOfSubsequence() (+58 more)

### Community 1 - "redownload-status-only.js"
Cohesion: 0.06
Nodes (54): { fetchTweetById }, main(), { readCookieFromEnv, readRettiwtApiKey, warnIfLegacyConfig }, { rettiwtProvider }, { scraperProvider }, tryProvider(), dotenv, ensureEnvLoaded() (+46 more)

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
Cohesion: 0.11
Nodes (20): main(), { migrateFromJson }, { warnIfLegacyConfig }, warnIfLegacyConfig(), checkpointRepo, errorsRepo, fs, fsNative (+12 more)

### Community 7 - "getDb"
Cohesion: 0.17
Nodes (19): getDb(), clearFailure(), clearFailuresForTweet(), clearRetryableFailures(), { getDb }, getFailure(), importFailuresFromJson(), loadAllFailures() (+11 more)

### Community 8 - "download-tweets.js"
Cohesion: 0.11
Nodes (21): errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, FAILED_RETRY_LIMIT_PER_RUN, { fetchTweetById }, formatErrorOutput(), fs, getPendingTweetIds(), { getPipelineConfig, warnIfLegacyConfig } (+13 more)

### Community 9 - "Dependencies Management"
Cohesion: 0.11
Nodes (19): better-sqlite3, dotenv, fs-extra, dependencies, better-sqlite3, dotenv, fs-extra, piexifjs (+11 more)

### Community 10 - "Image Exif Addition"
Cohesion: 0.18
Nodes (15): addExifToImage(), createExifData(), EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile(), main() (+7 more)

### Community 11 - "Path and Configuration Parsing"
Cohesion: 0.17
Nodes (14): dotenv, path, paths, ROOT, { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle } (+6 more)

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

### Community 16 - "Database Operations"
Cohesion: 0.22
Nodes (7): Database, fs, path, paths, { runMigrations }, withTransaction(), runMigrations()

### Community 17 - "Liked Tweets Management"
Cohesion: 0.29
Nodes (7): bulkInsertLikedTweetsFromExport(), getAllLikedTweetIds(), { getDb }, getLikedCount(), getMinSortOrder(), getTopLikedTweetIds(), insertLikedTweets()

### Community 18 - "Tagging and Uploading"
Cohesion: 0.39
Nodes (3): main(), VLMAgent, WD14Tagger

### Community 19 - "User Likes Analysis"
Cohesion: 0.25
Nodes (7): DOWNLOADS_DIR, fs, OUTPUT_FILE, path, sorted, tweetDirs, userData

### Community 20 - "tweet-status.js"
Cohesion: 0.20
Nodes (9): { getDb }, getStatus(), getStatusCounts(), getSuccessfulIdsWithMedia(), importFromJsonSnapshot(), isProcessed(), loadProcessedSnapshot(), removeStatus() (+1 more)

### Community 21 - "Tweet Record Management"
Cohesion: 0.33
Nodes (5): { getDb }, getMediaItems(), getTweetRecord(), hasTweetRecord(), saveTweetRecord()

### Community 22 - "Checkpoint Management"
Cohesion: 0.50
Nodes (4): { getDb }, importFromJson(), loadCheckpoint(), saveCheckpoint()

### Community 29 - "twitter-likejs-download"
Cohesion: 0.18
Nodes (10): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+2 more)

## Knowledge Gaps
- **223 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+218 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `ErrorManager` connect `Error Handling` to `download-tweets.js`, `redownload-status-only.js`, `media-check-and-download.js`, `Redownload Images with Originals`?**
  _High betweenness centrality (0.061) - this node is a cross-community bridge._
- **Why does `getDb()` connect `getDb` to `migrate-from-json.js`, `Database Operations`, `Liked Tweets Management`, `tweet-status.js`, `Tweet Record Management`, `Checkpoint Management`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **Why does `ERROR_TYPES` connect `Error Handling` to `download-tweets.js`, `redownload-status-only.js`, `media-check-and-download.js`, `Redownload Images with Originals`?**
  _High betweenness centrality (0.020) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _223 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Status Management` be split into smaller, more focused modules?**
  _Cohesion score 0.0772635814889336 - nodes in this community are weakly interconnected._
- **Should `redownload-status-only.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05817028027498678 - nodes in this community are weakly interconnected._
- **Should `Error Handling` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._