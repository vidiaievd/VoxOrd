#!/usr/bin/env bash
# A file in place of the phone's microphone (plan 91-pronunciation, M6) — only for an APK built
# with `./gradlew assembleRelease -PfakeMic=true`; a store build ignores these files.
#
#   scripts/fake-mic.sh take  a.wav [b.wav …]   queue takes (16-bit PCM WAV, played in name order)
#   scripts/fake-mic.sh ambient room.wav        the room the level check hears between takes
#   scripts/fake-mic.sh clear                   empty the queue
#
# Each `start` of a recording uses the next queued take and moves it to used/. With none queued
# the real microphone is used.
set -euo pipefail
DIR=/sdcard/Android/data/com.voxord/files/fake-mic
cmd=${1:-}; shift || true
case "$cmd" in
  take)
    adb shell "mkdir -p $DIR"
    n=$(date +%s)
    i=0
    for f in "$@"; do
      adb push "$f" "$DIR/take-$n-$(printf %03d $i).wav" >/dev/null
      i=$((i + 1))
    done
    echo "queued $i take(s)" ;;
  ambient) adb shell "mkdir -p $DIR" && adb push "$1" "$DIR/ambient.wav" >/dev/null ;;
  clear) adb shell "rm -rf $DIR/take-*.wav $DIR/ambient.wav $DIR/used" ;;
  *) sed -n 2,10p "$0"; exit 1 ;;
esac
