const fs = require('fs-extra');
const path = require('path');
const { TwitterDL } = require('twitter-downloader');
const { ErrorManager, ERROR_TYPES, determineErrorType } = require('./error-manager');

// 設定ファイルのパス
const CONFIG_FILE_PATH = path.join(__dirname, 'config.json');

// 設定
let CONFIG = {
  likeJsPath: path.join(__dirname, 'like.js'),
  processedTweetsFile: path.join(__dirname, 'processed-tweets.json'),
  outputDir: path.join(__dirname, 'downloads'),
  logFile: path.join(__dirname, 'download-log.txt'),
  // 一度に処理するツイート数の制限（レート制限対策）
  batchSize: 25,
  // バッチ間の待機時間（ミリ秒）
  batchDelay: 45000,
  // 各ツイートAPI呼び出しのあとの待機
  // download-log の活動時間ベース平均 ~0.215 Tweet/s（~4.65s/件）に合わせ、
  // API~0.7s + 按分バッチ休み 45000/25ms ≒ 1.8s を差し引き ~2.5s/件 を目標
  requestDelayMs: 2500,
  // レート制限時の待機の基準（ミリ秒）。実際は再試行回数に応じて倍増（上限20分）
  rateLimitWaitTime: 2 * 60 * 1000,
  // レート制限時の最大再試行回数
  maxRateLimitRetries: 5,
  // Twitter認証用Cookie（レート制限緩和のため）
  cookie: null
};

// エラー管理インスタンス
const errorManager = new ErrorManager();

// 進捗情報
let progressInfo = {
  total: 0,
  processed: 0,
  successful: 0,
  failed: 0,
  noMedia: 0,
  currentTweetId: null,
  startTime: null
};

// 設定ファイルから設定を読み込む
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE_PATH)) {
      const configData = fs.readJSONSync(CONFIG_FILE_PATH);
      
      // ダウンロード設定を適用
      if (configData.downloadSettings) {
        const ds = configData.downloadSettings;
        if (ds.batchSize != null) CONFIG.batchSize = ds.batchSize;
        if (ds.batchDelay != null) CONFIG.batchDelay = ds.batchDelay;
        if (ds.requestDelayMs != null) CONFIG.requestDelayMs = ds.requestDelayMs;
        if (ds.rateLimitWaitTime != null) CONFIG.rateLimitWaitTime = ds.rateLimitWaitTime;
        if (ds.maxRateLimitRetries != null) CONFIG.maxRateLimitRetries = ds.maxRateLimitRetries;
      }
      
      // Twitter認証用Cookieを読み込む（レート制限緩和のため）
      if (configData.twitterCredentials) {
        if (configData.twitterCredentials.cookie) {
          CONFIG.cookie = configData.twitterCredentials.cookie;
          log('Twitter Cookieが設定ファイルから読み込まれました（レート制限緩和のため）');
        } else if (configData.twitterCredentials.username && configData.twitterCredentials.password) {
          log('警告: Cookieが設定されていません。レート制限が厳しくなる可能性があります。');
          log('Cookieを設定する方法:');
          log('1. ブラウザで https://twitter.com にログイン');
          log('2. 開発者ツール（F12）を開く');
          log('3. Networkタブで https://twitter.com/home のリクエストを選択');
          log('4. HeadersタブのRequest HeadersからCookieの値をコピー');
          log('5. config.jsonのtwitterCredentials.cookieに設定');
        }
      }
      
      return true;
    }
  } catch (error) {
    console.error(`設定ファイルの読み込みに失敗しました: ${error.message}`);
  }
  return false;
}

// ログ関数
function log(message) {
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] ${message}\n`;
  console.log(message);
  fs.appendFileSync(CONFIG.logFile, logMessage);
}

// 進捗表示関数
function updateProgress(currentIndex, total, tweetId = null) {
  progressInfo.processed = currentIndex;
  progressInfo.currentTweetId = tweetId;
  
  const percentage = total > 0 ? ((currentIndex / total) * 100).toFixed(1) : 0;
  const remaining = total - currentIndex;
  const elapsed = progressInfo.startTime ? Date.now() - progressInfo.startTime : 0;
  const avgTimePerTweet = currentIndex > 0 ? elapsed / currentIndex : 0;
  const estimatedRemaining = remaining * avgTimePerTweet;
  
  const elapsedMinutes = Math.floor(elapsed / 60000);
  const elapsedSeconds = Math.floor((elapsed % 60000) / 1000);
  const remainingMinutes = Math.floor(estimatedRemaining / 60000);
  const remainingSeconds = Math.floor((estimatedRemaining % 60000) / 1000);
  
  // プログレスバーを生成（50文字幅）
  const barWidth = 50;
  const filled = Math.floor((currentIndex / total) * barWidth);
  const empty = barWidth - filled;
  const progressBar = '[' + '='.repeat(filled) + ' '.repeat(empty) + ']';
  
  // コンソールをクリアして進捗を表示（前の行を上書き）
  process.stdout.write('\r\x1b[K');
  process.stdout.write(
    `進捗: ${progressBar} ${percentage}% | ` +
    `処理済み: ${currentIndex}/${total} | ` +
    `成功: ${progressInfo.successful} | ` +
    `失敗: ${progressInfo.failed} | ` +
    `メディアなし: ${progressInfo.noMedia} | ` +
    `経過時間: ${elapsedMinutes}分${elapsedSeconds}秒 | ` +
    `残り時間（推定）: ${remainingMinutes}分${remainingSeconds}秒` +
    (tweetId ? ` | 現在: ${tweetId}` : '')
  );
}

// twitter-media-downloader のASCIIアートなど、ノイズの多い出力を整形するヘルパー
function formatErrorOutput(rawOutput) {
  if (!rawOutput) return '';
  const lines = rawOutput
    .toString()
    .split(/\r?\n/)
    // 空行と純粋な装飾行(記号ばかり)を落とす
    .filter(line => line.trim() && /[a-zA-Z0-9ぁ-んァ-ン一-龠]/.test(line));

  // 有効な行がなければ空文字を返す
  if (lines.length === 0) return '';

  // 先頭数行だけを採用し、ログを暴走させない
  const MAX_LINES = 5;
  const sliced = lines.slice(0, MAX_LINES);
  if (lines.length > MAX_LINES) {
    sliced.push(`... (${lines.length - MAX_LINES} 行 省略)`);
  }
  return sliced.join(' / ');
}

// 処理済みツイートの読み込み
async function loadProcessedTweets() {
  try {
    if (await fs.pathExists(CONFIG.processedTweetsFile)) {
      return await fs.readJSON(CONFIG.processedTweetsFile);
    }
  } catch (error) {
    log(`処理済みツイートファイルの読み込みに失敗しました: ${error.message}`);
  }
  return { successful: {}, failed: {}, noMedia: {} };
}

// 処理済みツイートの保存
async function saveProcessedTweets(processed) {
  try {
    await fs.writeJSON(CONFIG.processedTweetsFile, processed, { spaces: 2 });
  } catch (error) {
    log(`処理済みツイートファイルの保存に失敗しました: ${error.message}`);
  }
}

// ツイートが処理可能かチェック
// ※ 高速化のため、メイン処理からは事前に作ったエラーIDのSetを渡して使う
function isTweetProcessable(tweetId, processed, errorIdSet = null, enableLog = true) {
  // 既に処理済みの場合はスキップ
  if (processed.successful[tweetId] || processed.failed[tweetId] || processed.noMedia[tweetId]) {
    return false;
  }
  
  // エラーが発生している場合はスキップ
  const hasErr = errorIdSet ? errorIdSet.has(tweetId) : errorManager.hasError(tweetId);
  if (hasErr) {
    if (enableLog) {
      const error = errorManager.getError(tweetId);
      log(`エラーが発生したツイートをスキップ: ${tweetId} (${error?.type || 'unknown'})`);
    }
    return false;
  }
  
  return true;
}

// ツイートのダウンロード（twitter-media-downloader.exe 非依存版）
async function downloadTweet(tweetId, retryCount = 0) {
  const tweetUrl = `https://twitter.com/i/web/status/${tweetId}`;
  const outputPath = path.join(CONFIG.outputDir, tweetId);

  try {
    // TwitterDL でツイート情報を取得（Cookieを使用してレート制限を緩和）
    const options = CONFIG.cookie ? { cookie: CONFIG.cookie } : undefined;
    const res = await TwitterDL(tweetUrl, options);

    if (res.status !== 'success') {
      const message = res.message || 'Unknown error';
      const error = new Error(message);
      const isGuestTokenError = message.includes('Failed to get Guest Token');

      // Guest Token が取れない場合は、実質的にレート制限扱いとして再試行させる
      if (isGuestTokenError && retryCount < CONFIG.maxRateLimitRetries) {
        return {
          success: false,
          noMedia: false,
          rateLimit: true,
          authError: false,
          retryCount: retryCount + 1,
          output: message,
        };
      }

      const errorType = determineErrorType(error, message) || ERROR_TYPES.RATE_LIMIT;

      // エラーを記録
      errorManager.addError(tweetId, errorType, {
        message,
        tweetId,
        tweetUrl,
      });

      // それ以外のケースは通常の失敗として扱う
      return {
        success: false,
        noMedia: false,
        rateLimit: false,
        authError: false,
        output: message,
      };
    }

    const tweetData = res.result;

    // 出力ディレクトリ作成
    await fs.ensureDir(outputPath);

    // tweet-data.json として保存（既存の media-check-and-download.js の想定形式と整合）
    const jsonPath = path.join(outputPath, 'tweet-data.json');
    await fs.writeJSON(jsonPath, tweetData, { spaces: 2 });

    // メディア有無による判定
    const hasMedia = Array.isArray(tweetData.media) && tweetData.media.length > 0;

    // 成功した場合はエラーを削除
    errorManager.removeError(tweetId);

    return {
      success: hasMedia,
      noMedia: !hasMedia,
      rateLimit: false,
      authError: false,
      output: '',
    };
  } catch (e) {
    const message = e.message || String(e);
    const errorType = determineErrorType(e);

    errorManager.addError(tweetId, errorType || ERROR_TYPES.DOWNLOAD_FAILED, {
      message,
      tweetId,
      tweetUrl,
    });

    return {
      success: false,
      noMedia: false,
      rateLimit: false,
      authError: false,
      output: message,
    };
  }
}

// like.jsからツイートIDを抽出
async function extractTweetIds() {
  log('like.jsファイルを読み込み中...');
  
  // ファイル全体を読み込む
  const content = await fs.readFile(CONFIG.likeJsPath, 'utf8');
  
  // "window.YTD.like.part0 = " の部分を取り除く
  let jsonContent;
  try {
    // JavaScriptの代入式からJSONデータ部分を抽出
    const match = content.match(/^window\.YTD\.like\.part0\s*=\s*(.+)/s);
    if (match && match[1]) {
      jsonContent = match[1].trim();
      // 末尾にセミコロンがある場合は削除
      if (jsonContent.endsWith(';')) {
        jsonContent = jsonContent.slice(0, -1);
      }
    } else {
      throw new Error('期待されるフォーマットではありません');
    }
    
    // JSONとして解析
    const data = JSON.parse(jsonContent);
    
    // ツイートIDを抽出
    const tweetIds = [];
    if (Array.isArray(data)) {
      for (const item of data) {
        if (item && item.like && item.like.tweetId) {
          tweetIds.push(item.like.tweetId);
        }
      }
    }
    
    log(`${tweetIds.length}件のツイートIDを抽出しました`);
    return tweetIds;
    
  } catch (error) {
    log(`JSONデータの解析に失敗しました: ${error.message}`);
    throw error;
  }
}

// メイン処理
async function main() {
  try {
    // 設定ファイルの読み込み
    const configLoaded = loadConfig();
    if (configLoaded) {
      log('設定ファイルから設定を読み込みました');
    } else {
      log('設定ファイルが見つからないため、デフォルト設定で実行します');
    }

    // 出力ディレクトリの作成
    await fs.ensureDir(CONFIG.outputDir);

    // 処理済みツイートの読み込み
    const processed = await loadProcessedTweets();
    
    log('ツイートIDの抽出を開始します...');
    
    // ツイートIDの抽出
    const allTweetIds = await extractTweetIds();

    // 既知のエラーIDをSetにして、高速にスキップできるようにする
    const currentErrors = errorManager.getErrorList();
    const errorIdSet = new Set(currentErrors.map(e => e.tweetId));

    // 未処理のツイートをフィルタリング（ログはまとめて出す）
    let skippedAlreadyProcessed = 0;
    let skippedByError = 0;
    const tweetIds = allTweetIds.filter(tweetId => {
      // 既に処理済みの場合
      if (processed.successful[tweetId] || processed.failed[tweetId] || processed.noMedia[tweetId]) {
        skippedAlreadyProcessed++;
        return false;
      }
      // エラー記録がある場合
      if (errorIdSet.has(tweetId)) {
        skippedByError++;
        return false;
      }
      return true;
    });
    
    log(`未処理のツイート: ${tweetIds.length}件`);
    if (skippedAlreadyProcessed > 0) {
      log(`既に処理済みのためスキップ: ${skippedAlreadyProcessed}件`);
    }
    if (skippedByError > 0) {
      log(`エラー記録があるためスキップ: ${skippedByError}件`);
    }
    
    // 進捗情報の初期化
    progressInfo.total = tweetIds.length;
    progressInfo.processed = 0;
    progressInfo.successful = Object.keys(processed.successful).length;
    progressInfo.failed = Object.keys(processed.failed).length;
    progressInfo.noMedia = Object.keys(processed.noMedia).length;
    progressInfo.startTime = Date.now();
    
    // バッチ処理
    console.log(''); // 進捗表示用の空行
    for (let i = 0; i < tweetIds.length; i += CONFIG.batchSize) {
      const batch = tweetIds.slice(i, i + CONFIG.batchSize);
      log(`バッチ処理開始: ${i+1}～${Math.min(i+CONFIG.batchSize, tweetIds.length)}/${tweetIds.length}`);
      
      for (let j = 0; j < batch.length; j++) {
        const tweetId = batch[j];
        const currentIndex = i + j + 1;
        
        // 進捗を更新
        updateProgress(currentIndex - 1, tweetIds.length, tweetId);
        
        try {
          const result = await downloadTweet(tweetId);
          
          if (result.success) {
            processed.successful[tweetId] = new Date().toISOString();
            progressInfo.successful++;
            log(`\n成功: ${tweetId}`);
          } else if (result.noMedia) {
            processed.noMedia[tweetId] = new Date().toISOString();
            progressInfo.noMedia++;
            log(`\nメディアなし: ${tweetId}`);
          } else if (result.authError) {
            log(`\n認証エラー: ${tweetId} - ${result.output}`);
            log('Twitter認証に失敗しました。config.jsonの認証情報を確認してください');
            processed.failed[tweetId] = new Date().toISOString();
            progressInfo.failed++;
            // 認証エラーが発生した場合は処理を中止
            console.log(''); // 改行
            return;
          } else if (result.rateLimit) {
            log(`\nレート制限: ${tweetId} - ${result.output}`);
            const backoffMs = Math.min(
              CONFIG.rateLimitWaitTime * (1 + result.retryCount),
              20 * 60 * 1000
            );
            log(`レート制限のため${backoffMs}ミリ秒待機します（再試行${result.retryCount + 1}回目のバックオフ）...`);
            await new Promise(resolve => setTimeout(resolve, backoffMs));
            log(`再試行: ${tweetId} (${result.retryCount}/${CONFIG.maxRateLimitRetries})`);
            const retryResult = await downloadTweet(tweetId, result.retryCount);
            if (retryResult.success) {
              processed.successful[tweetId] = new Date().toISOString();
              progressInfo.successful++;
              log(`成功: ${tweetId}`);
            } else if (retryResult.noMedia) {
              processed.noMedia[tweetId] = new Date().toISOString();
              progressInfo.noMedia++;
              log(`メディアなし: ${tweetId}`);
            } else {
              processed.failed[tweetId] = new Date().toISOString();
              progressInfo.failed++;
              log(`失敗: ${tweetId} - ${formatErrorOutput(retryResult.output)}`);
            }
          } else {
            processed.failed[tweetId] = new Date().toISOString();
            progressInfo.failed++;
            log(`\n失敗: ${tweetId} - ${formatErrorOutput(result.output)}`);
          }
        } catch (error) {
          processed.failed[tweetId] = new Date().toISOString();
          progressInfo.failed++;
          log(`\nエラー: ${tweetId} - ${error.message}`);
        }

        if (CONFIG.requestDelayMs > 0) {
          await new Promise(resolve => setTimeout(resolve, CONFIG.requestDelayMs));
        }
        
        // 各ダウンロード後に処理済みツイートを保存
        await saveProcessedTweets(processed);
        
        // 進捗を更新
        updateProgress(currentIndex, tweetIds.length);
      }
      
      // バッチ間の待機（最後のバッチ以外）
      if (i + CONFIG.batchSize < tweetIds.length) {
        updateProgress(i + batch.length, tweetIds.length);
        console.log(''); // 改行
        log(`次のバッチまで${CONFIG.batchDelay}ミリ秒待機します...`);
        await new Promise(resolve => setTimeout(resolve, CONFIG.batchDelay));
        console.log(''); // 進捗表示用の空行
      }
    }
    
    // 最終進捗を表示
    console.log(''); // 改行
    updateProgress(tweetIds.length, tweetIds.length);
    console.log(''); // 改行
    
    const processedCount = Object.keys(processed.successful).length;
    const failedCount = Object.keys(processed.failed).length;
    const noMediaCount = Object.keys(processed.noMedia).length;
    
    log('処理完了:');
    log(`- 成功: ${processedCount}件`);
    log(`- 失敗: ${failedCount}件`);
    log(`- メディアなし: ${noMediaCount}件`);
    
    // エラー統計の表示
    errorManager.printSummary();
    
  } catch (error) {
    log(`予期せぬエラーが発生しました: ${error.message}`);
    process.exit(1);
  }
}

// スクリプト実行
main().catch(error => {
  log(`致命的なエラーが発生しました: ${error.stack || error.message}`);
  process.exit(1);
});