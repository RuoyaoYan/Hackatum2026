# Scam lane evidence (#23)

Every result names where it ran. **Fixture** means in-memory Node.js tests with synthetic input and no device. **Emulator** means the Oniro OEM emulator. **Phone** means the USB Pura 70. **Blocked** means it could not run yet, with the reason.

## Fixture results (Windows laptop, Node.js 24.22.1, 2026-11-29)

| Check | Result | Origin |
| --- | --- | --- |
| Lane starter check `kickoff.test.mts` | 3/3 pass | fixture |
| All lanes `node --test "Huawei/CalmGuard/**/*.test.mts"` | 36 pass, 0 fail, 1 skipped (profile model not on this branch) | fixture |
| Fake urgent payment page through Check this screen | urgency, credential request and unusual payment all yes; text read once, OCR 0 | fixture |
| Legitimate reminder with similar wording | all three cues no; text read once, OCR 0 | fixture |
| Both pages through the profile model at `a77c24c` with these rules | fake page warns (multipleScamCues), reminder stays quiet | fixture |
| Both pages through the profile lane's own lexicon baseline | both warn: the reminder's "urgent questions" and "pay … reminder fee" count as two cues | fixture |
| Five protections, warning and quiet case each, plus protection-off and missing-permission cases, through profile model `a77c24c` | 18/18 rows pass | fixture |
| Profile corpus, 40 messages | 100% precision and recall per cue; 15/15 multi-cue scams warn, 0/22 benign warn | fixture |
| ArkTS port `ets/ScamCheck.ets` run in Node against the TypeScript rules | identical facts, evidence IDs, OCR budget and per-surface counts | fixture (not SDK-compiled) |
| Nine native cases (pages, kickoff, WhatsApp pair, Gmail pair, unreadable) through profile model `a77c24c` | every scam case warns, every lookalike and the unreadable screen stay quiet | fixture |

Scheduler trace (`node Huawei/CalmGuard/workstreams/scam/scheduler-trace.mts`, fake clock, fixture): three renders while loading produce one settled read at 2.7 s; an unchanged re-render is skipped as a duplicate before any read; a window change at 4.7 s and a lock at 7.9 s cancel pending work; a protected banking window and an active native warning are ignored; ten idle minutes cause no work. Totals: 3 checks, 2 accessible reads, 0 OCR captures.

Caveat on the corpus score: the rules were adjusted after inspecting misses across the whole corpus, including its test split, so the test split is no longer a held-out measurement.

## Emulator results (2026-11-29, about 04:20–04:40 CET)

Setup: Oniro emulator x86_64 running OpenHarmony 7.0.0.39 (API 26). The [harness](harness/) app was built with OpenHarmony Full SDK 6.0.0.47 (sp2) and Huawei command-line tools 6.1.1.280 (hvigor 6.24.2) via Oniro App Builder 0.23.0, and signed with `oniro-app sign --apl system_core` with ACLs for `ACCESSIBILITY_EXTENSION_ABILITY`, `WRITE_ACCESSIBILITY_CONFIG` and `START_ABILITIES_FROM_BACKGROUND`, plus `AllowAppUsePrivilegeExtension`. `bm dump` showed `isSystemApp: true` and `system_core`. The pages came from the laptop over HTTP into the stock `com.ohos.browser`. The input is real browser content read through the accessibility tree (observation origin `native`).

| Check | Result | Origin |
| --- | --- | --- |
| Service enabled from the app (`config.enableAbility`) | Connected; the first callback was `onConnect` | emulator |
| Manual check, `urgent-payment.html` | browser, 55 nodes, method text, urgency/credential request/unusual payment yes (3 cues), 267 ms, 0 OCR; verdict "Several scam signs found" with the safe next step | emulator |
| Manual check, `payment-reminder.html` | browser, 54 nodes, method text, all three cues no, 273 ms, 0 OCR; verdict "No clear scam signs found" | emulator |
| Automatic (opt-in), `urgent-payment.html`, no tap | Blank page skipped as unreadable without OCR, then the rendered page (57 nodes) read once: 3 cues, warning shown, 2 reads, 0 OCR | emulator |
| Automatic (opt-in), `payment-reminder.html`, no tap | Rendered page (54 nodes) read once: 0 cues, no warning, 0 OCR | emulator |

The harness shows a warning when two or more cues agree, which is the profile model's evidence gate. The same facts through profile model `a77c24c` give warning and quiet respectively (fixture rows above). The integrated app asks the model itself (#20).

Fixes the emulator run forced, now covered by tests:
- A manual check waits until the owner has left this app and the window manager's switch is over.
- An unreadable automatic read no longer marks a page as checked, so it is read again once rendered.
- The harness revision changes on content updates, so the settled page is read rather than the first half-drawn frame. It warns at most once per page visit.

Platform findings: stock Settings > Accessibility on this image lists no third-party services (only Senior mode, vision, hearing and interaction settings), so the system app enables its own service after the owner taps a button. On this laptop's AMD Ryzen 5 7530U, the emulator under Windows Hypervisor Platform reboot-loops: `foundation` dies with signal 4 (illegal instruction) even with AES, PCLMUL, ADX and SHA CPU flags added. It boots in software mode (`--accel tcg`) only with the kernel option `noapic`, because the IO-APIC timer check otherwise panics. Boot takes about four minutes and page loads about 20–30 s.

## Integrated CalmGuard 0.2.0 on the same emulator (independent review for #20)

These runs used the platform lane's product `org.hackatum.calmguard.wifi` and its ArkWeb companion. Both were built from clean checkouts and signed with this laptop's own identity. The guest is the TCG one above with stock Settings; a local helper app enabled `CalmGuardBrowserService` through `enableAbility`. The product includes this lane's clause rules and scheduler.

| Revision | Check | Result | Origin |
| --- | --- | --- | --- |
| 692ca86 | Install, launch, automatic reminder | 0.2.0 system app opens on **Your protections**; reminder quiet | emulator |
| 692ca86 | Automatic urgent notice | Warning requested, then closed after about 3.8 s by the 2.5 s browser lease, before it became operable (twice) | emulator |
| 692ca86 | Manual share, both pages | Urgent notice warns and **Verify separately** works; reminder quiet | emulator |
| dae1fc3 | Automatic reminder | Quiet on 5 checks | emulator |
| dae1fc3 | Automatic urgent notice | Operable at +5.70 s in 1 of 3 runs; the other two closed at +6.52 s and +6.38 s against the new 6 s preparation bound | emulator |
| dae1fc3 | Manual share, urgent notice | Card ready, **Verify separately** shows the trusted-contact step | emulator |

Details: [692ca86 review](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7251037556) · [dae1fc3 review](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7252103466)

## Phone (Pura 70, run by dollarviper)

The phone was in the platform lane's slot, so these results come from dollarviper's run on #20 and were not repeated from this lane.

| Check | Result | Origin |
| --- | --- | --- |
| Integrated 0.2.0 at dae1fc3 on OpenHarmony 6.1.0.105 (API 23) | Installed as a system app and launched on **Your protections** | phone |
| Manual check of both pages in the separate ArkWeb browser | Reminder: no warning signs, no card. Urgent notice: warning shown; **Verify separately** dismissed it with the page still visible | phone |
| Five protections, simulated warning and quiet case each | All five quiet cases silent; all five warnings shown above stock Settings; family callback gave manual Phone steps and dialed nothing | phone |
| Profile model native runner at cc455a5 | PASS 14/14 | phone |
| Automatic browser check at 4fccb24 with the dae1fc3 companion | The already-connected service was scoped to the practice browser. Reminder quiet. Selecting **Urgent notice** was the only input and raised the floating card above the browser; **Verify separately** was tapped 2.767 s after selecting the page, closed the card and returned focus to the same page | phone |
| Missing-permission cases, enabled/disabled interval comparison | Not run on the phone before the deadline | blocked |

How an owner first enables the service on an unconfigured stock phone is still unverified.

Sources: [phone demo](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7251659310) · [automatic check](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7251807394) · [native runner](https://github.com/RuoyaoYan/Hackatum2026/issues/21#issuecomment-7251634635)

The Wi-Fi saved-place warning needs the owner's routine: with a brand-new owner the profile model stays quiet, after three intended uses at that place it warns. The runner records both rows.
