const fs = require('fs-extra');
const path = require('path');
const { TwitterDL } = require('twitter-downloader');
const { ErrorManager, ERROR_TYPES, determineErrorType } = require('../error-manager');

// 設定ファイルのパス
const CONFIG_FILE_PATH = path.join(__dirname, '..', 'config.json');

// 設定
let CONFIG = {
  processedTweetsFile: path.join(__dirname, '..', 'processed-tweets.json'),
  outputDir: path.join(__dirname, '..', 'downloads'),
  logFile: path.join(__dirname, '..', 'download-log.txt'),
  // 一度に処理するツイート数の制限（レート制限対策）
  batchSize: 50,
  // バッチ間の待機時間（ミリ秒）
  batchDelay: 5000,
  // レート制限時の待機時間（ミリ秒）- デフォルトで15分
  rateLimitWaitTime: 15 * 60 * 1000,
  // レート制限時の最大再試行回数
  maxRateLimitRetries: 3,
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
        CONFIG.batchSize = configData.downloadSettings.batchSize || CONFIG.batchSize;
        CONFIG.batchDelay = configData.downloadSettings.batchDelay || CONFIG.batchDelay;
        CONFIG.rateLimitWaitTime = configData.downloadSettings.rateLimitWaitTime || CONFIG.rateLimitWaitTime;
        CONFIG.maxRateLimitRetries = configData.downloadSettings.maxRateLimitRetries || CONFIG.maxRateLimitRetries;
      }
      
      // Twitter認証用Cookieを読み込む（レート制限緩和のため）
      if (configData.twitterCredentials) {
        if (configData.twitterCredentials.cookie) {
          CONFIG.cookie = configData.twitterCredentials.cookie;
          log('Twitter Cookieが設定ファイルから読み込まれました（レート制限緩和のため）');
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

// ツイートのダウンロード（STATUS_ONLY の再ダウンロード用）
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

    // tweetId.json として保存（analyze-downloads-format.js が期待する形式）
    const jsonPath = path.join(outputPath, tweetId + '.json');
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

    // STATUS_ONLY のツイートIDリストを読み込み
    const statusOnlyFile = path.join(__dirname, 'status-only-tweets.json');
    if (!fs.existsSync(statusOnlyFile)) {
      console.error(`[redownload-status-only] ${statusOnlyFile} が見つかりません。`);
      console.error('先に user-analysis/analyze-downloads-format.js を実行してください。');
      process.exit(1);
    }

    const tweetIds = JSON.parse(fs.readFileSync(statusOnlyFile, 'utf8'));
    if (!Array.isArray(tweetIds) || tweetIds.length === 0) {
      console.log('[redownload-status-only] STATUS_ONLY フォーマットのツイートは見つかりませんでした。');
      process.exit(0);
    }

    log(`STATUS_ONLY フォーマットのツイート ${tweetIds.length} 件を再ダウンロードします。`);

    // 処理済みツイートの読み込み
    const processed = await loadProcessedTweets();
    
    // 既知のエラーIDをSetにして、高速にスキップできるようにする
    const currentErrors = errorManager.getErrorList();
    const errorIdSet = new Set(currentErrors.map(e => e.tweetId));

    // 未処理のツイートをフィルタリング（ログはまとめて出す）
    let skippedAlreadyProcessed = 0;
    let skippedByError = 0;
    const tweetsToDownload = tweetIds.filter(tweetId => {
      // 既に処理済みの場合（再ダウンロードなので、強制的に再処理する）
      // ただし、エラー記録がある場合はスキップ
      if (errorIdSet.has(tweetId)) {
        skippedByError++;
        return false;
      }
      return true;
    });
    
    log(`再ダウンロード対象のツイート: ${tweetsToDownload.length}件`);
    if (skippedAlreadyProcessed > 0) {
      log(`既に処理済みのためスキップ: ${skippedAlreadyProcessed}件`);
    }
    if (skippedByError > 0) {
      log(`エラー記録があるためスキップ: ${skippedByError}件`);
    }
    
    // 進捗情報の初期化
    progressInfo.total = tweetsToDownload.length;
    progressInfo.processed = 0;
    progressInfo.successful = Object.keys(processed.successful).length;
    progressInfo.failed = Object.keys(processed.failed).length;
    progressInfo.noMedia = Object.keys(processed.noMedia).length;
    progressInfo.startTime = Date.now();
    
    // バッチ処理
    console.log(''); // 進捗表示用の空行
    for (let i = 0; i < tweetsToDownload.length; i += CONFIG.batchSize) {
      const batch = tweetsToDownload.slice(i, i + CONFIG.batchSize);
      log(`バッチ処理開始: ${i+1}～${Math.min(i+CONFIG.batchSize, tweetsToDownload.length)}/${tweetsToDownload.length}`);
      
      for (let j = 0; j < batch.length; j++) {
        const tweetId = batch[j];
        const currentIndex = i + j + 1;
        
        // 進捗を更新
        updateProgress(currentIndex - 1, tweetsToDownload.length, tweetId);
        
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
          } else if (result.rateLimit) {
            log(`\nレート制限: ${tweetId} (再試行 ${result.retryCount}/${CONFIG.maxRateLimitRetries})`);
            
            if (result.retryCount < CONFIG.maxRateLimitRetries) {
              log(`レート制限のため ${CONFIG.rateLimitWaitTime / 1000}秒待機します...`);
              await new Promise(resolve => setTimeout(resolve, CONFIG.rateLimitWaitTime));
              
              // 再試行
              const retryResult = await downloadTweet(tweetId, result.retryCount);
              if (retryResult.success) {
                processed.successful[tweetId] = new Date().toISOString();
                progressInfo.successful++;
                log(`\n再試行成功: ${tweetId}`);
              } else if (retryResult.noMedia) {
                processed.noMedia[tweetId] = new Date().toISOString();
                progressInfo.noMedia++;
                log(`\n再試行メディアなし: ${tweetId}`);
              } else {
                processed.failed[tweetId] = new Date().toISOString();
                progressInfo.failed++;
                log(`\n再試行失敗: ${tweetId} - ${retryResult.output}`);
              }
            } else {
              processed.failed[tweetId] = new Date().toISOString();
              progressInfo.failed++;
              log(`\nレート制限により最大再試行回数に達しました: ${tweetId}`);
            }
          } else {
            processed.failed[tweetId] = new Date().toISOString();
            progressInfo.failed++;
            log(`\n失敗: ${tweetId} - ${result.output}`);
          }
        } catch (error) {
          processed.failed[tweetId] = new Date().toISOString();
          progressInfo.failed++;
          log(`\nエラー: ${tweetId} - ${error.message}`);
        }
        
        // 進捗を更新
        updateProgress(currentIndex, tweetsToDownload.length, tweetId);
      }
      
      // バッチ間の待機
      if (i + CONFIG.batchSize < tweetsToDownload.length) {
        await new Promise(resolve => setTimeout(resolve, CONFIG.batchDelay));
      }
    }
    
    // 最終進捗表示
    console.log(''); // 改行
    updateProgress(tweetsToDownload.length, tweetsToDownload.length);
    console.log(''); // 改行
    
    // 処理済みツイートを保存
    await saveProcessedTweets(processed);
    
    // エラーリストを保存
    errorManager.saveErrors();
    
    // 最終結果を表示
    log('--------------------------------------------');
    log(`再ダウンロード完了`);
    log(`- 成功: ${progressInfo.successful}件`);
    log(`- 失敗: ${progressInfo.failed}件`);
    log(`- メディアなし: ${progressInfo.noMedia}件`);
    log('--------------------------------------------');
    
  } catch (error) {
    console.error('予期しないエラーが発生しました:', error);
    log(`予期しないエラー: ${error.message}`);
    process.exit(1);
  }
}

// スクリプト実行
main();









