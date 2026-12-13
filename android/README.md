# Feishin Offline for Android

This experimental build packages Feishin's mobile web player in a system WebView. It requires Android 9 or newer and an up-to-date Android System WebView. The bundled UI loads locally. Downloads, covers, and lyrics live in the app's IndexedDB storage. Android can reclaim that storage and clearing app data or uninstalling deletes it. This version has no native foreground playback service, so Android may suspend playback when the screen locks.

## Connecting

Connect to Tailscale on the phone first. Use the same Navidrome account as on desktop. Use a trusted HTTPS server address, or an HTTP Tailscale IPv4 address in 100.64.0.0/10 or a full .ts.net hostname. Short HTTP hostnames are blocked. The server or reverse proxy must accept web requests from the app's local origin, http://localhost. Do not disable TLS verification. For offline testing, save a small playlist with the MP3 setting, disconnect from the network, reopen the app and play a saved song.

## Playback handoff

On each device, enable **Settings > General > Resume across devices**. This option requires a server advertising the OpenSubsonic index-based queue extension. The server must retain the client name in changedBy. Use the web or mpv player and a queue from a single account. While enabled, this replaces ordinary automatic server queue saves and writes to the account's existing saved queue.

Pause on one device, then focus another and tap the Resume notification to load the saved queue at the reported position. Accepting replaces the local queue and switches off shuffle. The app checks every 30 seconds and on focus. It ignores snapshots older than a day. If a player closes without pausing, the latest checkpoint can become available after 90 seconds.

A player that sees another active device skips sharing for that listening session. An active player never accepts a remote queue automatically. This is a best-effort check. The server has a single queue per account and no atomic lock, so near-simultaneous starts, clock skew, network loss and sleeping devices can give stale results.

## Building an APK

Use JDK 17, Node 24, the repository's pnpm version, Android SDK platform 35 and Build Tools 35.0.0. Set ANDROID_HOME, run pnpm install, then bash android/build.sh from the repository root. The output is dist/Feishin-Android.apk. The script verifies the signature with apksigner.

The local test signing key defaults to ~/.android/feishin-test.p12. To reuse the original test build's key on the original development machine, set FEISHIN_LOCAL_KEY to the absolute path to android/.signing/test.p12 before building. Keep that key private. A different signing key prevents an in-place upgrade.

The Build Android APK workflow produces an artifact on a manual run, or on a development push changing the Android project or workflow. It uses a new temporary test key on each runner unless repository secrets FEISHIN_SIGNING_KEY (a base64 PKCS12 file containing one key) and FEISHIN_KEY_PASSWORD are configured. Never commit signing material.
