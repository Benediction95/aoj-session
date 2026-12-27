#!/bin/bash
# 맥 앱과 설치 파일(dmg) 만들기. recorder 폴더에서: mac/bundle.sh <실행 파일> <만들 폴더>
set -euo pipefail
bin=$1 out=$2
v=$(grep -m1 '^version' Cargo.toml | cut -d'"' -f2)
rm -rf "$out"; mkdir -p "$out/dmg"
app="$out/dmg/AOJ Recorder.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$bin" "$app/Contents/MacOS/aoj-recorder"
cp mac/icon.icns "$app/Contents/Resources/icon.icns"
sed "s/@VERSION@/$v/g" mac/Info.plist > "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"
# 애플 개발자 계정 없이 하는 서명. 서명이 아예 없으면 애플 칩 맥에서는 켜지지도 않아요
codesign --force --sign - --identifier com.aojmusic.recorder "$app"
codesign --verify --strict --verbose=2 "$app"
ln -s /Applications "$out/dmg/Applications"
cp "mac/처음 열 때.txt" "$out/dmg/"
hdiutil create -quiet -volname "AOJ Recorder" -srcfolder "$out/dmg" -format UDZO "$out/AOJ-Recorder-Mac.dmg" || { sleep 5; hdiutil create -volname "AOJ Recorder" -srcfolder "$out/dmg" -format UDZO "$out/AOJ-Recorder-Mac.dmg"; }
ls -la "$out"
