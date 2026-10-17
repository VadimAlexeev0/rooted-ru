#!/usr/bin/env bash
# Drives the Android emulator for native checks in Expo Go.
#   scripts/qa/adb.sh text                 # visible texts on screen
#   scripts/qa/adb.sh tap "<text or desc>" # taps the first element with it
#   scripts/qa/adb.sh shot <file.png>      # screenshot
#   PORT=8082 scripts/qa/adb.sh open       # opens Metro in Expo Go via adb reverse
# Metro must be restarted after new files are added, or Expo Go falls back to
# an old bundle.
set -euo pipefail
adb="${ADB:-$HOME/Android/Sdk/platform-tools/adb}"

dump() {
	"$adb" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
	"$adb" shell cat /sdcard/ui.xml
}

case "${1:-}" in
text)
	dump | grep -o '\(text\|content-desc\)="[^"]\+"' | sed 's/^[a-z-]*=//' | tr '\n' ' '
	echo
	;;
tap)
	node=$(dump | grep -o "<node[^>]*\(text\|content-desc\)=\"$2\"[^>]*>" | head -1)
	if [ -z "$node" ]; then
		echo "no element \"$2\"" >&2
		exit 1
	fi
	read -r x1 y1 x2 y2 < <(echo "$node" | grep -o 'bounds="[^"]*"' | grep -o '[0-9]\+' | tr '\n' ' '; echo)
	"$adb" shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
	;;
shot)
	"$adb" exec-out screencap -p >"$2"
	;;
open)
	"$adb" reverse "tcp:${PORT:-8081}" "tcp:${PORT:-8081}" >/dev/null
	"$adb" shell am start -a android.intent.action.VIEW -d "exp://127.0.0.1:${PORT:-8081}" >/dev/null
	;;
*)
	echo "usage: adb.sh text | tap <text> | shot <file> | open" >&2
	exit 1
	;;
esac
