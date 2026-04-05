# Flutter APK Build Guide - Smallest Size Optimization

## What's Set Up

✅ **Custom Alert Sound**: `alert_parent.wav` configured for bus arrival notifications
✅ **Code Minification**: ProGuard rules configured to remove unused code
✅ **Resource Shrinking**: Enabled to remove unused resources
✅ **Split APKs**: Architecture splits enabled for smaller downloads

---

## Build Commands

### 1️⃣ Clean and Get Dependencies
```bash
cd schoolgate_app
flutter clean
flutter pub get
```

### 2️⃣ Build Release APK (One APK for all architectures)
```bash
flutter build apk --release
```

**Output**: `build/app/outputs/apk/release/app-release.apk`

### 3️⃣ Build Split APKs (Recommended - Smallest Size)
```bash
flutter build apk --release --split-per-abi
```

**Output**: Multiple APKs (one per architecture):
- `app-armeabi-v7a-release.apk` (32-bit, ~40-50MB)
- `app-arm64-v8a-release.apk` (64-bit, ~50-60MB)

**Choose the ARM64 version for modern devices** (most efficient & smallest)

### 4️⃣ Build App Bundle (Google Play)
```bash
flutter build appbundle --release
```

**Output**: `build/app/outputs/bundle/release/app-release.aab`
*Smallest size - Google Play generates optimized APKs per device*

---

## Size Optimization Tips

| Technique | Size Reduction |
|-----------|----------------|
| Split APKs (by ABI) | ~25-30% smaller |
| Code minification | ~15-20% smaller |
| Resource shrinking | ~5-10% smaller |
| **Total optimization** | **~40-50% smaller** |

---

## Expected Sizes

- **Universal APK**: 80-120 MB
- **ARM64 (split)**: 50-70 MB ← **Best choice for most devices**
- **ARM32 (split)**: 40-50 MB (older devices)
- **App Bundle**: 45-60 MB (after Play Store optimization)

---

## Signing the APK (for Production)

```bash
# Create keystore (one-time)
keytool -genkey -v -keystore ~/schoolgate-key.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias flutter

# Create key.properties
cat > android/key.properties << EOF
storePassword=YOUR_STORE_PASSWORD
keyPassword=YOUR_KEY_PASSWORD
keyAlias=flutter
storeFile=/path/to/schoolgate-key.jks
EOF

# Build signed APK
flutter build apk --release --split-per-abi
```

---

## Notification Sound Configuration

✅ **File location**: `android/app/src/main/res/raw/alert_parent.wav`
✅ **Triggered when**: Bus arrives within alert distance to a stop
✅ **Only for bus arrivals**: Regular notifications use default system sound

---

## Installation on Device

```bash
# Install split APK (select the one for your device's architecture)
adb install build/app/outputs/apk/release/app-arm64-v8a-release.apk

# Or install universal APK
adb install build/app/outputs/apk/release/app-release.apk
```

---

## Troubleshooting

**APK won't install?**
- Check minimum SDK: requires Android 5.0+
- Use `adb install -r` to replace existing app

**Sound not playing?**
- Ensure device notification volume is not muted
- Check that `alert_parent.wav` is in `android/app/src/main/res/raw/`
- Verify Flutter clean cache: `flutter clean`

**APK too large?**
- Use split APKs per ABI instead of universal
- Check for unused assets in `assets/` folder
- Remove unnecessary dependencies from `pubspec.yaml`
