#!/bin/sh
# 公開するファイルだけを site/ に集める
set -e
cd "$(dirname "$0")"
rm -rf site && mkdir site
cp -R index.html manifest.webmanifest favicon.ico icons sw.js offline.js offline-worker.js site/
rm site/icons/build.sh
node .github/actions/offline/build.mjs site
