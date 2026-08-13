# Graph Report - twitter-likejs-download  (2026-08-13)

## Corpus Check
- 66 files · ~40,384 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 778 nodes · 1531 edges · 39 communities (38 shown, 1 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 129 edges (avg confidence: 0.55)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `791f9edd`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetch-likes-api-direct.js
- config.js
- liked-tweets.js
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
- export-cookie-from-playwright.js
- config.test.js
- Tagging and Uploading
- User Likes Analysis
- app.js
- state-store.js
- app-context.js
- state-store.test.js
- twitter-likejs-download
- redownload-status-only.js
- media-check-and-download.js
- capture-likes-api-spec-playwright.js
- package.json
- export-rettiwt-key-from-playwright.js
- playwright-auth.js
- migrations.js
- paths.js
- dotenv

## God Nodes (most connected - your core abstractions)
1. `createAppContext()` - 32 edges
2. `resolveConfig()` - 29 edges
3. `ensureEnvLoaded()` - 24 edges
4. `createStateStore()` - 24 edges
5. `scripts` - 23 edges
6. `bind()` - 23 edges
7. `createViewerServer()` - 23 edges
8. `ErrorManager` - 21 edges
9. `main()` - 19 edges
10. `esc()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `loadRettiwtApiKeyFromConfig()` --calls--> `readRettiwtApiKey()`  [EXTRACTED]
  src/lib/likes-sync.js → src/lib/config.js
- `createStateStore()` --indirect_call--> `determineErrorType()`  [INFERRED]
  src/lib/state-store.js → src/lib/error-types.js
- `createLikedTweetsRepo()` --indirect_call--> `insertLikedTweets()`  [INFERRED]
  src/lib/repositories/liked-tweets.js → src/lib/likes-sync.js
- `downloadTweet()` --calls--> `toTweetDataJson()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/twitter/normalize.js

## Import Cycles
- None detected.

## Communities (39 total, 1 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.06
Nodes (78): buildLikeExportItems(), CHECKPOINT_TOP_COUNT(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), findBoundaryCutoff(), findTailOverlap(), fs, { getXHandle, readRettiwtApiKey, resolveConfig, ensureEnvLoaded } (+70 more)

### Community 1 - "config.js"
Cohesion: 0.18
Nodes (24): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+16 more)

### Community 2 - "liked-tweets.js"
Cohesion: 0.50
Nodes (3): getTopLikedTweetIds(), createLikedTweetsRepo(), { getDb }

### Community 3 - "media-download.js"
Cohesion: 0.16
Nodes (20): addOrigToImageUrl(), buildImageUrlCandidates(), ConcurrencyLimiter, createMediaDownloader(), downloadFile(), downloadImageWithFallback(), envPositiveInt(), fs (+12 more)

### Community 4 - "scripts"
Cohesion: 0.09
Nodes (23): scripts, add-exif, all, archive:import, auth:cookie, browse, check, db:migrate (+15 more)

### Community 5 - "Redownload Images with Originals"
Cohesion: 0.12
Nodes (23): addOrigToImageUrl(), ConcurrencyLimiter, downloadFile(), downloadFileOnce(), errorManager, { ErrorManager, ERROR_TYPES, determineErrorType }, findImageUrlInMedia(), fs (+15 more)

### Community 6 - "migrate-from-json.js"
Cohesion: 0.09
Nodes (25): { createAppContext }, main(), { migrateFromJson }, fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs() (+17 more)

### Community 7 - "server.js"
Cohesion: 0.05
Nodes (76): assertSafeFilename(), assertSafeTweetId(), extOf(), filenameFromUrl(), fs, IMAGE_EXT, isInsideDir(), isMediaFilename() (+68 more)

### Community 8 - "import-archive.js"
Cohesion: 0.08
Nodes (34): backfillAuthorIds(), { createAppContext }, {
  discoverArchiveDir,
  findArchiveDataDir,
  loadYtdAccountIds,
  loadYtdFirstObject,
}, { extractAuthorIdFromDetailsJson }, fs, importArchive(), main(), path (+26 more)

### Community 9 - "dependencies"
Cohesion: 0.12
Nodes (17): fs-extra, dependencies, better-sqlite3, fs-extra, piexifjs, playwright, rettiwt-api, sharp (+9 more)

### Community 10 - "add-exif-to-images.js"
Cohesion: 0.16
Nodes (17): addExifToImage(), createExifData(), { ensureEnvLoaded, resolveConfig }, EXIF_SUPPORTED_EXTENSIONS, fs, getTweetIds(), IMAGE_EXTENSIONS, isImageFile() (+9 more)

### Community 11 - "db.js"
Cohesion: 0.12
Nodes (15): closeDb(), Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), path, { runMigrations }, setDb() (+7 more)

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

### Community 16 - "export-cookie-from-playwright.js"
Cohesion: 0.15
Nodes (17): { chromium }, cookiesToHeaderString(), cookiesToRettiwtApiKey(), DEFAULT_COOKIE_FILE, DEFAULT_RETTIWT_FILE, ensureEnvCookieFile(), ensureEnvRettiwtFile(), { ensureLoggedIn } (+9 more)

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
Nodes (65): api(), appendNewItems(), applyGallerySize(), applyImageFit(), applyLocation(), applyTheme(), authorCardHtml(), avatarHtml() (+57 more)

### Community 22 - "state-store.js"
Cohesion: 0.14
Nodes (18): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, formatErrorListItem(), inferClassifyContext() (+10 more)

### Community 24 - "app-context.js"
Cohesion: 0.06
Nodes (44): { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader }, { createStateStore }, { createStatusPanel }, { createTwitterClient } (+36 more)

### Community 28 - "state-store.test.js"
Cohesion: 0.22
Nodes (8): assert, { createStateStore }, { describe, it, beforeEach, afterEach }, { ERROR_TYPES }, fs, { openDatabase }, os, path

### Community 29 - "twitter-likejs-download"
Cohesion: 0.17
Nodes (11): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+3 more)

### Community 30 - "redownload-status-only.js"
Cohesion: 0.06
Nodes (46): { createRettiwtProvider }, { createScraperProvider }, createTwitterClient(), _default, fromRettiwt(), fromTwitterScraper(), toTweetDataJson(), createRettiwtProvider() (+38 more)

### Community 31 - "media-check-and-download.js"
Cohesion: 0.21
Nodes (12): { createAppContext }, { ERROR_TYPES, determineErrorType }, fs, getRecordedMediaSkipReason(), getTweetIds(), loadFailedMedia(), main(), mediaFailureKey() (+4 more)

### Community 32 - "capture-likes-api-spec-playwright.js"
Cohesion: 0.22
Nodes (12): _cfg, { chromium }, ensureLoggedIn(), fs, { loadConfigForHandle }, main(), parseArgs(), parseLikesUrl() (+4 more)

### Community 33 - "package.json"
Cohesion: 0.20
Nodes (9): author, description, engines, node, keywords, license, name, type (+1 more)

### Community 34 - "export-rettiwt-key-from-playwright.js"
Cohesion: 0.20
Nodes (11): { chromium }, cookiesToRettiwtApiKey(), DEFAULT_OUTPUT, { ensureLoggedIn }, fs, main(), parseArgs(), path (+3 more)

### Community 35 - "playwright-auth.js"
Cohesion: 0.48
Nodes (6): ensureLoggedIn(), LOGIN_WAIT_MS(), NAV_TIMEOUT_MS(), playwrightTiming(), { resolveConfig, ensureEnvLoaded }, waitForLoginOrHome()

### Community 36 - "migrations.js"
Cohesion: 0.70
Nodes (4): currentVersion(), migrateToV2(), runMigrations(), tableHasColumn()

### Community 37 - "paths.js"
Cohesion: 0.50
Nodes (3): path, paths, ROOT

## Knowledge Gaps
- **332 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+327 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `resolveConfig()` connect `config.js` to `fetch-likes-api-direct.js`, `capture-likes-api-spec-playwright.js`, `export-rettiwt-key-from-playwright.js`, `playwright-auth.js`, `server.js`, `add-exif-to-images.js`, `db.js`, `export-cookie-from-playwright.js`, `app-context.js`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `config.js`, `media-download.js`, `migrate-from-json.js`, `import-archive.js`, `db.js`, `createStateStore`, `redownload-status-only.js`, `media-check-and-download.js`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._
- **Why does `ensureEnvLoaded()` connect `config.js` to `fetch-likes-api-direct.js`, `capture-likes-api-spec-playwright.js`, `export-rettiwt-key-from-playwright.js`, `playwright-auth.js`, `server.js`, `add-exif-to-images.js`, `db.js`, `export-cookie-from-playwright.js`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `createStateStore()` (e.g. with `state-store.js` and `.addError()`) actually correct?**
  _`createStateStore()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _332 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `fetch-likes-api-direct.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05962059620596206 - nodes in this community are weakly interconnected._
- **Should `scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.08695652173913043 - nodes in this community are weakly interconnected._