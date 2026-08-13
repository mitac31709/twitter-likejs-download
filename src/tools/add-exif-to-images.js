const fs = require('fs-extra');
const path = require('path');
const piexif = require('piexifjs');
const sharp = require('sharp');
const { ensureEnvLoaded, resolveConfig } = require('../lib/config');
const { renderStatusLines, clearStatusPanel, logSticky } = require('../lib/status-panel');

ensureEnvLoaded();
const _paths = resolveConfig().paths;
const downloadsDir = _paths.downloadsDir;
const photosDir = _paths.photosDir;
const BATCH_SIZE = 50;
const VERBOSE = process.env.EXIF_VERBOSE === '1';
const vlog = (...args) => {
  if (VERBOSE) console.log(...args);
};

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
const EXIF_SUPPORTED_EXTENSIONS = ['.jpg', '.jpeg'];

// 【重要】JSの文字列(UTF-16)をExif用バイナリ文字列(UTF-8)に変換するヘルパー
// これを通さないと日本語が含まれる場合にpiexifjsが壊れます
function toExifString(str) {
  return Buffer.from(str, 'utf8').toString('binary');
}

// ファイルが画像ファイルかどうかを判定
function isImageFile(filename) {
  const ext = path.extname(filename).toLowerCase();
  return IMAGE_EXTENSIONS.includes(ext);
}

// Exif対応の画像ファイルかどうかを判定
function isExifSupported(filename) {
  const ext = path.extname(filename).toLowerCase();
  return EXIF_SUPPORTED_EXTENSIONS.includes(ext);
}

// ディレクトリ一覧を取得
function getTweetIds() {
  const ids = [];
  try {
    if (!fs.existsSync(downloadsDir)) {
        console.error(`エラー: downloadsディレクトリが見つかりません: ${downloadsDir}`);
        return [];
    }
    const entries = fs.readdirSync(downloadsDir);
    for (const entry of entries) {
      const fullPath = path.join(downloadsDir, entry);
      if (fs.statSync(fullPath).isDirectory()) {
        ids.push(entry);
      }
    }
  } catch (error) {
    console.error(`downloadsディレクトリの読み込みエラー: ${error.message}`);
  }
  return ids;
}

// ツイートデータからExif情報を生成
function createExifData(tweetData) {
  // 作成日時をExif形式に変換
  let dateTime = '';
  if (tweetData.createdAt) {
    const date = new Date(tweetData.createdAt);
    if (!isNaN(date.getTime())) {
        const year = date.getUTCFullYear();
        const month = String(date.getUTCMonth() + 1).padStart(2, '0');
        const day = String(date.getUTCDate()).padStart(2, '0');
        const hours = String(date.getUTCHours()).padStart(2, '0');
        const minutes = String(date.getUTCMinutes()).padStart(2, '0');
        const seconds = String(date.getUTCSeconds()).padStart(2, '0');
        dateTime = `${year}:${month}:${day} ${hours}:${minutes}:${seconds}`;
    }
  }
  
  // 作者情報 (@username はASCIIなので安全だが念のため変換)
  let artist = '';
  if (tweetData.author && tweetData.author.username) {
    artist = `@${tweetData.author.username}`;
  }
  
  // ツイートURL
  const tweetUrl = `https://twitter.com/i/web/status/${tweetData.id}`;
  
  // ツイート本文
  let descriptionRaw = tweetData.description || tweetData.full_text || tweetData.text || '';
  let description = '';
  if (descriptionRaw) {
    description = descriptionRaw.replace(/\n/g, ' ').trim();
    if (description.length > 2000) {
      description = description.substring(0, 1997) + '...';
    }
  }
  
  // UserComment
  const userComment = {
    tweetId: tweetData.id,
    tweetUrl: tweetUrl,
    date: dateTime,
    author: artist
  };
  const userCommentStr = JSON.stringify(userComment);

  const exifObj = {
    '0th': {},
    'Exif': {},
    'GPS': {},
    'Interop': {},
    '1st': {},
    'thumbnail': null
  };
  
  // 0th IFD
  if (dateTime) exifObj['0th'][piexif.ImageIFD.DateTime] = dateTime;
  
  if (description) {
      // 【修正点】日本語を含む文字列をUTF-8バイナリに変換してセット
      exifObj['0th'][piexif.ImageIFD.ImageDescription] = toExifString(description); 
  }
  
  if (artist) {
      exifObj['0th'][piexif.ImageIFD.Artist] = toExifString(artist);
  }
  
  exifObj['0th'][piexif.ImageIFD.Copyright] = toExifString(tweetUrl);
  
  // Exif IFD
  if (dateTime) {
    exifObj['Exif'][piexif.ExifIFD.DateTimeOriginal] = dateTime;
    exifObj['Exif'][piexif.ExifIFD.DateTimeDigitized] = dateTime;
  }
  
  if (userCommentStr) {
      // UserCommentも安全のため変換を通す
      exifObj['Exif'][piexif.ExifIFD.UserComment] = toExifString(userCommentStr);
  }
  
  return exifObj;
}

// 画像ファイルにExifデータを追加して保存
async function addExifToImage(inputPath, outputPath, exifData) {
  try {
    const ext = path.extname(inputPath).toLowerCase();
    let jpegBinaryStr = null;

    // A. 既にJPEGの場合
    if (ext === '.jpg' || ext === '.jpeg') {
      const jpegBuffer = fs.readFileSync(inputPath);
      jpegBinaryStr = jpegBuffer.toString('binary');
    } 
    // B. JPEG以外の場合（Sharpでメモリ上で変換）
    else {
      const jpegBuffer = await sharp(inputPath)
        .jpeg({ quality: 90, mozjpeg: true })
        .toBuffer();
      jpegBinaryStr = jpegBuffer.toString('binary');
    }

    // Exifのロード
    let existingExif = {};
    try {
        existingExif = piexif.load(jpegBinaryStr);
    } catch (e) {
        existingExif = { '0th':{}, 'Exif':{}, 'GPS':{}, 'Interop':{}, '1st':{}, 'thumbnail':null };
    }

    // マージ
    const mergedExif = {
        '0th': { ...existingExif['0th'], ...exifData['0th'] },
        'Exif': { ...existingExif['Exif'], ...exifData['Exif'] },
        'GPS': existingExif['GPS'] || {},
        'Interop': existingExif['Interop'] || {},
        '1st': existingExif['1st'] || {},
        'thumbnail': existingExif['thumbnail'] || null
    };

    // Exifダンプ
    let exifBytes;
    try {
        exifBytes = piexif.dump(mergedExif);
    } catch (dumpError) {
        console.warn(`Exif生成警告: ダンプに失敗しました。メタデータなしで保存します。(${dumpError.message})`);
        const finalBuffer = Buffer.from(jpegBinaryStr, 'binary');
        fs.writeFileSync(outputPath, finalBuffer);
        return true;
    }

    // 画像へ挿入
    const newJpegBinaryStr = piexif.insert(exifBytes, jpegBinaryStr);
    const newJpegBuffer = Buffer.from(newJpegBinaryStr, 'binary');

    fs.writeFileSync(outputPath, newJpegBuffer);
    return true;

  } catch (error) {
    console.error(`Exif追加致命的エラー: ${path.basename(inputPath)} - ${error.message}`);
    return false;
  }
}

// ツイートディレクトリを処理
async function processTweetDir(tweetId) {
  const tweetDir = path.join(downloadsDir, tweetId);
  const candidates = ['tweet-data.json', `${tweetId}.json`, 'tweet.json'];
  let jsonPath = null;
  
  for (const cand of candidates) {
      const p = path.join(tweetDir, cand);
      if (fs.existsSync(p)) {
          jsonPath = p;
          break;
      }
  }
  
  if (!jsonPath) {
    return { tweetId, status: 'skipped', reason: 'json_not_found', processed: 0, errors: 0 };
  }
  
  let data;
  try {
    data = fs.readJSONSync(jsonPath);
  } catch (e) {
    return { tweetId, status: 'error', reason: 'json_parse_error', processed: 0, errors: 0 };
  }
  
  let files;
  try {
    files = fs.readdirSync(tweetDir);
  } catch (e) {
    return { tweetId, status: 'error', reason: 'dir_read_error', processed: 0, errors: 0 };
  }
  
  const imageFiles = files.filter(file => {
    const filePath = path.join(tweetDir, file);
    try {
        return fs.statSync(filePath).isFile() && isImageFile(file);
    } catch { return false; }
  });
  
  if (imageFiles.length === 0) {
    return { tweetId, status: 'skipped', reason: 'no_images', processed: 0, errors: 0 };
  }
  
  const exifData = createExifData(data);
  let processedCount = 0;
  let errorCount = 0;
  
  for (const filename of imageFiles) {
    const inputPath = path.join(tweetDir, filename);
    const ext = path.extname(filename).toLowerCase();
    const baseName = path.basename(filename, ext);
    
    // 出力ファイル名
    const outputFilename = `${tweetId}_${baseName}.jpg`;
    const outputPath = path.join(photosDir, outputFilename);
    
    // 処理済みスキップ
    if (fs.existsSync(outputPath)) {
        processedCount++;
        continue; 
    }

    try {
      const success = await addExifToImage(inputPath, outputPath, exifData);
      if (success) {
        processedCount++;
        vlog(`処理完了: ${filename} -> ${outputFilename}`);
      } else {
        errorCount++;
      }
    } catch (error) {
      console.error(`処理エラー: ${filename} - ${error.message}`);
      errorCount++;
    }
  }
  
  return {
    tweetId,
    status: processedCount > 0 ? 'completed' : 'error',
    processed: processedCount,
    errors: errorCount
  };
}

// バッチ処理
async function processBatch(items, processor, batchSize = BATCH_SIZE) {
  const results = [];
  const started = Date.now();
  let processedImages = 0;
  let imageErrors = 0;

  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchResults = await Promise.all(batch.map(processor));
    results.push(...batchResults);

    for (const r of batchResults) {
      processedImages += r.processed || 0;
      imageErrors += r.errors || 0;
    }

    const progress = Math.min(i + batchSize, items.length);
    const pct = Math.round((progress / items.length) * 100);
    const barWidth = 28;
    const filled = Math.min(barWidth, Math.floor((progress / items.length) * barWidth));
    const bar = '[' + '='.repeat(filled) + ' '.repeat(barWidth - filled) + ']';
    const elapsedSec = Math.floor((Date.now() - started) / 1000);
    renderStatusLines([
      '── Exif データ追加 ──',
      `${bar}  ${pct}%`,
      `ディレクトリ ${progress} / ${items.length}`,
      `生成 ${processedImages}  ·  失敗 ${imageErrors}`,
      `経過 ${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`,
    ]);
  }

  clearStatusPanel();
  return results;
}

// メイン処理
async function main() {
  try {
    logSticky('=== Exifデータ追加処理開始 ===');
    if (!VERBOSE) {
      logSticky('（ヒント: ファイル単位ログを出すには EXIF_VERBOSE=1）');
    }
    await fs.ensureDir(photosDir);

    const tweetIds = getTweetIds();
    logSticky(`処理対象ディレクトリ数: ${tweetIds.length}`);

    if (tweetIds.length === 0) return;

    const results = await processBatch(tweetIds, processTweetDir);

    const stats = {
      total: results.length,
      completed: results.filter((r) => r.status === 'completed').length,
      skipped: results.filter((r) => r.status === 'skipped').length,
      error: results.filter((r) => r.status === 'error').length,
      totalProcessed: results.reduce((sum, r) => sum + (r.processed || 0), 0),
      totalErrors: results.reduce((sum, r) => sum + (r.errors || 0), 0),
    };

    logSticky('=== 最終結果 ===');
    logSticky(`ディレクトリ総数: ${stats.total}`);
    logSticky(`完了(Dir): ${stats.completed}`);
    logSticky(`スキップ(Dir): ${stats.skipped}`);
    logSticky(`エラー(Dir): ${stats.error}`);
    logSticky('------------------------');
    logSticky(`生成された画像枚数: ${stats.totalProcessed}`);
    logSticky(`失敗した画像枚数: ${stats.totalErrors}`);
    logSticky(`保存先: ${photosDir}`);
  } finally {
    clearStatusPanel();
  }
}

main().catch((error) => {
  clearStatusPanel();
  console.error('予期せぬエラーが発生しました:', error);
  process.exit(1);
});