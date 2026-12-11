#!/usr/bin/env bash
# Shared helpers for the emulator tests (e2e.sh, amount.sh).
set +e
APP=com.tajudeen.drop
API=https://drop-api-qpbl.onrender.com
mkdir -p shots
[ -f fakewallet.apk ] && adb install -r fakewallet.apk || echo "NO TEST WALLET, wallet steps will fail"
adb shell pm grant $APP android.permission.ACCESS_FINE_LOCATION
adb shell pm grant $APP android.permission.ACCESS_COARSE_LOCATION
adb shell pm clear $APP >/dev/null 2>&1; adb shell pm grant $APP android.permission.ACCESS_FINE_LOCATION; adb shell pm grant $APP android.permission.ACCESS_COARSE_LOCATION
geo() { for i in 1 2 3; do adb emu geo fix "$2" "$1" >/dev/null; sleep 1; done; }  # geo LAT LNG
geo 6.5244 3.3792

dump() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > /tmp/ui.xml 2>/dev/null
  # The emulator's own launcher sometimes hangs on Android 14 and covers the screen: press Wait and look again.
  if grep -q "isn't responding" /tmp/ui.xml; then
    local w; w=$(tr '>' '\n' < /tmp/ui.xml | grep -E 'text="(Wait|WAIT)"' | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]*' | paste -sd' ')
    if [ -n "$w" ]; then read -r a1 b1 a2 b2 <<<"$w"; adb shell input tap $(( (a1 + a2) / 2 )) $(( (b1 + b2) / 2 )); echo "dismissed launcher hang"; sleep 2; fi
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > /tmp/ui.xml 2>/dev/null
  fi
}
texts() { dump; tr '>' '\n' < /tmp/ui.xml | grep -o 'text="[^"]\+"' | sed 's/^text=//' | paste -sd'|' | cut -c1-900; }
tapre() { # tap the first node whose whole text matches the ERE $1
  dump
  local b; b=$(tr '>' '\n' < /tmp/ui.xml | grep -E "text=\"($1)\"" | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]*' | paste -sd' ')
  [ -z "$b" ] && { echo "NO TAP '$1'"; return 1; }
  read -r x1 y1 x2 y2 <<<"$b"; adb shell input tap $(( (x1 + x2) / 2 )) $(( (y1 + y2) / 2 )); echo "TAPPED '$1'"; return 0
}
waitfor() { # wait up to $2 seconds for a node whose whole text matches ERE $1
  local n=$(( $2 / 3 )); for i in $(seq 1 $n); do dump; grep -qE "text=\"($1)\"" /tmp/ui.xml && { echo "SEES '$1'"; return 0; }; sleep 3; done
  echo "TIMEOUT '$1' screen: $(texts)"; return 1
}
alive() { adb shell pidof $APP >/dev/null && echo "ALIVE after $1" || { echo "CRASHED after $1"; adb logcat -d | grep -E "FATAL|ReactNativeJS|\[guard\]|\[boundary\]" | tail -20; }; }
focus() { adb shell dumpsys window 2>/dev/null | grep -m1 -E 'mCurrentFocus'; }
wallet() { # $1 = approve | decline. Acts on the test wallet's screen when it opens.
  for i in $(seq 1 12); do
    sleep 3
    if focus | grep -qi fakewallet; then
      echo "wallet screen: $(texts)"
      adb exec-out screencap -p > "shots/wallet-$(date +%s).png"
      if [ "$1" = approve ]; then tapre "AUTHORIZE|Authorize|APPROVE|Approve|SIGN|Sign|SIGN AND SEND|Sign and send|SEND|Send|OK|Allow|ALLOW|Yes|YES|Accept|ACCEPT" && return 0
      else tapre "DECLINE|Decline|REJECT|Reject|DENY|Deny|CANCEL|Cancel|No|NO" && return 0; fi
    fi
  done
  echo "NO WALLET SCREEN (focus: $(focus))"; return 1
}
tabs() {
  dump
  HUNT=$(tr '>' '\n' < /tmp/ui.xml | grep 'text="Hunt"' | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]*' | paste -sd' ' | awk '{print int(($1+$3)/2), int(($2+$4)/2)}')
  ME=$(tr '>' '\n' < /tmp/ui.xml | grep 'text="Me"' | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]*' | paste -sd' ' | awk '{print int(($1+$3)/2), int(($2+$4)/2)}')
  read -r HX HY <<<"$HUNT"; read -r MX MY <<<"$ME"
  [ -z "$HX" ] && { HX=363; HY=1956; MX=792; MY=1956; }
  PX=$(( (HX + MX) / 2 )); PY=$HY
}
launch() { adb shell am force-stop $APP; adb shell monkey -p $APP -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 18; dump; tabs; }
up() { adb shell input swipe 540 1500 540 500 300; sleep 3; }  # wait for the scroll to stop, or the next tap only stops it
stapre() { # tap, scrolling down the page up to 4 times to find it
  for i in 1 2 3 4 5; do tapre "$1" && return 0; up; done; return 1
}
kbd() { adb shell dumpsys input_method | grep -q "mInputShown=true" && { adb shell input keyevent KEYCODE_BACK; sleep 1; echo "closed keyboard"; }; }
shot() { adb exec-out screencap -p > "shots/$1.png"; }
totop() { for i in 1 2 3 4; do adb shell input swipe 540 500 540 1700 200; done; sleep 3; }

