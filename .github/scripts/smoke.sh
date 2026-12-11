#!/usr/bin/env bash
# Opens Drop on the emulator, taps Hunt, + and Me in the tab bar, and reports any crash.
set -x
mkdir -p shots
adb install -r drop.apk
adb logcat -c
launch() { adb shell monkey -p com.tajudeen.drop -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 20; }
center() { # centre of the first node whose text is $1
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null
  adb shell cat /sdcard/ui.xml | tr '>' '\n' | grep "text=\"$1\"" | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]*' | paste -sd' ' | awk '{print int(($1+$3)/2), int(($2+$4)/2)}'
}
alive() { adb shell pidof com.tajudeen.drop >/dev/null && echo "ALIVE after $1" || echo "CRASHED after $1"; }
launch
adb shell wm size
HUNT=$(center Hunt); ME=$(center Me)
echo "Hunt at $HUNT, Me at $ME"
read HX HY <<<"$HUNT"; read MX MY <<<"$ME"
PX=$(( (HX + MX) / 2 )); PY=$HY
adb shell input tap $HX $HY; sleep 5; alive Hunt
launch; adb shell input tap $PX $PY; sleep 6; alive Plus
launch; adb shell input tap $MX $MY; sleep 6; alive Me
adb logcat -d > shots/logcat.txt
grep -n -A 40 -E "FATAL EXCEPTION|E ReactNativeJS|E AndroidRuntime" shots/logcat.txt | head -300
exit 0
