#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
if [[ ! -x "$tools/aapt2" || ! -f "$platform" ]]; then
    echo 'Install Android SDK platform 35 and build-tools 35.0.0 and set ANDROID_HOME.' >&2
    exit 1
fi
VITE_FEISHIN_ANDROID=true node_modules/.bin/vite build --config web.vite.config.ts
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/res/drawable-nodpi" "$work/classes" dist
cp assets/icons/512x512.png "$work/res/drawable-nodpi/icon.png"
cp -R out/web "$work/web"
find "$work/web" -name '*.map' -delete
echo 'window.ANALYTICS_DISABLED = true;' > "$work/web/settings.js"
"$tools/aapt2" compile --dir "$work/res" -o "$work/res.zip"
"$tools/aapt2" link -o "$work/base.apk" -I "$platform" --manifest android/AndroidManifest.xml -A "$work/web" "$work/res.zip"
javac --release 8 -classpath "$platform" -d "$work/classes" android/MainActivity.java
"$tools/d8" --min-api 28 --lib "$platform" --output "$work" "$work"/classes/com/abhiman123/feishin/*.class
jar uf "$work/base.apk" -C "$work" classes.dex
"$tools/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
key="${FEISHIN_LOCAL_KEY:-$HOME/.android/feishin-test.p12}"
umask 077
mkdir -p "$(dirname "$key")"
if [[ -n "${FEISHIN_SIGNING_KEY:-}" ]]; then
    key="$work/release.p12"
    printf %s "$FEISHIN_SIGNING_KEY" | base64 --decode > "$key"
    : "${FEISHIN_KEY_PASSWORD:?Missing signing password}"
elif [[ ! -f "$key" ]]; then
    keytool -genkeypair -keystore "$key" -storetype PKCS12 -alias feishin -keyalg RSA -keysize 3072 \
        -validity 10000 -storepass android -dname 'CN=Feishin Test'
fi
export FEISHIN_KEY_PASSWORD=${FEISHIN_KEY_PASSWORD:-android}
"$tools/apksigner" sign --ks "$key" --ks-pass env:FEISHIN_KEY_PASSWORD --out dist/Feishin-Android.apk "$work/aligned.apk"
"$tools/apksigner" verify --verbose dist/Feishin-Android.apk
