#!/bin/sh
# Turns the recording from readme-media.mjs into the README's demo GIF:
# trims it to the round, plays it at double speed, 12 fps, palette-optimised.
#   scripts/qa/readme-gif.sh <out dir from readme-media.mjs> [seconds=30]
set -eu
dir="$1"
length="${2:-30}"
start=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['start'])" "$dir/times.json")
target="$(cd "$(dirname "$0")/../.." && pwd)/docs/images/study-round.gif"
mkdir -p "$(dirname "$target")"
ffmpeg -loglevel error -y -ss "$start" -i "$dir/round.webm" -t "$((length * 2))" \
  -vf "setpts=0.5*PTS,fps=12,scale=390:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  "$target"
ls -la "$target"
