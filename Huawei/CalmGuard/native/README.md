# Run CalmGuard on Oniro and the Pura 70

This API 20 Stage app opens the five CalmGuard protections. The installed lab bundle is `org.hackatum.calmguard.wifi`, version `0.2.0`. Its original Wi-Fi probe identifier keeps the zero-permission starter `org.hackatum.calmguard` available for comparison. The original starter and its launch instructions are preserved at [ea362a7](https://github.com/RuoyaoYan/Hackatum2026/tree/ea362a7ff004c69417191048dc334277c7b09af7/Huawei/CalmGuard/native).

## Run the demo on the configured Pura 70

1. Open **CalmGuard test browser → Open practice pages**. If a page is already open, tap **Payment reminder**. The reminder stays quiet.
2. Tap **Urgent notice**. On the tested phone the already-enabled CalmGuard service raised a warning above the browser.
3. Tap **Verify separately**. The warning closes and the same urgent page remains visible.

For another automatic run, allow five minutes after the previous warning for that protection and context. For an explicit check, tap **Check this page in CalmGuard → Check this text**. These two practice pages run locally. The automatic test used the cooperating browser and the handset's existing service connection. [Verified Pura build and results](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7251807394)

## Accessibility integration

On an image built with the [Oniro Settings change](../workstreams/platform/oniro-settings/README.md), **CalmGuard protection settings** appears under **Accessibility → Senior Mode**. It opens the owner controls without starting the development dashboard. The separate Settings consent action lets the OS connect or disconnect `CalmGuardBrowserService`. Automatic scam checks require both that connection and the owner's **Scam warnings** choice. A fresh owner profile starts with every protection off. The accessibility service independently rereads the saved choice when the owner changes it and before handling a browser event. Changing the choice invalidates pending browser work.

The service requests the OS `retrieve` capability and scopes its accessibility listener to the CalmGuard practice browser. Before showing an automatic warning, it reads only the active root element’s bundle name to confirm the practice browser is in front. It stays quiet if the identity cannot be confirmed. The browser checks text on the device and sends CalmGuard only categorical risk indicators. The service does not traverse screen elements or request gesture, key, or screenshot access. The other four choices retain their documented advisory or test scope until suitable background inputs are verified on the target.

## Build the exact lane sources

Use Node 24, Oniro App Builder 0.23.0, the **OpenHarmony Full SDK 6.0.0.47** (API 20) and the **Huawei command-line tools 6.1.1.280** (Hvigor 6.24.2). The build uses the OpenHarmony declarations from the Full SDK. The commercial SDK bundled in the Huawei tools serves a different runtime.

From the repository root, point `ONIRO_SDK_ROOT_DIR` at the directory containing `windows/20` or `linux/20` and `ONIRO_CMD_TOOLS_PATH` at the matching command-line tools root. Stage the checkout before signing. The stage contains the native project, Lukas’s exact ArkTS model and case inputs, and the warning lane’s shared card. The staging command requires a new directory outside the checkout, under an existing private parent.

~~~powershell
node --version
oniro-app --version
oniro-app cmdtools status
node --test Huawei/CalmGuard/workstreams/platform/kickoff.test.mts
node --test "Huawei/CalmGuard/**/*.test.mts"
$stage = Join-Path ([IO.Path]::GetTempPath()) ("calmguard-" + [guid]::NewGuid().ToString("N"))
node Huawei/CalmGuard/workstreams/platform/stage-native.mjs $stage
if ($LASTEXITCODE -ne 0) { throw 'Stage failed' }
Push-Location $stage
try {
    oniro-app sign --apl system_basic --app-feature hos_system_app --acls ohos.permission.ACCESSIBILITY_EXTENSION_ABILITY --app-privilege-capabilities AllowAppUsePrivilegeExtension
    if ($LASTEXITCODE -ne 0) { throw 'Private signing setup failed' }
    oniro-app build --module entry
    if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
} finally {
    Pop-Location
}
~~~

## Sign and install for the selected target

Use an authorized lab profile for this bundle and target. The app declares `GET_NETWORK_INFO`, `SYSTEM_FLOAT_WINDOW`, `SET_TELEPHONY_STATE`, `ACCELEROMETER` and `ACCESSIBILITY_EXTENSION_ABILITY` in the `ohos.permission` namespace. The Settings service build uses identity `hos_system_app`, APL `system_basic`, one ACL entry for `ACCESSIBILITY_EXTENSION_ABILITY` and the `AllowAppUsePrivilegeExtension` profile capability. The accessibility profile declares only `retrieve`, used for the foreground bundle check. The earlier four-permission build at 9d4cf88 predated the Settings service. CalmGuard never places or ends calls.

For the **USB Pura 70**, take `entry/build/default/outputs/default/entry-default-unsigned.hap` from the private build. Use the approved Full SDK release profile and matching certificate chain with `hap-sign-tool sign-app`, **`-compatibleVersion 20 -signCode 1`**. Verify the HAP's code signature, extract its embedded profile with `verify-app`, and use `verify-profile` to check bundle, APL, app feature, ACL and extension privileges. The lab used this same code-signing procedure independently for the emulator package. Store the two HAPs and their SHA-256 digests separately. The previous Pura starter result applies only to its original 0.1.0 package. [Target-specific instructions](../../docs/build-and-demo.md)

On the physical Pura 70, the lab installed the dae1fc3 product using its own CLI-issued release profile and matching release signing identity. The leaf, intermediate and root certificates match the previously accepted starter. The ordinary browser companion has its own profile and zero requested permissions. Three earlier integrated packages failed with code 9568393. Verify each package independently before installing it. [Phone install, signed hashes and observed browser behavior](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7251659310)

If the lab provides the reviewed `system-app-sign.mjs` helper, combine the Full API 20 signing tools with the extension-enabled release template produced by the CLI in the preceding step. This keeps that capability in the code-signed release profile. Repeat against the other target's authorized configuration with its own private output directory.

~~~powershell
$unsigned = Join-Path $stage 'entry/build/default/outputs/default/entry-default-unsigned.hap'
$signSdk = Join-Path $stage 'release-signing-sdk'
$lib = New-Item -ItemType Directory -Path (Join-Path $signSdk 'toolchains/lib') -Force
foreach ($name in 'hap-sign-tool.jar','OpenHarmony.p12','OpenHarmonyProfileRelease.pem') {
    Copy-Item -LiteralPath (Join-Path $fullApi20 "toolchains/lib/$name") -Destination $lib
}
Copy-Item -LiteralPath (Join-Path $stage 'signatures/UnsgnedReleasedProfileTemplate.json') -Destination $lib
$signDir = Join-Path $stage 'private-oniro'
$hap = Join-Path $signDir 'CalmGuard.hap'
node $signHelper --project-dir $stage --sdk-dir $signSdk --hap $unsigned --apl system_basic --acl ohos.permission.ACCESSIBILITY_EXTENSION_ABILITY --work-dir $signDir --output $hap
if ($LASTEXITCODE -ne 0) { throw 'HAP or profile verification failed' }
$profile = (Get-Content -Raw (Join-Path $signDir 'verified-system-app-profile.json') | ConvertFrom-Json).content
if (($profile.'app-privilege-capabilities' -join ',') -ne 'AllowAppUsePrivilegeExtension') { throw 'Unexpected extension privileges' }
Get-FileHash $hap -Algorithm SHA256
~~~

Select the isolated guest by its actual runtime and existing lab fixture. Another emulator can report the same model and API. Confirm the Pura slot with the operator before using USB. Scope every HDC command to one verified target.

~~~powershell
hdc list targets
hdc -t $device shell param get const.ohos.fullname
hdc -t $device shell param get const.ohos.apiversion
oniro-app app verify $hap
hdc -t $device install -r $hap
hdc -t $device shell bm dump -n org.hackatum.calmguard.wifi
hdc -t $device shell aa start -b org.hackatum.calmguard.wifi -a EntryAbility
~~~

Check for install success in the command output, installed `0.2.0`, the expected identity and requested grants, then the **Your protections** home screen. If the emulator reports `10106102`, wake it and swipe its normal lock screen. A signature mismatch requires a compatible authorized package or separate test instance.

## Try the five features

On the development Oniro image with the signed Settings update, open **Settings → Accessibility → Senior mode → Enable automatic browser checks** and confirm. Open **CalmGuard protection settings** and turn on **Scam warnings**. The system service can initialize the model without opening the development app. The original stock Settings page omitted the service switch. The Pura opens stock Accessibility from the app. The service was already connected on the tested handset, and its initial enrollment route is unverified. [Oniro Settings integration](../workstreams/platform/oniro-settings/README.md) · [Observed target behavior](../../docs/target-evidence.md) · [Companion and sample pages](../workstreams/platform/browser-fixture/README.md)

The development app opens five protections. Select a protection and enable it to try its live entry or labeled simulated examples. The five app-local switches persist across launches. **Scam warnings** controls shared and pasted text and is also required for automatic browser checks. **Reset learning** clears learned Wi-Fi counts and owner feedback and retains the saved place and switches.

| Protection | Live entry in this build | Repeatable example |
| --- | --- | --- |
| Accidental calls | Start the bounded emulator check. A reserved virtual outgoing call, ordinary classification, fresh near/face-down evidence and an explicitly chosen calling posture can produce an advisory. | Pocket call warns. Emergency number stays quiet. |
| Familiar Wi-Fi | Save a real connected visit, confirm departure, then check at the same place. Two distinct visits in the same time band establish the routine. The device supplies the current transport and radio state. | A familiar visit warns. An OS reconnect stays quiet. |
| Navigation help | Repeated Back actions and a repeated page cycle in CalmGuard show how to go Home. Choose **Use Home gesture** to close the card, then swipe up from the bottom edge or tap your system Home button. | Repeated navigation warns. Reading slowly stays quiet. |
| Scam check | Enable both **Scam warnings** and the system service, then open a sample page in the companion. For a manual check, enable **Scam warnings**, share or paste a passage, and choose **Check this text**. Only cue categories enter the model. | Suspicious request warns. Ordinary notice stays quiet. |
| Family callback | Report a mistaken decline and choose whether to open Phone. Choose the person in the native app. Automatic detection stays quiet while local rejection provenance is unverified. | A confirmed mistaken decline warns. Remote hang-up stays quiet. |

For the cross-app check, select **Familiar Wi-Fi → Turn protection on → Usual Wi-Fi visit**. The example opens a native floating card over Settings. Put the separate ordinary fixture in front, confirm parts of it remain visible, tap **Keep mobile data**, and operate a fixture control. The Oniro card explains how to find **Home → Settings → WLAN**. **I'll open Settings** dismisses the card so the owner can perform those steps. All generated case inputs are synthetic. [Evidence and target limits](../../docs/target-evidence.md)
