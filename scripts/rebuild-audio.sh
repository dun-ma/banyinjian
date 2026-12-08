#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Compile the two WASM modules and their JS bindings from the bundled source.
set -euo pipefail
if [[ $# -ne 1 || -e "$1" ]]; then
  echo 'Usage: bash scripts/rebuild-audio.sh NEW_OUTPUT_DIRECTORY' >&2
  exit 2
fi
root=$(cd "$(dirname "$0")/.." && pwd)
web="$root"
[[ -f "$web/index.html" ]] || web="$root/dist"
archive="$web/vendor/audio-sources-v0.1.0.tar.gz"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
tar -xzf "$archive" -C "$work"
# Keep immutable release pins in one place. The old SDK images are amd64.
run_build() {
  local image="$1" project="$2"
  shift 2
  docker run --rm --platform linux/amd64 -v "$work:/work" -w "/work/$project" \
    --user "$(id -u):$(id -g)" -e HOME=/tmp "$image" "$@"
}

# Satisfy the upstream build script's source-cache check with a real local tarball.
mkdir -p "$work/rubberband-wasm/lib"
tar -cjf "$work/rubberband-wasm/lib/rubberband-3.3.0.tar.bz2" -C "$work" rubberband-3.3.0
mv "$work/rubberband-3.3.0" "$work/rubberband-wasm/lib/rubberband"
run_build emscripten/emsdk:3.1.14 rubberband-wasm bash ./build.sh
run_build node:16.20.2-bullseye rubberband-wasm sh -ec 'npm ci --no-audit --no-fund && npm run build-rollup'

# Only the MP3 encoder is shipped. This version define equals upstream printVersion.ts.
media=wasm-media-encoders
run_build emscripten/emsdk:2.0.8 "$media" make wasm/mp3.wasm \
  'emcc_flags=-Oz -flto' 'emcc_linker_flags=-Oz -flto -Wl,--strip-all' \
  'package_version_define=-DNODE_PACKAGE_VERSION=\"wasm-media-encoders-0.7.0\"'
# The UMD config loads the WASM externally. Select it from upstream's four builds.
sed 's/export default \[mainConfig, esmConfig, esnextConfig, umdConfig\]/export default umdConfig/' \
  "$work/$media/rollup.config.ts" > "$work/$media/rollup.umd.config.ts"
run_build node:20.18.0-bookworm "$media" sh -ec '
  npx --yes @yarnpkg/cli-dist@4.1.1 install --immutable
  NODE_ENV=production npx --yes @yarnpkg/cli-dist@4.1.1 exec rollup --config rollup.umd.config.ts --configPlugin typescript
'
mkdir -p "$1"
cp "$work/rubberband-wasm/dist/index.umd.js" "$1/rubberband.js"
cp "$work/rubberband-wasm/dist/rubberband.wasm" "$1/rubberband.wasm"
cp "$work/$media/dist/umd/WasmMediaEncoder.min.js" "$1/mp3-encoder.js"
cp "$work/$media/wasm/mp3.wasm" "$1/mp3.wasm"
