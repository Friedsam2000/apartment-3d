#!/bin/bash
# usage: shot.sh BUNDLE.html "#hash" OUT.png [width height]   (headless Chrome, software GL, local only)
set -e
W=${4:-1600}; H=${5:-1100}
google-chrome --headless=new --no-sandbox --disable-gpu-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist \
  --hide-scrollbars --window-size=$W,$H --virtual-time-budget=${SHOT_BUDGET:-15000} --screenshot="$3" "file://$(readlink -f "$1")$2" 2>/dev/null | tail -1
