#!/bin/sh
# Copy the holdout photos and their JSON from ~/Documents/pixel-photos-4/ into photos/holdout/ (git-ignored).
set -eu
src="${1:-$HOME/Documents/pixel-photos-4}"
dst="$(dirname "$0")/photos/holdout"
mkdir -p "$dst"
find "$src" -maxdepth 1 -type f \( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.json' \) -exec cp {} "$dst"/ \;
ls "$dst"
