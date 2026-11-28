# CalmGuard

CalmGuard is a proposed safety feature for Huawei Care Mode. The parent keeps using their familiar apps. When a supported action could cause harm, the phone pauses that action, explains the consequence and lets the parent decide.

## V1 feature list

These seven features are planned for the hackathon prototype. The two actions that can trigger a warning are opening a suspicious electricity-bill link and switching off Wi-Fi when that would end a call.

1. **Turn protection on once.** The parent enables CalmGuard and sees which apps and actions it covers. It then works quietly in the background. Opening a new app or pausing in Settings alone produces no warning. Switching protection off stops observation.
2. **Pause a suspicious bill link.** A text says the electricity will be cut off unless the parent pays. If they tap a link with a known impersonation signal, the inbox holds it before the page opens. The warning explains what looks suspicious.
3. **Check what is actually owed.** One tap on *Check my bill* opens the independently verified utility account. The demo account can show **€0 due** or **€42 due**. If the text also demanded €42, the sender is still unverified. An unavailable account gets a dated cached result or instructions for checking manually.
4. **Keep a Wi-Fi call connected.** If turning off Wi-Fi would end the current call, the phone offers *Keep Wi-Fi on* or *Turn off Wi-Fi* while the call is still connected. The same switch works silently when the call has another working connection or no call depends on it.
5. **Remember the parent's usual way to check a bill.** The phone learns whether they usually reach their bill through the utility's *Bills* screen or *Account home*. It suggests the familiar verified route next time. Only two counts are saved on the phone, and the parent can clear them. Call audio, messages and browsing history stay out of this record.
6. **Read, hear or dismiss one clear warning.** The card follows the parent's text size and screen-reader settings. *Read aloud* is optional. The parent can take the safer action, continue with the original action in one tap, or press Back to cancel it.
7. **Ask someone for help.** The parent can choose a recipient, preview exactly what this one incident would share, and send or cancel. A child or other trusted person hears about an incident only when the parent asks.

## What the team builds

An external app holds the pending tap. A background CalmGuard component checks a small set of current facts locally. Its two explainable rules cover a known impersonation in the billing fixture and a Wi-Fi change that would cut off a live call. Its learner only ranks verified billing routes. The foreground app acts once on the parent's choice.

Use one fictional utility account with two registered entry points, **Bills** and **Account home**. Both can live in the same separately installed provider fixture. A fresh status view teaches the preference. A missing or unverified destination falls back to instructions for checking independently. A dated cached result stays labeled. If the provider cannot refresh, the phone says so. No money moves in this demonstration.

**Start on the emulator.** Observe a real tap in the external inbox, a background decision, and the actual fixture bill appearing in the provider app. Then add the paired Wi-Fi demonstration on a target with a real wireless connection. The connected API 26 emulator exposes Ethernet. The connected Huawei handset reports HarmonyOS 6.1.0, API 23 and a WLAN interface. It still needs a successful launch of a Huawei-signed build. A separate cooperating control is acceptable if it can pause a real authorized Wi-Fi change and is labeled on screen. Its signing, radio privileges, call survival, battery cost and usability still need testing.

**What’s new enough to test.** Huawei already turned electricity texts into cards, and payment apps already look up bills. The proposed addition is the choice at the instant a suspicious link would open. Test whether the parent reaches the independently sourced balance and still understands that the text sender is unverified. [Closest products and the test](judging-and-research.md#closest-existing-features-to-the-two-demo-actions)

## Later

Broader Phase 1 coverage can add supported calls, websites and app actions one proven integration at a time. Phase 2 is a Celia-style assistant the parent can ask to explain a screen, adjust brightness, diagnose a connection, log a yoga session or read a selected message. The general assistant, a cloud advisor, caregiver dashboard, community number reports, and rewards are outside this first build.

CalmGuard and First Contact are both Huawei candidates. If the team selects CalmGuard, it chooses which route and help controls to expose and what Wi-Fi result to put on stage. [Human feature decisions](https://github.com/RuoyaoYan/Hackatum2026/issues/16)

Start with the [implementation plan and unassigned tasks](implementation-plan.md). The [shared interface](interfaces.md) lets four people begin in parallel. The [research and judging evidence](judging-and-research.md) explain the originality claim, tests and device limits.
