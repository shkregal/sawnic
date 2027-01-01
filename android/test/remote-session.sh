#!/usr/bin/env bash
# Android 14 integration check. Select a playing computer in Devices and
# background Sawnic. Pass the expected track title as the first argument.
set -eu
: "${ANDROID_SERIAL:?Select the test emulator with ANDROID_SERIAL}"
: "${1:?Pass the expected desktop track title}"
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
session=$(adb shell dumpsys media_session | sed -n '/space.sawn.sawnic\/Sawnic Connect (userId=/,/queueTitle=/p')
check() {
    if ! grep -Fq "$1" <<<"$session"; then
        echo "Missing remote session field: $1" >&2
        exit 1
    fi
}
check 'active=true'
check 'volumeType=REMOTE'
check "description=$1,"
check "state=PlaybackState {state=${2:-PLAYING}("
adb shell dumpsys notification | grep -q 'NotificationRecord(.*pkg=space.sawn.sawnic .*category=transport'
echo 'Remote session, metadata and media notification verified.'
