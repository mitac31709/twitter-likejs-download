'use strict';

const { createAppContext } = require('../lib/app-context');
const { ERROR_TYPES } = require('../lib/error-types');

const args = process.argv.slice(2);
const command = args[0];

function printUsage() {
  console.log(`
エラー管理ユーティリティ

使用方法:
  node error-utils.js <command> [options]

コマンド:
  list                    - エラーリストを表示
  summary                 - エラー統計を表示
  clear <tweetId>         - 特定のツイートのエラーをクリア
  clear-all               - 全エラー詳細のみクリア（failed ステータスは残る）
  retry <tweetId>         - 特定のツイートを再試行可能にする（error / failed / メディア失敗をクリア）
  retry-all               - 全 failed（とエラー付き）を再試行可能にする
  reclassify              - 既存エラーを現行ルールで再分類
  type <errorType>        - 特定のエラータイプのツイートを表示
  help                    - このヘルプを表示

エラータイプ:
  ${Object.entries(ERROR_TYPES)
    .map(([key, value]) => `  ${value} - ${key}`)
    .join('\n  ')}
`);
}

function listErrors(state) {
  const errors = state.getErrorList();
  if (errors.length === 0) {
    console.log('エラーはありません');
    return;
  }

  console.log(`\n=== エラーリスト (${errors.length}件) ===`);
  errors.forEach((error) => {
    console.log(`\nツイートID: ${error.tweetId}`);
    console.log(`  タイプ: ${error.type}`);
    console.log(`  日時: ${error.timestamp}`);
    console.log(`  再試行回数: ${error.retry_count}`);
    if (error.details) {
      if (error.details.statusCode) {
        console.log(`  HTTPステータス: ${error.details.statusCode}`);
      }
      if (error.details.isTimeout) {
        console.log(`  タイムアウト: はい`);
      }
      if (error.details.url) {
        console.log(`  URL: ${error.details.url}`);
      }
      if (error.details.mediaType) {
        console.log(`  メディアタイプ: ${error.details.mediaType}`);
      }
      if (error.details.message) {
        console.log(`  エラーメッセージ: ${error.details.message}`);
      }
      const otherDetails = { ...error.details };
      delete otherDetails.statusCode;
      delete otherDetails.isTimeout;
      delete otherDetails.url;
      delete otherDetails.mediaType;
      delete otherDetails.message;
      if (Object.keys(otherDetails).length > 0) {
        console.log(`  その他: ${JSON.stringify(otherDetails, null, 2)}`);
      }
    }
  });
}

function clearError(state, tweetId) {
  if (!tweetId) {
    console.error('ツイートIDを指定してください');
    return;
  }

  if (state.hasError(tweetId)) {
    state.clearError(tweetId);
    console.log(`ツイート ${tweetId} のエラーをクリアしました`);
  } else {
    console.log(`ツイート ${tweetId} にはエラーがありません`);
  }
}

function clearAllErrors(state) {
  state.clearAllErrors();
  console.log('全エラーをクリアしました（tweet_status の failed は残ります）');
  console.log('failed も含めて再試行したい場合: npm run errors -- retry-all');
}

function retryTweet(state, tweetId) {
  if (!tweetId) {
    console.error('ツイートIDを指定してください');
    return;
  }

  const result = state.prepareTweetForRetry(tweetId);
  if (result.retryable) {
    console.log(
      `ツイート ${tweetId} を再試行可能にしました（error クリア / failed ステータス解除 / メディア失敗記録クリア）。`
    );
    console.log('次に npm run download または npm run all を実行してください。');
  } else {
    console.log(`ツイート ${tweetId} には再試行対象の error/failed がありません`);
  }
}

function printReclassifyResult(result) {
  if (!result.changed) {
    console.log('再分類の対象はありません（現行ルールと一致）');
    return;
  }
  console.log(`既存エラーを再分類しました: ${result.changed} 件`);
  for (const [fromTo, n] of Object.entries(result.moved)) {
    console.log(`  ${fromTo}: ${n} 件`);
  }
}

function retryAllFailed(state) {
  const result = state.prepareAllFailedForRetry();
  if (!result.retryable) {
    console.log('再試行対象の failed / error はありません');
    return;
  }
  console.log('全 failed / error を再試行可能にしました:');
  console.log(`  failed ステータス解除: ${result.failedCleared} 件`);
  console.log(`  エラー詳細クリア: ${result.errorsCleared} 件`);
  console.log(`  メディア失敗記録クリア: ${result.mediaFailuresCleared} 件`);
  console.log('次に npm run download（必要なら npm run media）を実行してください。');
}

function showErrorsByType(state, errorType) {
  if (!errorType) {
    console.error('エラータイプを指定してください');
    return;
  }

  const errors = state.getErrorsByType(errorType);
  if (errors.length === 0) {
    console.log(`エラータイプ "${errorType}" のエラーはありません`);
    return;
  }

  console.log(`\n=== エラータイプ "${errorType}" のエラー (${errors.length}件) ===`);
  errors.forEach((error) => {
    console.log(`\nツイートID: ${error.tweetId}`);
    console.log(`  日時: ${error.timestamp}`);
    console.log(`  再試行回数: ${error.retry_count}`);
    if (error.details) {
      if (error.details.statusCode) {
        console.log(`  HTTPステータス: ${error.details.statusCode}`);
      }
      if (error.details.isTimeout) {
        console.log(`  タイムアウト: はい`);
      }
      if (error.details.url) {
        console.log(`  URL: ${error.details.url}`);
      }
      if (error.details.mediaType) {
        console.log(`  メディアタイプ: ${error.details.mediaType}`);
      }
      if (error.details.message) {
        console.log(`  エラーメッセージ: ${error.details.message}`);
      }
      const otherDetails = { ...error.details };
      delete otherDetails.statusCode;
      delete otherDetails.isTimeout;
      delete otherDetails.url;
      delete otherDetails.mediaType;
      delete otherDetails.message;
      if (Object.keys(otherDetails).length > 0) {
        console.log(`  その他: ${JSON.stringify(otherDetails, null, 2)}`);
      }
    }
  });
}

async function main() {
  const ctx = createAppContext({ warnLegacy: false });
  try {
    switch (command) {
      case 'list':
        listErrors(ctx.state);
        break;
      case 'summary': {
        const reclassified = ctx.state.reclassifyErrors();
        if (reclassified.changed > 0) {
          printReclassifyResult(reclassified);
        }
        ctx.state.printErrorSummary();
        break;
      }
      case 'clear':
        clearError(ctx.state, args[1]);
        break;
      case 'clear-all':
        clearAllErrors(ctx.state);
        break;
      case 'retry':
        retryTweet(ctx.state, args[1]);
        break;
      case 'retry-all':
        retryAllFailed(ctx.state);
        break;
      case 'reclassify':
        printReclassifyResult(ctx.state.reclassifyErrors());
        ctx.state.printErrorSummary();
        break;
      case 'type':
        showErrorsByType(ctx.state, args[1]);
        break;
      case 'help':
      case '--help':
      case '-h':
        printUsage();
        break;
      default:
        console.error('不明なコマンドです');
        printUsage();
        process.exitCode = 1;
    }
  } catch (error) {
    console.error(`エラーが発生しました: ${error.message}`);
    process.exitCode = 1;
  } finally {
    ctx.close();
  }
}

if (require.main === module) {
  main();
}
