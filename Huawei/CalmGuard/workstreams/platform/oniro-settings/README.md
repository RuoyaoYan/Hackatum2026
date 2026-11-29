# CalmGuard in Oniro Senior Mode

The patch adds a CalmGuard section to **Settings → Accessibility → Senior Mode** on both the first-use guide and the configured page. **Enable background protections** asks the owner to confirm access and requests the platform’s `retrieve` capability. With the service running, Senior Mode presents five native switches: **Accidental outgoing calls**, **Familiar Wi-Fi**, **Navigation help**, **Scam warnings** and **Family callback**. **CalmGuard options and reset** opens the native preferences for enrollment, learning and reset.

The CalmGuard service persists these choices. Settings sends each request directly to the product bundle and accepts the complete five-switch response only from its product-filtered subscription and only for the current request ID. A timeout shows a retry action and preserves the last confirmed state. Disabling background protections hides the switches. Returning to the page reads the current choices again.

## Apply and compile

Use Linux with the Oniro command-line tools, Node, Java and the **Full OpenHarmony API 26 SDK**. The current Oniro vendor build pins the following Settings fork and module target. In a separate development checkout, set `CALMGUARD_SETTINGS_PATCH` to the absolute path of `senior-mode-calmguard.patch`, then run:

```bash
git clone --branch OpenHarmony-7.0-Release https://github.com/frankplus/applications_settings.git oniro-settings
cd oniro-settings
git checkout --detach e833b68a56b690146b051a29b6a30fa7a3933c3a
git apply --check --whitespace=error "$CALMGUARD_SETTINGS_PATCH"
git apply "$CALMGUARD_SETTINGS_PATCH"
```

The Full SDK build `26.0.0.39` matches the reference emulator image and comes in an archive with Windows and Linux x64 SDKs. Use the `ohos-sdk` subdirectory for your host, then unpack its component ZIPs into an isolated `26` directory. [OpenHarmony CI Full SDK build 20261127_003437](https://cidownload.openharmony.cn/version/Master_Version/OpenHarmony_7.0.0.39/20261127_003437/version-Master_Version-OpenHarmony_7.0.0.39-20261127_003437-ohos-sdk-full_7.0-Release.tar.gz)

Set `OHOS_SDK_HOME` to the SDK base containing the `26` directory. If your Oniro tool version requires the vendor’s compatibility layout, follow its instructions for a separate SDK copy. Run an unsigned build for validation:

```bash
printf 'sdk.dir=%s\n' "$OHOS_SDK_HOME" > local.properties
sed -i 's/"signingConfig": "release"/"signingConfig": ""/' build-profile.json5
ohpm install --all
hvigorw assembleHap --mode module -p module=phone@default -p product=default \
  -p buildMode=debug --no-daemon
```

Expected output is `product/phone/build/default/outputs/default/phone-default-unsigned.hap`. For an authorized development image, use the [Oniro vendor HAP build and image packaging workflow](https://github.com/eclipse-oniro4openharmony/vendor_oniro/blob/3f445b98941a3398772121ac1228416c668871a7/oniro-haps/README.md), with a pinned Settings source revision containing this patch in the local image build. The vendor workflow supplies the compatible system bundle profile and certificate. The [emulator build guide](https://docs.oniroproject.org/device-development/developer-boards/emulator/) covers the base image and its tooling.

## Verify on a development image

1. Install the compatible Settings and CalmGuard development HAPs. Open **Settings → Accessibility → Senior Mode**. Check the CalmGuard section in the guide and on the configured page.
2. Tap **Enable background protections** and cancel. Verify the five switches remain hidden. Repeat and confirm. Wait for the five current values from the service.
3. Toggle each switch in Senior Mode, leave Settings and return. Check that all five values match the confirmed changes. Open **CalmGuard options and reset** and compare the same values. Choose **Keep learning** to leave the owner's history intact when testing the reset dialog.
4. Disable the service. Confirm that the five switches disappear, that the disabled state survives re-entry and that stock Senior Mode and Enlarge display controls still work. Restore the original owner choices after testing.

For a native Wi-Fi check, the owner can remember one connected access point in the detailed preferences. A warning requires a real cellular default and a recent sighting of that access point while Wi-Fi is disconnected. The stock Oniro emulator supports the open VirtWifi network when started with `--wifi`, but its simulated LTE modem supplies calls and SMS only. Stock Oniro can exercise Wi-Fi enrollment and quiet conditions. A positive cellular-to-known-Wi-Fi reminder needs a target with mobile data. [Oniro emulator networking and telephony](https://docs.oniroproject.org/device-development/developer-boards/emulator/#simulating-cellular)

For a family callback check in an isolated emulator, select a synthetic contact in the detailed preferences and allow the call-history permission. Leave a simulated call from that number unanswered, then have the virtual caller hang up. The service checks the matching missed-call record before presenting a reminder. A ringing event alone does not establish the result. [Oniro virtual modem controls](https://docs.oniroproject.org/device-development/developer-boards/emulator/#simulating-cellular)

## Current patch verification

The inline-switch patch passes `git apply --check` against the pinned fork. Run `node --test Huawei/CalmGuard/workstreams/platform/oniro-settings/inline-switches.test.mts` from the project root to exercise the Settings-side request and response handling with a simulated event service. This covers all five writes, stale and malformed replies, timeout recovery and the master switch.

## Historical build evidence for the browser-only Settings entry

The earlier browser-only patch applied cleanly against the Oniro release mirror and the vendor’s pinned Settings fork. Hvigor 6.24.2 assembled the `phone` HAP against the Full SDK 26.0.0.39 in 3 minutes 58 seconds. The build reported warnings for upstream external platform dependencies.

The vendor development signing workflow produced a HAP with SHA-256 `b629ac970d9605bf372245ee1fa7b90168e7b410a147b533dd777079c04d89b3`. Offline verification passed for the package signature, permission signature and code signatures for ARM64 and x86-64. That earlier HAP matched stock `com.ohos.settings` version code `601001600` in app and module identity, requested permissions, both signing certificates and the exact provision profile. Its bytecode contains the CalmGuard settings entry and enabled-state subscription. This hash identifies the earlier package. The inline-switch package requires its own build and live verification.
