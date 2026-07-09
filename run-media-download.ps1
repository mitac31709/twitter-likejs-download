Write-Host "メモリ最適化版でメディアダウンロードを実行します..." -ForegroundColor Green
node --max-old-space-size=8192 --expose-gc src/pipeline/media-check-and-download.js
Read-Host "Enterキーを押して終了" 