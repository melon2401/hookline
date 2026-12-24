#!/bin/sh
# The site runs the same code and model as the extension. Copy them into docs/,
# and pack just the extension into docs/hookline.zip for the download page.
cd "$(dirname "$0")/.." && mkdir -p docs/src docs/assets
cp src/features.js src/model.js src/lists.js src/score.js docs/src/
cp assets/sites.json assets/link-model.json assets/popular.bin assets/reported.bin assets/common.bin assets/listed.bin assets/recent.json assets/ui/type.woff2 docs/assets/
cp assets/ui/mark-yellow.png assets/ui/mark-red.png assets/icon-48.png docs/img/
tmp=$(mktemp -d) && mkdir "$tmp/hookline" && cp -R manifest.json src popup assets "$tmp/hookline/"
find "$tmp" -exec touch -t 202601010000 {} + && rm -f docs/hookline.zip && (cd "$tmp" && find hookline -type f | sort | zip -qX9 -@ "$OLDPWD/docs/hookline.zip") ; rm -rf "$tmp"
