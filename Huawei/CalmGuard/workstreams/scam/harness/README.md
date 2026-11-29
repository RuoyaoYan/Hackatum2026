# Emulator harness: manual Check this screen (#23)

A small stand-alone app, `org.hackatum.calmguard.scamcheck`, that proves the manual scam check in the real Oniro emulator browser. Its accessibility service reads the active window's text after you tap **Check the next screen in 3 seconds** and switch to the page. It keeps that text in memory for one call, returns the three coarse v1 scam facts and shows a plain verdict with the safe next step. It never opens a link. It runs only as a system app, so it targets the emulator. The integrated phone build belongs to the platform lane (#20).

`entry/src/main/ets/scam/ScamCheck.ets` is an identical copy of [`../ets/ScamCheck.ets`](../ets/ScamCheck.ets); `scam-parity.test.mts` fails if they drift. Only this app's own button can trigger a read (the service subscribes with `publisherBundleName` set to its own bundle).

## Build and install (Windows PowerShell, from the repository root)

Tools: Oniro App Builder 0.23.0, OpenHarmony Full SDK 6.0.0.47 (API 20), Huawei command-line tools 6.1.1.280, a JDK with `keytool`. The accessibility calls are system APIs, so the public SDK cannot compile them.

~~~powershell
$source = (Resolve-Path 'Huawei/CalmGuard/workstreams/scam/harness').Path
$stage = Join-Path ([IO.Path]::GetTempPath()) ("calmguard-scam-" + [guid]::NewGuid().ToString("N"))
Copy-Item -LiteralPath $source -Destination $stage -Recurse
Push-Location $stage
oniro-app sign --apl system_core --acls ohos.permission.ACCESSIBILITY_EXTENSION_ABILITY --app-privilege-capabilities AllowAppUsePrivilegeExtension
oniro-app build --module entry
$hap = Join-Path $stage 'entry/build/default/outputs/default/entry-default-signed.hap'
oniro-app app verify $hap
oniro-app app install $hap --device 127.0.0.1:55555
Pop-Location
~~~

Check the system identity: `hdc -t 127.0.0.1:55555 shell bm dump -n org.hackatum.calmguard.scamcheck` should show `"isSystemApp": true`.

## Run the two pages

1. Install the browser that ships in the image: `hdc -t 127.0.0.1:55555 shell bm install -p /system/app/com.ohos.browser/`
2. Serve the pages from the laptop: `node Huawei/CalmGuard/workstreams/scam/harness/serve-pages.mjs`
3. In the emulator, turn the service on under **Settings > Accessibility**, then open `http://10.0.2.2:8080/urgent-payment.html` in the browser.
4. Open **CalmGuard scam check**, tap **Check the next screen in 3 seconds**, switch back to the browser with Recents and wait for the result screen.
5. Repeat with `payment-reminder.html`. Watch the log with `hdc -t 127.0.0.1:55555 shell hilog -T CalmGuardScam`. It contains facts, counts and app names, never page text.

Expected: the urgent payment page shows three cues and "Several scam signs found"; the reminder shows none and "No clear scam signs found". Both use method `text` with zero OCR captures. Record each run in [`../EVIDENCE.md`](../EVIDENCE.md) as **emulator**, with the build, API level, signing state and the logged facts.

## Automatic checks (opt-in)

Turn on **Check browser pages automatically** in the app, then open the two pages in the browser without tapping anything. Browser page events re-arm a 1.5 s settle timer; when the page is quiet the service reads it once. It shows the warning only when two or more cues agree, so the urgent payment page warns and the reminder stays silent (its check still appears in the log as `automatic check` with zero cues). Switching app, turning the screen off, locking or turning the setting off cancels pending work. No timer runs while nothing changes. Which page events the browser actually sends is logged as `event type=… bundle=…`; record that list with the result, since the docs do not specify it.
