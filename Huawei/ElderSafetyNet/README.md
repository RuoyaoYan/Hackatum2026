# CalmGuard

CalmGuard is a proposed Huawei track project for older adults who want to use their own phones independently. The team is still considering First Contact. This is the agreed scope for a CalmGuard prototype if selected. Its emulator and hardware capabilities still need testing.

Imagine getting a text that says your electricity bill is overdue. “This link looks suspicious” leaves you with the original question. **Do I actually owe anything?** CalmGuard would pause the link and offer to open your provider’s billing page. You can check for yourself, ask someone about this one message, or open the original link.

## What the phone owner gets

- **One opt-in.** In the intended product, choose *Turn on CalmGuard* once inside Huawei Care Mode. In the prototype, the installable app presents the same choice and names the surfaces it covers. Read a short explanation and use the phone normally. Protection against recognizable hazards starts on day one. A family member can help set it up. The phone owner decides when to enable it, what to open and whom to ask.
- **A routine learned on the phone.** The first build remembers which verified route you use to check your electricity bill. It uses the current call and connection only to decide whether switching Wi-Fi off would interrupt you. There is nothing to label. The longer-term aim is to learn routines across supported apps, calls and websites. Each additional integration needs its own access and accuracy tests. Raw activity histories, call audio and transcripts are outside the design.
- **Quiet during ordinary use.** Visit a new website, call at a different hour or go back and forth in Settings. Those actions alone stay silent. A known impersonation attempt can still trigger a warning after repeat visits or when the message comes from a familiar contact. Dismissing an earlier warning grants no trust.
- **A choice you can act on.** Each warning names the consequence, offers a way to keep doing what you meant to do and gives the original action a clear one-tap label. Text follows your system size. Touch users tap once, and screen-reader users activate a choice with their usual gesture. The system reader announces the focused warning once. The app speaks only if you select *Read aloud*. A warning stays available while its action is still pending. Back cancels it.
- **Help with one item.** Choose *Ask someone*, select a recipient, preview the exact text and tap *Send*. Cancel to return to the same decision. Warnings and overrides stay private. There is no family digest.
- **Little work while idle.** The proposed guard wakes for supported events and checks risk locally. Ordinary use needs no routine screen scanning or cloud calls. On a small screen, actions remain reachable at large text sizes. A locked screen conceals bill details. If battery saver or missing permissions limit coverage, Care Mode names the affected feature when you next open it. The team still needs to measure response time and battery cost on named hardware.

## Two moments to demonstrate

| Start on the phone | What the judge should see |
| --- | --- |
| Open a staged electricity SMS in a separate messaging app and tap its payment link. | The link points to a known imitation of the Demo Energy payment page. Before it opens, the guard explains this and offers *Check my bill*. The provider app and its registered portal are two independently verified routes to the same fictional account. Prior use can suggest which route to offer first. The provider fixture shows **€0 due** or **€42 due**. Even an exact match with the SMS proves nothing about its sender or link. |
| Turn Wi-Fi off using the same switch twice under different conditions. | With no dependent call, the switch turns Wi-Fi off silently. With an active call that depends on Wi-Fi and no fallback connection, the guard pauses **before** the state changes. *Keep Wi-Fi on* preserves the call. *Turn Wi-Fi off and disconnect the call* performs the real change in one tap. |

The bill flow should also work with an empty routine. If one route is missing, offer the other only after verifying it. If neither can be verified, suggest opening the provider’s app independently or using contact details on a printed bill. When offline, explain that a current balance is unavailable. A staged provider response is labeled wherever an amount appears.

**What counts as a working demo.** Leave CalmGuard in the background and open the bill message in a different installed app on the emulator. Show the destination waiting for the owner’s choice. For Wi-Fi, an initial check of the API 26 Oniro emulator found an Ethernet interface and no wireless interface. The Huawei ADY-AL00 on API 23 exposed a wireless interface. Pre-change access, signing and call behavior there are unverified. If stock Settings cannot pause the change, a separate cooperating Wi-Fi control is approved. Name it on screen and prove a real switch on a capable target. A simulated switch can exercise the decision logic only.

## What happens inside the phone

1. The app that owns the link or switch briefly holds the pending action. The guard can act only on surfaces that support this handoff. Merely running a background process gives it no control over another app.
2. A local rule asks whether there is evidence of harm right now. On a harmless first visit the action goes straight through. On a risky bill link, the phone can say *“This message links to a copy of Demo Energy’s payment page. Check your account with Demo Energy?”* The person chooses.
3. The verified provider shows the amount. The guard learns a preference only after that provider confirms a fresh visit to the bill. If the message and the account both say €42, the parent still sees *“Demo Energy shows €42 due. The link in the message is still unverified.”* Normal visits to the provider do not need that extra line.

## After the hackathon

Phase 2 would let the owner ask a Celia-style assistant to explain the current screen, change brightness or Wi-Fi, or read a selected message aloud. Other examples include diagnosing a connection, logging a yoga session in a supported fitness app, or guiding the owner through registration. Each action would be limited to the user’s request and available permissions, with confirmation of consequential changes. Phase 1 centers on the bill and the call.

The early concept also considered call transcription, crowdsourced number reports, caregiver dashboards and personal rewards. These are outside the agreed first build. The family member can be the buyer or setup helper. The phone owner remains in control of the device and each disclosure.

The team handoff covers [interfaces](interfaces.md), the [implementation plan](implementation-plan.md) and [judging and research](judging-and-research.md).
