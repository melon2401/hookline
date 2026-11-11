#!/bin/sh
# The site runs the same code and model as the extension. Copy them into docs/.
cd "$(dirname "$0")/.." && mkdir -p docs/src docs/assets
cp src/features.js src/model.js src/lists.js src/score.js docs/src/
cp assets/sites.json assets/link-model.json assets/popular.bin assets/reported.bin assets/common.bin assets/recent.json assets/ui/type.woff2 docs/assets/
cp assets/ui/mark-yellow.png assets/ui/mark-red.png assets/icon-48.png docs/img/
