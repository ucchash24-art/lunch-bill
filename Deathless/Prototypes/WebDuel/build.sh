#!/bin/sh
# Compiles the real combat rules to JavaScript and puts the page beside them in out/.
set -e
cd "$(dirname "$0")"
mkdir -p out
emcc bridge.cpp -std=c++20 -O2 -fno-exceptions -I../../Source/Deathless/Public -o out/rules.js \
	-s WASM=0 -s MODULARIZE=1 -s EXPORT_NAME=createRules -s ENVIRONMENT=web --memory-init-file 0 \
	-s EXPORTED_RUNTIME_METHODS=HEAPF64
for f in three.module three.core; do
	../../../node_modules/.bin/esbuild "../../../node_modules/three/build/$f.js" --minify --log-level=error --outfile="out/$f.js"
done
cp index.html game.js world.js fighters.js poses.js sound.js out/
