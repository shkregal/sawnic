#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=${ANDROID_HOME:-"$HOME/Android/Sdk"}
export PATH="${JAVA_HOME:+$JAVA_HOME/bin:}$sdk/build-tools/35.0.0:$PATH"
jarfile="$sdk/platforms/android-35/android.jar"
version=$(node -p "require('./package.json').version")
code=$(node -p "require('./package.json').version.split('.').reduce((n,i)=>n*1000+Number(i),0)")
keys=${SAWNIC_KEY_DIR:-"$HOME/.local/share/sawnic-signing"}
out="$PWD/release/Sawnic-$version-Android.apk"
mkdir -p .build release
b=$(mktemp -d "$PWD/.build/android.XXXXXX")
mkdir -p "$b"/{assets,classes,dex,res/drawable-nodpi}
cp -R android/res/. "$b/res/"
cp assets/icon.png "$b/res/drawable-nodpi/icon.png"
cp LICENSE NOTICE TRADEMARKS.md "$b/assets/"
cp assets/*woff2 assets/disc.svg assets/*txt android/{index.html,mobile.css} "$b/assets/"
cat src/search.css src/select.css src/storage.css src/settings.css src/favoriteTracks.css src/artist.css src/playlist.css src/mixBanner.css >> "$b/assets/mobile.css"
node_modules/.bin/esbuild android/mobile.jsx --bundle --target=chrome100 --minify --jsx=automatic --outfile="$b/assets/mobile.js"
# Reuse the desktop logo so its accent and grooves follow the theme.
node -e 'const fs=require("fs"),file=process.argv[1];fs.writeFileSync(file,fs.readFileSync(file,"utf8").replace("<body>", "<body><div hidden>"+fs.readFileSync("assets/disc.svg","utf8")+"</div>"))' "$b/assets/index.html"
aapt2 compile --dir "$b/res" -o "$b/resources.zip"
aapt2 link -I "$jarfile" --manifest android/AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 35 --version-code "$code" --version-name "$version" -A "$b/assets" -o "$b/base.apk" "$b/resources.zip"
javac --release 11 -encoding UTF-8 -cp "$jarfile" -d "$b/classes" android/java/*.java
jar cf "$b/java.jar" -C "$b/classes" .
d8 --min-api 26 --lib "$jarfile" --output "$b/dex" "$b/java.jar"
zip -qj "$b/base.apk" "$b/dex/classes.dex"
zipalign -f -p 4 "$b/base.apk" "$b/aligned.apk"
if [[ ! -e "$keys/sawnic.p12" ]]; then
 (umask 077; mkdir -p "$keys"
 set -C
 openssl rand -hex 32 >"$keys/signing.pass"
 keytool -genkeypair -alias sawnic -keystore "$keys/sawnic.p12" -storepass:file "$keys/signing.pass" -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Sawnic")
fi
apksigner sign --ks "$keys/sawnic.p12" --ks-pass "file:$keys/signing.pass" --out "$out" "$b/aligned.apk"
apksigner verify --verbose "$out"
aapt dump badging "$out" |head -n 3 || true
