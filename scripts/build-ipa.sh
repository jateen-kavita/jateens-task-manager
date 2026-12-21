#!/usr/bin/env bash
set -euo pipefail

workspace="$(find ios -maxdepth 1 -name '*.xcworkspace' -print -quit)"
test -n "$workspace"
scheme=Daymark
xcodebuild -list -workspace "$workspace" -json > /tmp/daymark-xcode.json
node -e 'const config=require("/tmp/daymark-xcode.json"); if (!config.workspace.schemes.includes("Daymark")) process.exit(1)'
archive="$PWD/artifacts/Daymark.xcarchive"
mkdir -p artifacts/Payload
xcodebuild archive -workspace "$workspace" -scheme "$scheme" -sdk iphoneos \
  -configuration Release -destination 'generic/platform=iOS' -archivePath "$archive" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=
app="$(find "$archive/Products/Applications" -maxdepth 1 -name '*.app' -print -quit)"
test -n "$app"
plist="$app/Info.plist"
read_plist() { /usr/libexec/PlistBuddy -c "Print :$1" "$plist"; }
test "$(read_plist CFBundleIdentifier)" = 'com.jateenpatil.daymark'
test "$(read_plist NSFaceIDUsageDescription)" = 'Allow Daymark to use Face ID to unlock your tasks and notes.'
exe="$(read_plist CFBundleExecutable)"
test -n "$(read_plist MinimumOSVersion)"
lipo -verify_arch arm64 "$app/$exe"
xcrun vtool -show-build "$app/$exe" | grep -E 'platform +IOS$'
test -s "$app/main.jsbundle"
test "$(read_plist NSSupportsLiveActivities)" = 'true'
# The app and its widget must carry the same build number, and the Home Screen icon must be in the bundle.
test "$(read_plist CFBundleVersion)" = "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$app/PlugIns/ExpoWidgetsTarget.appex/Info.plist")"
test -s "$app/AppIcon60x60@2x.png"
test -d "$app/PlugIns/ExpoWidgetsTarget.appex"
# The extension must carry the Live Activity layout itself: sideloaded builds have no shared app group.
registry="$(find "$app/PlugIns/ExpoWidgetsTarget.appex" -name ExpoWidgetsLayoutRegistry.json -print -quit)"
test -n "$registry"
node -e 'const r=require(process.argv[1]); if (!r.liveActivities?.FocusActivity || !r.widgets?.NextUp) process.exit(1)' "$registry"
# Logo and mascots the Live Activity draws ship next to the registry.
for image in daymark-logo.png cat-run.png mouse-run.png; do test -s "$(dirname "$registry")/$image"; done
# So do the fonts that let iOS move the cat; the extension's Info.plist must point at each of them.
widget="$app/PlugIns/ExpoWidgetsTarget.appex"
for font in assets/widget/*.ttf; do
  test -s "$widget/ExpoWidgets.bundle/$(basename "$font")"
  /usr/libexec/PlistBuddy -c 'Print :UIAppFonts' "$widget/Info.plist" | grep -q "ExpoWidgets.bundle/$(basename "$font")"
done
ditto "$app" artifacts/Payload/Daymark.app
(
  cd artifacts
  ditto -c -k --keepParent Payload Daymark.ipa
  unzip -tq Daymark.ipa
  test "$(unzip -Z1 Daymark.ipa | grep -Ec '^Payload/[^/]+\.app/Info\.plist$')" = '1'
  shasum -a 256 Daymark.ipa > Daymark.ipa.sha256
  {
    printf 'Commit: %s\nEnvironment: %s\nVersion: %s\nMinimum iOS: %s\n' "${GITHUB_SHA:-local}" "$DAYMARK_ENVIRONMENT" "$(read_plist CFBundleShortVersionString)" "$(read_plist MinimumOSVersion)"
    printf 'Build: %s\n' "$(read_plist CFBundleVersion)"
    xcodebuild -version
    # Every icon size packed in the app, for checking notification icons.
    xcrun assetutil --info "$app/Assets.car" | grep -E '"RenditionName" : "icon-' | sort -u || true
  } > build-info.txt
)
