# CalmGuard in Oniro Senior Mode

This source patch adds a CalmGuard section to **Settings → Accessibility → Senior Mode**, including the first-use guide. **CalmGuard protection settings** opens the CalmGuard app’s five-choice settings page. On an image where the CalmGuard accessibility service is available, Settings offers an explicit enable confirmation and a disable action for automatic checks from the cooperating browser. It reads enabled state from the platform and requests only the `retrieve` capability. CalmGuard uses it to confirm that the cooperating browser is in the foreground. The browser checks page text on the device and sends CalmGuard only risk indicators.

The stock Settings release implements Senior Mode with fixed page definitions. Its service-list loader has no production UI consumer. The separate CalmGuard HAP owns the five choices and learning state.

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

1. Install the matching CalmGuard development HAP. Open **Settings → Accessibility → Senior Mode**. Find the CalmGuard section both before Senior Mode setup and after enabling Senior Mode.
2. Tap **CalmGuard protection settings**. Confirm that the five controls open and persist. Return to Senior Mode.
3. Tap **Enable automatic browser checks**, then cancel. Confirm the service is still off. Repeat and confirm. Check that the Settings action becomes **Disable automatic browser checks** when the system publishes the enabled state. Open the CalmGuard choices and return to Senior Mode. Confirm the action still reflects the system state and that the cooperating browser can trigger a check with the relevant app choice enabled.
4. Disable the service in Senior Mode and verify checks stop. Reopen Settings and confirm it reads the disabled state. Verify the stock Senior Mode and Enlarge display controls are still usable.

## Build evidence

The patch applied cleanly against the Oniro release mirror and the vendor’s pinned Settings fork. Hvigor 6.24.2 assembled the `phone` HAP against the Full SDK 26.0.0.39 in 3 minutes 58 seconds. The build reported warnings for upstream external platform dependencies.

The vendor development signing workflow produced a HAP with SHA-256 `b629ac970d9605bf372245ee1fa7b90168e7b410a147b533dd777079c04d89b3`. Offline verification passed for the package signature, permission signature and code signatures for ARM64 and x86-64. The new HAP matches stock `com.ohos.settings` version code `601001600` in app and module identity, requested permissions, both signing certificates and the exact provision profile. Its bytecode contains the CalmGuard settings entry and enabled-state subscription. Live UI and package installation are separate verification steps on the development image.
