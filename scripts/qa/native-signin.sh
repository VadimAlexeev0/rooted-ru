#!/usr/bin/env bash
# Signs out of the native app (from Today) and back in, to check that
# signing in lands on Today. Taps by position on a 1080×2424 emulator.
#   PORT=8082 scripts/qa/native-signin.sh <email> <password>
set -euo pipefail
here="$(dirname "$0")"
s="$here/adb.sh"
adb="${ADB:-$HOME/Android/Sdk/platform-tools/adb}"
"$s" tap "Profile and settings"
sleep 4
for _ in 1 2 3 4 5 6 7 8; do "$adb" shell input swipe 540 1900 540 500 250; done
sleep 1
"$s" tap "Sign out"
sleep 2
# Sign out asks first; its dialog's "Sign out" sits under "Stay signed in".
"$adb" shell input tap 540 1502
sleep 4
"$s" tap "I have an account"
sleep 3
"$adb" shell input tap 538 860
sleep 1
"$adb" shell input text "$1"
"$adb" shell input tap 538 1095
sleep 1
"$adb" shell input text "$2"
"$adb" shell input keyevent 111
sleep 1
"$adb" shell input tap 538 1286
for i in 1 2 3 4; do
	sleep 3
	echo "$i $("$s" text | head -c 80)"
done
