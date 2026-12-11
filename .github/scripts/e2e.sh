#!/usr/bin/env bash
# End-to-end run of Drop on the emulator with a test wallet (Solana's "fakewallet").
# Covers: connect a wallet, reopen the app (the case that broke Claim and Me), every tab,
# switching modes, picking a spot on the map, making a drop and claiming it in test mode,
# and the real-money path up to the wallet's approval screen, where it declines (nothing spent).
source "$(dirname "$0")/lib.sh"

echo "===== 1. Test mode, connect wallet"
launch; alive launch
adb shell input tap $MX $MY; sleep 4; alive Me
up; tapre "Test mode"; sleep 3; alive "switch to test mode"
adb shell input swipe 540 600 540 1600 300; sleep 1
tapre "Connect wallet"; wallet approve; sleep 6; alive "connect wallet"
waitfor "Wallet" 15; shot me-connected

echo "===== 2. Reopen the app with the wallet saved (this broke Claim, Me and +)"
launch; alive relaunch
adb shell input tap $MX $MY; sleep 5; alive "Me after relaunch"; waitfor "Wallet" 12; shot me-after-relaunch
adb shell input tap $PX $PY; sleep 5; alive "+ after relaunch"; up; up; waitfor "Where should it go\?" 12
adb shell input tap $HX $HY; sleep 5; alive "Hunt after relaunch"; waitfor "Money hidden near you" 12

echo "===== 3. Switch modes back and forth"
adb shell input tap $MX $MY; sleep 4; up
tapre "Real money"; sleep 4; alive "real money"; tapre "Test mode"; sleep 4; alive "test mode again"
adb shell input tap $MX $MY; sleep 3; alive "Me again"

echo "===== 4. Map: open, tap to zoom, search"
adb shell input tap $HX $HY; sleep 4
tapre "Open map"; sleep 25; alive map; shot map
W=540; H=1100
for i in 1 2 3; do adb shell input tap $W $H; sleep 4; done; alive "map taps"; shot map-zoomed
echo "map screen: $(texts)"
adb shell input keyevent KEYCODE_BACK; sleep 3; alive "map back"

echo "===== 5. Make a drop at a spot picked on the map (test mode)"
adb shell input tap $PX $PY; sleep 5
stapre "Pick on map"; sleep 25; alive picker; shot picker
# Search Abuja, then tap in to street level.
tapre "Search a country, state, LGA or street" || adb shell input tap 600 200
sleep 1; adb shell input text "Wuse%sAbuja"; sleep 6; echo "search: $(texts)"; shot search
adb shell input keyevent KEYCODE_BACK; sleep 1
tapre "Wuse[^\"]*" || true; sleep 6; kbd
for i in 1 2 3 4 5; do
  dump; grep -q 'text="Drop it here"' /tmp/ui.xml && break
  adb shell input tap 540 1000; sleep 4
done
echo "picker: $(texts)"; shot picker-zoomed
kbd; tapre "Drop it here"; sleep 4; alive "drop it here"
waitfor "Picked on the map[^\"]*" 10
SPOT_TEXT=$(texts); echo "make: $SPOT_TEXT"
up; sleep 1
# Smallest amount chip, then top up with test SOL if needed, then drop.
dump; CHIP=$(tr '>' '\n' < /tmp/ui.xml | grep -oE 'text="(NGN|₦|\$)[^"]*"' | head -1); echo "chip $CHIP"
stapre '\$5\.00' ; sleep 2; echo "amount: $(texts | grep -oE '"= [^"]*"')"
up
for t in 1 2 3; do if stapre "Get free test SOL"; then sleep 25; texts | grep -q "faucet is busy" || break; sleep 40; else break; fi; done
stapre "A hint, e.g. under the big mango tree[^\"]*" && { sleep 1; adb shell input text "e2e%stest"; sleep 1; kbd; }
echo "before drop: $(texts)"; shot make-ready
if stapre "Drop [^\"]*[0-9][^\"]*"; then
  wallet approve
  waitfor "Dropped\\." 90 && DROPPED=1; shot dropped
  alive "make a drop"
  echo "after drop: $(texts)"
  tapre "See your drop"; sleep 6
fi

echo "===== 6. Claim a drop in test mode"
J=$(curl -fsS "$API/api/drops?net=devnet&vs=usd" || true)
echo "$J" | jq -c '[.drops[] | {id, status, remainingSlots, lat, lng, note}] | .[0:5]' 2>/dev/null
# Only claim the drop this test just made (note "e2e test"), never someone else's.
read -r ID LAT LNG <<<"$(echo "$J" | jq -r '[.drops[] | select(.status=="live" and .remainingSlots>0 and .note=="e2e test")][0] | "\(.id) \(.lat) \(.lng)"' 2>/dev/null)"
if [ -n "$ID" ] && [ "$ID" != null ]; then
  echo "claiming $ID at $LAT,$LNG"
  geo "$LAT" "$LNG"
  adb shell am start -W -a android.intent.action.VIEW -d "drop://drop/$ID" $APP >/dev/null; sleep 12; geo "$LAT" "$LNG"; sleep 6
  alive "open drop"; echo "hunt: $(texts)"; shot hunt
  adb shell input swipe 540 1800 540 900 300; sleep 2
  if tapre "Claim it"; then wallet approve; sleep 4; waitfor "You found it" 60; shot claimed; echo "after claim: $(texts)"; else echo "hunt after scroll: $(texts)"; fi
  alive claim
else
  echo "NO DROP FROM THIS TEST TO CLAIM (the make step did not finish)"
  # Still run the claim up to the wallet on any live test drop, then DECLINE, so nobody's drop is taken.
  read -r ID LAT LNG <<<"$(echo "$J" | jq -r '[.drops[] | select(.status=="live" and .remainingSlots>0)][0] | "\(.id) \(.lat) \(.lng)"' 2>/dev/null)"
  if [ -n "$ID" ] && [ "$ID" != null ]; then
    echo "claim up to the wallet (decline) on $ID"
    geo "$LAT" "$LNG"
    adb shell am start -W -a android.intent.action.VIEW -d "drop://drop/$ID" $APP >/dev/null; sleep 12; geo "$LAT" "$LNG"; sleep 6
    adb shell input swipe 540 1800 540 900 300; sleep 2
    if tapre "Claim it"; then wallet decline; sleep 6; echo "after declined claim: $(texts)"; else echo "hunt: $(texts)"; fi
    alive "claim declined"
  fi
fi

echo "===== 7. Real money path up to the wallet, then decline (nothing is spent)"
geo 6.5244 3.3792
launch
adb shell input tap $MX $MY; sleep 4; up; tapre "Real money"; sleep 4
adb shell input swipe 540 600 540 1600 300; sleep 1
if tapre "Connect wallet"; then wallet approve; sleep 5; fi
alive "mainnet connect"; echo "me mainnet: $(texts)"
adb shell input tap $PX $PY; sleep 6; alive "make mainnet"
totop; up; stapre '\$5\.00'; sleep 2; echo "amount: $(texts | grep -oE '"= [^"]*"')"; up
if stapre "Drop [^\"]*[0-9][^\"]*"; then wallet decline; sleep 6; fi
alive "mainnet drop declined"; echo "make mainnet after: $(texts)"; shot mainnet-declined

echo "===== 8. Long tail: search any Solana token, CoinGecko safety check decides (Real money, nothing spent)"
echo "api trending: $(curl -s -m 40 "$API/api/tokens?vs=usd" | head -c 600)"
echo "api search bonk: $(curl -s -m 40 "$API/api/tokens?q=bonk&vs=usd" | head -c 600)"
launch
adb shell input tap $PX $PY; sleep 6; alive "make for long tail"
up; waitfor "TRENDING ON SOLANA" 30; echo "trending: $(texts)"; shot trending
if stapre "Search a token or paste its address"; then
  adb shell input text BONK; sleep 8; kbd; alive "token search typed"
  waitfor "RESULTS" 20; echo "search results: $(texts)"; shot token-search
  if stapre "Bonk · [^\"]*|BONK · [^\"]*"; then
    sleep 10; alive "token picked"
    waitfor "Safe to drop|Blocked" 30; echo "picked token: $(texts)"; shot token-picked
    stapre "Use SOL, USDC or SKR instead"; sleep 3; alive "back to SOL"
  fi
fi
# Paste an address that isn't a real token: the app must say so, not crash.
adb shell input tap $HX $HY; sleep 4; adb shell input tap $PX $PY; sleep 5; totop
if stapre "Search a token or paste its address"; then
  adb shell input text Fake1111111111111111111111111111111111111; sleep 8; kbd
  echo "bad address: $(texts)"; alive "bad token address"
fi
adb shell input tap $HX $HY; sleep 5; alive "hunt mainnet"
dump; SKRY=$(tr '>' '\n' < /tmp/ui.xml | grep 'text="SKR"' | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]*' | sed -n 2p)
[ -n "$SKRY" ] && adb shell input swipe 900 $((SKRY + 20)) 200 $((SKRY + 20)) 300; sleep 2
tapre "Other tokens"; sleep 3; alive "other tokens chip"; echo "hunt other: $(texts)"
# Back to test mode so the next run starts clean.
adb shell input tap $MX $MY; sleep 3; up; tapre "Test mode"

adb logcat -d > shots/e2e-logcat.txt
echo "===== JS errors seen"
grep -n -E "FATAL EXCEPTION|E AndroidRuntime|\[guard\]|\[boundary\]" shots/e2e-logcat.txt | head -40
grep -n "E ReactNativeJS" shots/e2e-logcat.txt | head -40
grep -n "\[map\]" shots/e2e-logcat.txt | head -10
exit 0
