# CalmGuard native starter

This ArkTS and ArkUI Stage app provides the install and launch baseline for `org.hackatum.calmguard`. It opens a development status page with zero requested permissions. The platform integration owner owns this directory, including manifests, build profiles and composition. Other lanes use their assigned directories under [CalmGuard](../README.md) until reviewed code is integrated here.

## Build a signed Oniro starter

Use the sponsor's Oniro App Builder workflow. The checked-in product compiles with OpenHarmony API 20 and declares API 20 as its minimum. The verified Windows tools were Oniro App Builder **0.23.0**, Node **24.14.0**, Java **23.0.1**, OpenHarmony Full SDK **6.0.0.47**, and Huawei command-line tools **6.1.1.280** with Hvigor **6.24.2**. The OpenHarmony SDK supplies the starter API declarations. The command-line tools supply the build tools. [Sponsor setup](https://github.com/onirodeveloper/hackatum2026-challenge#oniro-app-builder-and-oniro-ide) · [Oniro CLI reference](https://github.com/eclipse-oniro4openharmony/oniro-app-builder/blob/main/packages/cli/README.md)

From this directory in PowerShell, with the pinned CLI on your path and the matching SDK and command-line tools configured:

~~~powershell
oniro-app --version
oniro-app sdk list
oniro-app cmdtools status

$source = (Get-Location).Path
$stage = Join-Path ([IO.Path]::GetTempPath()) ("calmguard-native-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $stage | Out-Null
$inputs = @(
    'AppScope', 'hvigor', 'build-profile.json5', 'hvigorfile.ts', 'oh-package.json5',
    'entry/src', 'entry/build-profile.json5', 'entry/hvigorfile.ts', 'entry/oh-package.json5'
)
foreach ($inputPath in $inputs) {
    $path = Join-Path $stage $inputPath
    New-Item -ItemType Directory -Path (Split-Path $path) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $source $inputPath) -Destination $path -Recurse
}

Push-Location $stage
try {
    oniro-app sign
    if ($LASTEXITCODE -ne 0) { throw 'Starter signing failed.' }
    oniro-app build --module entry
    if ($LASTEXITCODE -ne 0) { throw 'Starter build failed.' }
    $hap = Join-Path $stage 'entry/build/default/outputs/default/entry-default-signed.hap'
    oniro-app app verify $hap
    if ($LASTEXITCODE -ne 0) { throw 'Starter signature verification failed.' }
    Get-FileHash -LiteralPath $hap -Algorithm SHA256
} finally {
    Pop-Location
}
~~~

Use an unsigned checkout as input. `oniro-app sign` writes the signing configuration into the private copy. If the tools are installed outside the CLI's default locations, set `ONIRO_SDK_ROOT_DIR` to the SDK parent containing `windows/20` (or `linux/20` on Linux), and `ONIRO_CMD_TOOLS_PATH` to your command-line-tools root. Keep signed packages, signing configuration, keys and generated files in the private build directory.

## Install and launch on the confirmed Oniro emulator

Select the reachable Oniro device from the list and confirm it with the team device operator. Set `$device` locally. The lab's Oniro OEM runtime reported OpenHarmony **7.0.0.39**, **API 26**.

~~~powershell
oniro-app devices
$device = '<verified Oniro emulator target>'
oniro-app app install $hap --device $device
if ($LASTEXITCODE -ne 0) { throw 'Starter install failed.' }
oniro-app app launch --bundle org.hackatum.calmguard --ability EntryAbility --device $device
if ($LASTEXITCODE -ne 0) { throw 'Starter launch failed.' }
oniro-app wait --target 'Development build. Protections are off.' --timeout 8000 --device $device
if ($LASTEXITCODE -ne 0) { throw 'Starter page did not appear.' }
~~~

For error `10106102`, wake and unlock the emulator through its normal lock screen, then rerun launch and the page assertion.

## Run on the lab Pura 70

The same build also produces `entry-default-unsigned.hap`. The device operator runs the approved Full SDK code-signing workflow on this file with an ordinary release profile for `org.hackatum.calmguard`, the trusted lab chain, and code signing enabled. The resulting Pura-specific HAP passed verification, install and launch on the `ADY-AL00` lab handset. Use the same `app verify`, `app install` and `app launch` commands with that HAP and the verified USB target. The standard Oniro HAP returns `9568393` on the phone. See [target-specific instructions](../../docs/build-and-demo.md) and [observed results](../../docs/target-evidence.md).