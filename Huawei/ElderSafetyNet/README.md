# CalmGuard

CalmGuard helps someone use their own phone independently. Imagine receiving a text that says the electricity will be cut off today. A scam warning leaves the parent wondering, **“Do I actually owe anything?”** CalmGuard would offer to check the real account, leaving the decision with the person holding the phone.

**The first version has two risk checks, one warning card and one locally learned preference.** It is a candidate for the Huawei track alongside First Contact. The build and user trials are still ahead.

## Two moments on the phone

| Situation | What the parent experiences |
| --- | --- |
| **A suspicious bill.** The parent taps a link in a staged overdue-bill text. | Before the link opens, a card explains the specific concern. *Check my bill* opens the independently verified Demo Energy account. It shows **€0 due** or **€42 due**. Even if the text also demanded €42, the sender remains unverified. *Open message link anyway* takes one tap and opens an inert destination in the demo. |
| **An accidental disconnect.** The parent taps the Wi-Fi switch. | During ordinary use it works silently. If the current call depends on Wi-Fi and has no working fallback, the card appears while the call is still connected. *Keep Wi-Fi on* preserves the conversation. *Turn off Wi-Fi* carries out the original choice. |

## What makes it comfortable

- **Enable it once.** The product belongs inside Huawei Care Mode. The prototype has a clearly labeled CalmGuard opt-in and shows which surfaces it covers. A child can help with setup. The phone owner makes the choices.
- **No training chores.** When the parent successfully checks a fresh bill through a verified route, the phone remembers a small count. It can suggest their usual route next time. On day one, it offers a verified route without claiming to know their habits. Familiarity never certifies a sender or destination.
- **Silence is the default.** A first visit, an unfamiliar number, or a pause in Settings alone produces no warning. The first build uses supported call and connectivity events only for the Wi-Fi decision. The guard keeps local patterns and discards raw activity. It needs no call audio, transcript, screenshots or browsing diary.
- **One clear choice at a time.** The card names the consequence and offers a useful action plus a one-tap way to continue. Text follows the owner's font setting. Screen-reader users activate controls with their usual gesture and hear the focused warning once. Otherwise the app speaks only on *Read aloud*. Back cancels the pending action.
- **Help stays voluntary.** *Ask someone* opens a preview for this incident. The parent chooses the recipient and whether to send. There is no automatic family alert. Disabling protection stops observation, and a separate control clears the learned routine.

## What the team builds

An external app holds the pending tap. A background CalmGuard component checks a small set of current facts locally. Its two explainable rules cover a known impersonation in the billing fixture and a Wi-Fi change that would cut off a live call. Its learner only ranks verified billing routes. The foreground app acts once on the parent's choice.

Use one fictional utility account with two registered entry points, **Bills** and **Account home**. Both can live in the same separately installed provider fixture. A fresh status view teaches the preference. A missing or unverified destination falls back to instructions for checking independently. A dated cached result stays labeled. If the provider cannot refresh, the phone says so. No money moves in this demonstration.

**Start on the emulator.** Observe a real tap in the external inbox, a background decision, and the actual fixture bill appearing in the provider app. Then add the paired Wi-Fi demonstration on a target with a real wireless connection. The connected API 26 emulator exposes Ethernet. The connected Huawei handset reports HarmonyOS 6.1.0, API 23 and a WLAN interface. It still needs a successful launch of a Huawei-signed build. A separate cooperating control is acceptable if it can pause a real authorized Wi-Fi change and is labeled on screen. Its signing, radio privileges, call survival, battery cost and usability still need testing.

**What’s new enough to test.** Huawei already turned electricity texts into cards, and payment apps already look up bills. The proposed addition is the choice at the instant a suspicious link would open. Test whether the parent reaches the independently sourced balance and still understands that the text sender is unverified. [Closest products and the test](judging-and-research.md#closest-existing-features-to-the-two-demo-actions)

## Later

Broader Phase 1 coverage can add supported calls, websites and app actions one proven integration at a time. Phase 2 is a Celia-style assistant the parent can ask to explain a screen, adjust brightness, diagnose a connection, log a yoga session or read a selected message. The general assistant, a cloud advisor, caregiver dashboard, community number reports, and rewards are outside this first build.

The people on the team choose which route and help controls to expose and what Wi-Fi result to put on stage. [Human feature decisions](https://github.com/RuoyaoYan/Hackatum2026/issues/16)

Start with the [implementation plan and unassigned tasks](implementation-plan.md). The [shared interface](interfaces.md) lets four people begin in parallel. The [research and judging evidence](judging-and-research.md) explain the originality claim, tests and device limits.
