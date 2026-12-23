#!/bin/sh
# Compiles the real combat rules to JavaScript and puts the page beside them in out/.
set -e
cd "$(dirname "$0")"
mkdir -p out
emcc bridge.cpp -std=c++20 -O2 -fno-exceptions -I../../Source/Deathless/Public -o out/rules.js \
	-s WASM=0 -s MODULARIZE=1 -s EXPORT_NAME=createRules -s ENVIRONMENT=web --memory-init-file 0 \
	-s EXPORTED_RUNTIME_METHODS=HEAPF64
cp index.html out/index.html
