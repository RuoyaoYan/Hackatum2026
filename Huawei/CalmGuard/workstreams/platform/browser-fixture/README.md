# Offline ArkWeb browser fixture

This standalone ordinary app renders the two [scam workstream practice pages](../../scam/pages) in ArkWeb. **Check this page in CalmGuard** reads the visible text of the displayed page and opens CalmGuard through an explicit `text/plain` Want. The user reviews the shared passage and separately taps **Check this text** inside CalmGuard.

Automatic checks require the owner's system Accessibility opt-in and the **Scam warnings** switch. Once an allowlisted page settles in the foreground, the browser announces a random revision. A matching challenge from CalmGuard authorizes one visible-text read while the browser is foreground, the screen is on, and the device is unlocked. The shared scam analyzer runs inside the browser. Only the revision, challenge, consent generation, and three categorical cue flags go to CalmGuard. Navigation, hiding, locking, and screen-off invalidate the revision. Heartbeats keep the visible warning valid for up to 30 seconds, subject to CalmGuard's current consent.

The payment reminder should stay quiet. The urgent notice should return the **Verify separately** warning. Both pages use fictional content and network access is disabled. The fixture is for testing ArkWeb rendering, owner-initiated sharing, and manual checking. System-browser support remains a separate test.

From the repository root with the pinned tools configured in the [native build guide](../../../native/README.md), stage and build privately in PowerShell.

~~~powershell
$stage = Join-Path ([IO.Path]::GetTempPath()) ("calmguard-browser-" + [guid]::NewGuid().ToString("N"))
node Huawei/CalmGuard/workstreams/platform/browser-fixture/stage.mjs $stage
if ($LASTEXITCODE -ne 0) { throw 'Browser fixture staging failed.' }
Push-Location -LiteralPath $stage -ErrorAction Stop
try {
    oniro-app sign
    if ($LASTEXITCODE -ne 0) { throw 'Browser fixture signing failed.' }
    oniro-app build --module entry
    if ($LASTEXITCODE -ne 0) { throw 'Browser fixture build failed.' }
    $hap = Join-Path $stage 'entry/build/default/outputs/default/entry-default-signed.hap'
    oniro-app app verify $hap
    if ($LASTEXITCODE -ne 0) { throw 'Browser fixture signature verification failed.' }
} finally {
    Pop-Location
}
~~~

On a target with working ArkWeb and `org.hackatum.calmguard.wifi` installed, install the verified HAP and launch `org.hackatum.calmguard.browserfixture` / `EntryAbility`. Tap **Open practice pages**. For the manual path, enable **Scam warnings** in CalmGuard. Share **Payment reminder**, review the received passage, and tap **Check this text** for the quiet result. Repeat with **Urgent notice** and check the warning. For the automatic path, enable **automatic browser checks** in **Settings → Accessibility → Senior mode** on the patched Oniro development image, and turn on **Scam warnings** in its CalmGuard protection settings. Switch between the two pages. Check for a quiet reminder, one actionable warning on the urgent notice, and dismissal when the page is hidden or the device locks. The stock Oniro 7.0.0.39 Accessibility page omitted this switch. [Target evidence](../../../../docs/target-evidence.md)

The **Open practice pages** button opens ArkWeb from the native landing page. The two HTML files are bundled as raw resources. ArkWeb loads them directly, and the navigation and text-read checks accept only the selected local fixture page. Network access stays disabled. For the verified manual run on x86_64 Oniro, the emulator used 3 GiB of RAM and four vCPUs. The dated [target evidence](../../../../docs/target-evidence.md) records the tested companion and receiver.

To include the optional native practice surface, pass `--with-native` to the staging command. It uses local headless Chrome or Chromium to render the two HTML files with network hosts blocked and package their visible body text. Set `CALMGUARD_CHROMIUM` to a local executable if the platform's default browser path differs. Choose **Open native practice pages** and follow the same automatic cases. The surface is labeled **Synthetic native practice page**. It exercises foreground navigation, authenticated event delivery, and on-device cue extraction. ArkWeb acceptance is a separate check.
