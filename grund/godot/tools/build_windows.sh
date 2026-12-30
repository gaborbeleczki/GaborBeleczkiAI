#!/bin/bash
# Builds build/GRUND.exe (one file, runs without Godot) and build/GRUND-Windows.zip.
# Needs Godot 4.8 with its export templates: GODOT=/path/to/godot tools/build_windows.sh
set -e
cd "$(dirname "$0")/.."
G=${GODOT:-godot}
rm -rf build && mkdir -p build/GRUND
"$G" --headless --path . --import >/dev/null 2>&1 || true
"$G" --headless --path . --export-release Windows build/GRUND/GRUND.exe
"$G" --headless --path . -s tools/licences.gd -- "$PWD/build/licences.txt" >/dev/null
crlf() { printf '\xEF\xBB\xBF'; sed 's/\r$//; s/$/\r/' "$1"; } # so that Notepad shows it properly
crlf "tools/windows/OLVASS EL - READ ME.txt" > "build/GRUND/OLVASS EL - READ ME.txt"
{ cat ../CREDITS.md; printf '\n\n'; cat build/licences.txt; } > build/all.txt
crlf build/all.txt > "build/GRUND/Licences.txt"
rm build/licences.txt build/all.txt
(cd build && zip -9 -qr GRUND-Windows.zip GRUND)
ls -la build build/GRUND
