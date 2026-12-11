#!/usr/bin/env bash
# Quick check of the Drop tab's amount: the chips, typing an amount, and the Drop button label,
# in test mode and in real money mode. Nothing is sent.
adb install -r drop.apk >/dev/null 2>&1
source "$(dirname "$0")/lib.sh"
amt() { echo "$1: $(texts | grep -oE '"= [^"]*"|"Drop [^"]*"|"Enter an amount"|"USD"\|"[^"]*"' | paste -sd' ')"; }

launch; alive launch
adb shell input tap $PX $PY; sleep 6; alive "+ tab"
up; dump; echo "chips: $(tr '>' '\n' < /tmp/ui.xml | grep -E 'text="\$[0-9.,]+"' | grep -oE 'text="[^"]*"|bounds="[^"]*"' | paste -sd' ')"
amt "before chip"
tapre '\$1\.00'; sleep 3; amt "after \$1 chip"; shot amount-chip1
tapre '\$5\.00'; sleep 3; amt "after \$5 chip"; shot amount-chip5
# Type an amount instead.
tapre '5|0' ; sleep 1; adb shell input keyevent KEYCODE_MOVE_END; adb shell input keyevent KEYCODE_DEL; adb shell input text 7; sleep 2; kbd; amt "after typing 7"; shot amount-typed
alive "amount"
echo "screen: $(texts)"

# Real money mode.
adb shell input tap $MX $MY; sleep 4; up; tapre "Real money"; sleep 4
adb shell input tap $PX $PY; sleep 6; totop; up
tapre '\$1\.00'; sleep 3; amt "mainnet after \$1 chip"; shot amount-mainnet
alive "mainnet amount"
adb logcat -d | grep -E "E ReactNativeJS|FATAL|\[guard\]|\[boundary\]" | tail -20
exit 0
