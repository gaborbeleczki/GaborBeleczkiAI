#!/bin/bash
# Builds build/GRUND-Mac.zip with GRUND.app for Apple chips (runs without Godot). Works on Linux and on a Mac.
# Needs Godot 4.8 with its export templates: GODOT=/path/to/godot tools/build_mac.sh
set -e
cd "$(dirname "$0")/.."
G=${GODOT:-godot}
rm -rf build/mac && mkdir -p build/mac/GRUND
"$G" --headless --path . --import >/dev/null 2>&1 || true
# On a Mac Godot opens a window for a moment: only then can it prepare the shaders, which makes the first start faster.
H=--headless; [ "$(uname)" = Darwin ] && H=
"$G" $H --path . --export-release macOS build/mac/GRUND.zip
unzip -q build/mac/GRUND.zip -d build/mac/GRUND
rm build/mac/GRUND.zip
"$G" --headless --path . -s tools/licences.gd -- "$PWD/build/mac/licences.txt" >/dev/null
cp "tools/mac/OLVASS EL - READ ME.txt" build/mac/GRUND/
{ cat ../CREDITS.md 2>/dev/null || cat CREDITS.md; printf '\n\n'; cat build/mac/licences.txt; } > build/mac/GRUND/Licences.txt
rm -f build/GRUND-Mac.zip
(cd build/mac && zip -9 -qry ../GRUND-Mac.zip GRUND)
ls -la build build/mac/GRUND
