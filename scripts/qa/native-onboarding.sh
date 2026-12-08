#!/usr/bin/env bash
# Walks native onboarding in Expo Go on the emulator, from Welcome to the first
# round, signing up a throwaway account on the stage Metro points at.
#   scripts/qa/native-onboarding.sh [shots dir]
# Start signed out on Welcome. Each screen is saved as a numbered PNG. The
# account's email is written to <shots dir>/account.txt; its password is
# random and never printed.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
adb="${ADB:-$HOME/Android/Sdk/platform-tools/adb}"
out="${1:-.scratch/native/onboarding}"
mkdir -p "$out"

texts() { "$here/adb.sh" text | tr '"' '\n' | grep -v '^[[:space:]]*$' || true; }
tap() { "$here/adb.sh" tap "$1" >/dev/null; }
type_into() {
	tap "$1"
	sleep 1
	"$adb" shell input text "$2"
	"$adb" shell input keyevent 111 # hide the keyboard (Escape)
	sleep 1
}
# Holds the centre of the first element whose text starts with $1.
hold() {
	local node x1 y1 x2 y2
	"$adb" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
	node=$("$adb" shell cat /sdcard/ui.xml | grep -o "<node[^>]*text=\"$1[^>]*>" | head -1)
	read -r x1 y1 x2 y2 < <(echo "$node" | grep -o 'bounds="[^"]*"' | grep -o '[0-9]\+' | tr '\n' ' '; echo)
	"$adb" shell input swipe $(((x1 + x2) / 2)) $(((y1 + y2) / 2)) $(((x1 + x2) / 2 + 1)) $(((y1 + y2) / 2 + 1)) 3500
}

email="qa-onboarding-$(date +%s)@example.com"
password="qa-$(openssl rand -hex 8)"
echo "$email" >"$out/account.txt"

for step in $(seq -w 1 24); do
	screen=$(texts)
	"$here/adb.sh" shot "$out/$step.png"
	echo "[$step] $(echo "$screen" | sed -n '2,4p' | tr '\n' '|' | cut -c1-120)"
	case "$screen" in
	*"Round progress"* | *"Skip today"*)
		echo "first round reached"
		exit 0
		;;
	*"Building your first round"*) sleep 3 ;;
	*"Start learning"*) tap "Start learning" ;;
	*"What should we call you?"*)
		type_into "Your first name" "Sam"
		tap "Continue"
		;;
	*"Why Russian"*) tap "Travel" ;;
	*"Can you read"*) tap "Yes" ;;
	*"How much Russian do you know?"*) tap "Some basics" ;;
	*"How much time a day?"*) tap "5 minutes" ;;
	*"Commit to "*) hold "Hold to" || true ;;
	*"When should we remind you?"*)
		tap "Evening"
		tap "Continue"
		;;
	*"Save your plan"*)
		type_into "Email" "$email"
		type_into "Password, at least 8 characters" "$password"
		tap "Create account"
		sleep 6
		;;
	*"Start round"*) tap "Start round" ;;
	*"Start with the alphabet"*) tap "Start with the alphabet" ;;
	*"Not now"*) tap "Not now" ;;
	*"Continue"*) tap "Continue" ;;
	*)
		echo "unknown screen, stopping"
		exit 1
		;;
	esac
	sleep 3
done
echo "gave up after 24 screens"
exit 1
