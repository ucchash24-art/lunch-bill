#!/usr/bin/env bash
# Compiles and runs the engine-free rules. Needs only a C++20 compiler (CXX to choose one).
set -euo pipefail
cd "$(dirname "$0")"
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
"${CXX:-c++}" -std=c++20 -Wall -Wextra -Wshadow -Wconversion -Werror -fno-exceptions -fno-rtti ${CXXFLAGS:-} -I ../Source/DimensionRacer/Public main.cpp -o "$out/t"
"$out/t"
