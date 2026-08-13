# Graph Report - twitter-likejs-download  (2026-08-13)

## Corpus Check
- 172 files · ~40,029,610 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1553 nodes · 3319 edges · 174 communities (165 shown, 9 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 297 edges (avg confidence: 0.55)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `306a4213`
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
- modules.9072ed6e90fe38c485fe.js
- dependencies
- add-exif-to-images.js
- capture-likes-api-spec-playwright.js
- Following List Generation
- createStateStore
- Word Cloud Generation
- Download Analysis
- a
- config.test.js
- Tagging and Uploading
- User Likes Analysis
- public/app.js
- error-manager.js
- app-context.js
- state-store.test.js
- twitter-likejs-download
- redownload-status-only.js
- db.js
- Dn
- package.json
- rettiwt-api
- media-check-and-download.js
- error-utils.js
- ondemand.App.ab1ee9b858dd3ab2e479.js
- n
- t
- export-rettiwt-key-from-playwright.js
- Hs
- Sn
- ._getEl
- main.0506aebee0a5b8f83a32.js
- constructor
- likes-sync.js
- ln
- fetch-likes-playwright.js
- fetch-likes-rettiwt.js
- export-cookie-from-playwright.js
- bt
- tn
- _resizeMenu
- lock
- _updatePositioning
- ro
- fi
- playwright-auth.js
- jn
- Da
- Ia
- D
- la
- Va
- runtime.9662ea169e7e46b859ee.js
- sa

## God Nodes (most connected - your core abstractions)
1. `t()` - 57 edges
2. `n()` - 53 edges
3. `a()` - 51 edges
4. `e()` - 50 edges
5. `i()` - 50 edges
6. `constructor()` - 43 edges
7. `s()` - 31 edges
8. `o()` - 31 edges
9. `Hs()` - 31 edges
10. `createAppContext()` - 30 edges

## Surprising Connections (you probably didn't know these)
- `loadConfig()` --calls--> `getPipelineConfig()`  [EXTRACTED]
  user-analysis/redownload-status-only.js → src/lib/config.js
- `Wn()` --indirect_call--> `zn()`  [INFERRED]
  twitter-2026-08-09-3e8fc34d4b467de54010e005bcd7b7f4ec733d0840bf2b28e5030f5023961a11/assets/js/ondemand.App.ab1ee9b858dd3ab2e479.js → twitter-2026-08-09-3e8fc34d4b467de54010e005bcd7b7f4ec733d0840bf2b28e5030f5023961a11/assets/js/modules.9072ed6e90fe38c485fe.js
- `createStateStore()` --indirect_call--> `determineErrorType()`  [INFERRED]
  src/lib/state-store.js → src/lib/error-types.js
- `main()` --indirect_call--> `CHECKPOINT_TOP_COUNT()`  [INFERRED]
  src/likes/fetch-likes-playwright.js → src/lib/likes-sync.js
- `main()` --indirect_call--> `CHECKPOINT_TOP_COUNT()`  [INFERRED]
  src/tools/fetch-likes-api-direct.js → src/lib/likes-sync.js

## Import Cycles
- None detected.

## Communities (174 total, 9 thin omitted)

### Community 0 - "fetch-likes-api-direct.js"
Cohesion: 0.12
Nodes (27): loadConfigForHandle(), buildCookieHeader(), _cfg, collectNewTweetIdsViaDirectApi(), compute429BackoffMs(), { createAppContext }, decodeApiKeyToCookies(), deepCollectValues() (+19 more)

### Community 1 - "config.js"
Cohesion: 0.17
Nodes (25): deepFreeze(), dotenv, downloadDefaults(), ensureEnvLoaded(), envBoolFlag(), envInt(), envString(), fs (+17 more)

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
Nodes (20): { createAppContext }, main(), { migrateFromJson }, checkpointRepo, errorsRepo, fs, fsNative, fsp (+12 more)

### Community 7 - "server.js"
Cohesion: 0.05
Nodes (73): assertSafeFilename(), assertSafeTweetId(), extOf(), filenameFromUrl(), fs, IMAGE_EXT, isInsideDir(), isMediaFilename() (+65 more)

### Community 8 - "modules.9072ed6e90fe38c485fe.js"
Cohesion: 0.03
Nodes (29): bu(), cu(), Do(), du(), Gn(), gu(), Ho(), isRTL() (+21 more)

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
Cohesion: 0.16
Nodes (4): ErrorManager, formatErrorListItem(), createTweetErrorsRepo(), createStateStore()

### Community 14 - "Word Cloud Generation"
Cohesion: 0.31
Nodes (12): Counter, Path, Tokenizer, WordCloud, clean_tweet_text(), find_font(), _keep_word(), load_texts() (+4 more)

### Community 15 - "Download Analysis"
Cohesion: 0.18
Nodes (10): DOWNLOADS_DIR, fs, FULL_TWEET_KEYS, LIGHT_TWEET_KEYS, path, STATUS_ONLY_KEYS, STATUS_ONLY_OUTPUT_FILE, statusOnlyTweetIds (+2 more)

### Community 16 - "a"
Cohesion: 0.06
Nodes (9): a(), Ba(), Ca, Ea(), En(), Fs(), nn(), _startHoverCloseTimer() (+1 more)

### Community 17 - "config.test.js"
Cohesion: 0.29
Nodes (5): assert, { describe, it, beforeEach, afterEach }, fs, os, path

### Community 18 - "Tagging and Uploading"
Cohesion: 0.39
Nodes (3): main(), VLMAgent, WD14Tagger

### Community 19 - "User Likes Analysis"
Cohesion: 0.25
Nodes (7): DOWNLOADS_DIR, fs, OUTPUT_FILE, path, sorted, tweetDirs, userData

### Community 21 - "public/app.js"
Cohesion: 0.09
Nodes (62): api(), appendNewItems(), applyGallerySize(), applyImageFit(), applyLocation(), authorCardHtml(), bind(), bindLightboxSwipe() (+54 more)

### Community 22 - "error-manager.js"
Cohesion: 0.23
Nodes (10): { createStateStore }, { ERROR_TYPES, determineErrorType }, { getDb }, collectErrorText(), determineErrorType(), ERROR_TYPES, inferClassifyContext(), assert (+2 more)

### Community 24 - "app-context.js"
Cohesion: 0.08
Nodes (32): { createAppContext }, main(), tryProvider(), createAppContext(), { createMediaDownloader }, { createStateStore }, { createStatusPanel }, { createTwitterClient } (+24 more)

### Community 28 - "state-store.test.js"
Cohesion: 0.22
Nodes (8): assert, { createStateStore }, { describe, it, beforeEach, afterEach }, { ERROR_TYPES }, fs, { openDatabase }, os, path

### Community 29 - "twitter-likejs-download"
Cohesion: 0.17
Nodes (11): twitter-likejs-download, いいね同期, セキュリティ, セットアップ, データ保存, ライブラリ, 任意, 典型的なワークフロー (+3 more)

### Community 30 - "redownload-status-only.js"
Cohesion: 0.05
Nodes (51): fs, likedRepo, parseLikeJsTweetIds(), paths, syncLikedTweetsFromLikeJs(), { createRettiwtProvider }, { createScraperProvider }, createTwitterClient() (+43 more)

### Community 31 - "db.js"
Cohesion: 0.16
Nodes (11): closeDb(), Database, { ensureEnvLoaded, resolveConfig }, fs, getDb(), path, { runMigrations }, setDb() (+3 more)

### Community 32 - "Dn"
Cohesion: 0.07
Nodes (19): Dn(), _focusFirstMenuItem(), _focusLastMenuItem(), _focusMenuItemWithKey(), _focusNextMenuItem(), _focusPreviousMenuItem(), _getFocusableMenuItemKeys(), _getFocusedMenuItemContentEl() (+11 more)

### Community 33 - "package.json"
Cohesion: 0.20
Nodes (9): author, description, engines, node, keywords, license, name, type (+1 more)

### Community 35 - "media-check-and-download.js"
Cohesion: 0.21
Nodes (12): { createAppContext }, { ERROR_TYPES, determineErrorType }, fs, getRecordedMediaSkipReason(), getTweetIds(), loadFailedMedia(), main(), mediaFailureKey() (+4 more)

### Community 36 - "error-utils.js"
Cohesion: 0.26
Nodes (12): args, clearAllErrors(), clearError(), { createAppContext }, { ERROR_TYPES }, listErrors(), main(), printReclassifyResult() (+4 more)

### Community 37 - "ondemand.App.ab1ee9b858dd3ab2e479.js"
Cohesion: 0.07
Nodes (39): $a(), Ao(), Be(), bi(), cn(), dn(), El(), Fe() (+31 more)

### Community 38 - "n"
Cohesion: 0.16
Nodes (23): b(), c(), e(), f(), fa(), G(), i(), j() (+15 more)

### Community 39 - "t"
Cohesion: 0.11
Nodes (38): T(), As(), Bs(), cr(), dr(), Ds(), Es(), et() (+30 more)

### Community 40 - "export-rettiwt-key-from-playwright.js"
Cohesion: 0.14
Nodes (14): path, paths, ROOT, { chromium }, cookiesToRettiwtApiKey(), DEFAULT_OUTPUT, { ensureLoggedIn }, fs (+6 more)

### Community 41 - "Hs"
Cohesion: 0.10
Nodes (37): ai(), au(), bi(), co(), ct(), di(), dt(), gi() (+29 more)

### Community 42 - "Sn"
Cohesion: 0.12
Nodes (22): aa(), bn(), create(), ei(), fn(), h(), In(), kn() (+14 more)

### Community 43 - "._getEl"
Cohesion: 0.10
Nodes (24): activate(), addScope(), _attachEventHandlers(), _bindEventListeners(), _bindGlobalEventHandlers(), _cacheAncestorScrollPositions(), deactivate(), _getInitialFocusTarget() (+16 more)

### Community 44 - "main.0506aebee0a5b8f83a32.js"
Cohesion: 0.16
Nodes (18): a(), c(), E(), h(), i(), j(), k(), L() (+10 more)

### Community 45 - "constructor"
Cohesion: 0.10
Nodes (23): _attachGlobalEventHandlers(), _bindDocumentMouseDownHandler(), _bindDocumentScrollHandler(), _cleanupForClose(), _clearHoverTimers(), constructor(), _doesContainEl(), focusNext() (+15 more)

### Community 46 - "likes-sync.js"
Cohesion: 0.15
Nodes (19): CHECKPOINT_TOP_COUNT(), checkpointRepo, DEFAULT_FIRST_RUN_CAP(), fs, getTopLikedTweetIds(), { getXHandle, readRettiwtApiKey, resolveConfig, ensureEnvLoaded }, insertLikedTweets(), LARGE_DIFF_WARNING_THRESHOLD() (+11 more)

### Community 47 - "ln"
Cohesion: 0.12
Nodes (8): ga(), ii(), Ka(), ln(), mn(), Pa(), Qa(), xn()

### Community 48 - "fetch-likes-playwright.js"
Cohesion: 0.14
Nodes (18): findBoundaryCutoff(), findTailOverlap(), indexOfSubsequence(), loadCheckpoint(), saveCheckpoint(), createCheckpointRepo(), { getDb }, _cfg (+10 more)

### Community 49 - "fetch-likes-rettiwt.js"
Cohesion: 0.18
Nodes (17): buildLikeExportItems(), parseCommonArgs(), writeDiffOutputs(), parseArgs(), parseArgs(), collectNewTweetIdsViaApi(), { createAppContext }, fetchLikesPage() (+9 more)

### Community 50 - "export-cookie-from-playwright.js"
Cohesion: 0.15
Nodes (17): { chromium }, cookiesToHeaderString(), cookiesToRettiwtApiKey(), DEFAULT_COOKIE_FILE, DEFAULT_RETTIWT_FILE, ensureEnvCookieFile(), ensureEnvRettiwtFile(), { ensureLoggedIn } (+9 more)

### Community 51 - "bt"
Cohesion: 0.18
Nodes (14): br(), bt(), Er(), Fr(), Is(), Nr(), Or(), Pr() (+6 more)

### Community 53 - "_resizeMenu"
Cohesion: 0.24
Nodes (11): _computeMenuLeftOffset(), _computeMenuTopOffset(), _doesMenuOverflowViewport(), _elHasOverflowX(), _elHasOverflowY(), _getDocumentMeasurements(), _getMenuAlignment(), _getMenuMaxHeight() (+3 more)

### Community 54 - "lock"
Cohesion: 0.25
Nodes (11): _addLockStyles(), _getOverflowTarget(), _getScrollEventTarget(), _getScrollLeft(), _getScrollTop(), _hideScrollbars(), _isTargetHeightOverflowing(), _isTargetWidthOverflowing() (+3 more)

### Community 55 - "_updatePositioning"
Cohesion: 0.22
Nodes (6): _computePositions(), _getAlignment(), _getPositionClassName(), _getTargetMeasurements(), _getTooltipMeasurements(), _updatePositioning()

### Community 56 - "ro"
Cohesion: 0.20
Nodes (11): De(), ft(), he(), ie(), Lo(), ne(), ro(), Rr() (+3 more)

### Community 57 - "fi"
Cohesion: 0.28
Nodes (9): Be(), Ee(), Fe(), fi(), Ge(), oe(), qe(), se() (+1 more)

### Community 58 - "playwright-auth.js"
Cohesion: 0.48
Nodes (6): ensureLoggedIn(), LOGIN_WAIT_MS(), NAV_TIMEOUT_MS(), playwrightTiming(), { resolveConfig, ensureEnvLoaded }, waitForLoginOrHome()

### Community 87 - "runtime.9662ea169e7e46b859ee.js"
Cohesion: 0.83
Nodes (3): d(), e(), t()

## Knowledge Gaps
- **311 isolated node(s):** `name`, `version`, `description`, `download`, `check` (+306 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `resolveConfig()` connect `config.js` to `fetch-likes-api-direct.js`, `server.js`, `export-rettiwt-key-from-playwright.js`, `add-exif-to-images.js`, `capture-likes-api-spec-playwright.js`, `likes-sync.js`, `fetch-likes-playwright.js`, `fetch-likes-rettiwt.js`, `export-cookie-from-playwright.js`, `app-context.js`, `playwright-auth.js`, `db.js`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **Why does `createAppContext()` connect `app-context.js` to `fetch-likes-api-direct.js`, `config.js`, `media-download.js`, `media-check-and-download.js`, `error-utils.js`, `migrate-from-json.js`, `createStateStore`, `fetch-likes-playwright.js`, `fetch-likes-rettiwt.js`, `redownload-status-only.js`, `db.js`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Why does `go()` connect `t` to `ro`, `ondemand.App.ab1ee9b858dd3ab2e479.js`, `n`?**
  _High betweenness centrality (0.012) - this node is a cross-community bridge._
- **Are the 11 inferred relationships involving `t()` (e.g. with `e()` and `h()`) actually correct?**
  _`t()` has 11 INFERRED edges - model-reasoned connections that need verification._
- **Are the 22 inferred relationships involving `n()` (e.g. with `Cn()` and `e()`) actually correct?**
  _`n()` has 22 INFERRED edges - model-reasoned connections that need verification._
- **Are the 28 inferred relationships involving `e()` (e.g. with `activate()` and `Cn()`) actually correct?**
  _`e()` has 28 INFERRED edges - model-reasoned connections that need verification._
- **Are the 32 inferred relationships involving `i()` (e.g. with `Cn()` and `._renderMonthSelect()`) actually correct?**
  _`i()` has 32 INFERRED edges - model-reasoned connections that need verification._