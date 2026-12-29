# hani

Your money, tasks, bookmarks and notes, in blocks. hani is a small personal app for Android and macOS with a woodland look and a squirrel called Hazel. Everything you add stays on your device: there is no account and no login. If you want the same stash on several devices, you can turn on sync, which is end to end encrypted with a key only you hold.

## What's inside

hani is a stack of full-screen blocks. Tap a section or slide across the bottom bar to switch, or hold it to jump to any block and reorder them.

- **Money**: set a monthly budget, log spending, and watch your acorn jar. Swipe left for every entry.
- **Tasks**: a day planner with a day strip, a progress dial, and tasks that hold sub-tasks.
- **Bookmarks**: collections that nest, tags, favourites, trash, and import from a browser bookmarks file.
- **Notes**: notes in folders, with tags.

The app follows your system light or dark setting, on the phone and on the Mac. Settings → Colors has six themes: Woodland, Sagebrush, Rosehip, Heather, Tidepool and Clay, each with a light and a dark version.

## Backups

Settings → Back up saves everything (money, tasks, bookmarks, notes, block order and theme) to one `hani-backup-<date>.json` file. Restore it from Settings, from the welcome tour on the phone ("I have a backup"), or from the welcome prompt on the Mac. The same file works on both, so it is also how you move your stash between devices. Restoring replaces what is on the device.

## Sync

Sync is off until you turn it on in Settings → Sync.

- Turning it on makes a **stash key** on your device. It is kept in the system keychain (Keychain on Apple devices, Keystore on Android) and shown to you once so you can save it in your password manager.
- Every record (an expense, a task, a link, a note) is sealed on the device with XChaCha20-Poly1305 before it is sent. The server stores opaque ids, a timestamp per record and ciphertext. It never sees the key, so it cannot read anything.
- Another device joins by entering the same key in Settings → Sync → Join your stash. What is already on it is merged in.
- Changes are merged record by record, newest change wins, so editing a note on one device and ticking a task on another never collide.
- There is no account to recover. If you lose the key and every device that holds it, the synced copy cannot be opened. What is on each device is not affected.

The server is a small Cloudflare Worker in [`sync-server/`](sync-server/README.md) that you deploy to your own account. Build the app with `EXPO_PUBLIC_SYNC_URL=https://<your-worker>` to have its address filled in, or type the address when turning sync on.

## Download

Get the latest build from the [Releases page](https://github.com/shashmit/hani/releases/latest).

| Platform | File | Needs |
| --- | --- | --- |
| Android | `hani-<version>-android.apk` | Android 8.0 or newer, 64-bit ARM phone (nearly every phone) |
| Android, other devices | `hani-<version>-android-universal.apk` | Android 8.0 or newer; older 32-bit phones, emulators and Chromebooks |
| macOS | `hani-<version>-macos-arm64.dmg` | Apple silicon Mac, macOS 10.13 or newer |

### Installing on Android

Open the APK on your phone and allow your browser or file manager to install apps when Android asks.

### Installing on macOS

Open the DMG and drag hani into Applications. The app is not notarized by Apple, so the first launch is blocked. To allow it, run this once in Terminal:

```bash
xattr -dr com.apple.quarantine /Applications/hani.app
```

## Build from source

You need Node.js 20 or newer. The desktop app also needs [Rust](https://rustup.rs), and the Android app needs the Android SDK and a JDK.

```bash
npm install
npm run lint
npm run typecheck
npm test
```

**Android**

```bash
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
```

**macOS**

```bash
npm run desktop        # run in development
npm run desktop:build  # build the .app and .dmg
```

## Tech

[Expo](https://expo.dev) (SDK 58) and React Native with Expo Router, Reanimated and Zustand. The desktop app wraps the web build in [Tauri](https://tauri.app). Data is stored locally on each device; optional sync uses [@noble/ciphers](https://github.com/paulmillr/noble-ciphers) and a Cloudflare Worker with D1.
