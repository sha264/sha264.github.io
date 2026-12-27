#!/bin/sh
# icon.svg から PNG と favicon.ico を作り直す。Google Chrome と ImageMagick（magick）を使う
set -eu
cd "$(dirname "$0")"
chrome=${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# 1024px で描く。$1 は地の角丸（0 は全面塗り）、$2 は出力
draw() {
  { printf '<!DOCTYPE html><style>body{margin:0}svg{display:block;width:1024px;height:1024px}</style>'
    sed "s/rx=\"112\"/rx=\"$1\"/" icon.svg; } > "$tmp/page.html"
  "$chrome" --headless --user-data-dir="$tmp/profile" --no-first-run --hide-scrollbars --force-device-scale-factor=1 \
    --default-background-color=00000000 --window-size=1024,1024 --screenshot="$2" "file://$tmp/page.html" 2>/dev/null
}
draw 112 "$tmp/round.png"
draw 0 "$tmp/full.png"

magick "$tmp/round.png" -resize 192x192 -strip icon-192.png
magick "$tmp/round.png" -resize 512x512 -strip icon-512.png
magick "$tmp/full.png" -resize 512x512 -alpha off -strip icon-maskable-512.png
magick "$tmp/full.png" -resize 180x180 -alpha off -strip apple-touch-icon.png
magick "$tmp/round.png" -define icon:auto-resize=48,32,16 ../favicon.ico
