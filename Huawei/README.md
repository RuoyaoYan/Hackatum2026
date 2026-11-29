# CalmGuard · five protections for everyday phone use

An older adult can keep using the Phone app, network settings and browser they already know. CalmGuard checks whether an action fits their own routine, offers a specific recovery when several signs support it, and learns from their answer. The project leads with **Intelligence**. Native mistouch, callback, Wi-Fi reconnect, Home and scam protections get the first opportunity to handle a case.

## What the MVP must do

| Protection | When to offer help | What happens and when to stay quiet |
| --- | --- | --- |
| Accidental outgoing call | A positively identified outgoing call plus corroborating pocket or unusual-action evidence. Personal emergency contacts require strong pocket evidence. | Show **Keep call / End call**. Start five seconds only when the card is visible and operable. At expiry, end only the same positively classified nonemergency call if the platform can enforce dialing/ringing **at execution**. Answering cancels automatic hang-up and extends the original display deadline by three seconds. Emergency services and unclassified calls pass silently. Designated emergency contacts are exempt from automatic hang-up. Use an advisory when the target cannot enforce the condition. |
| Return to familiar Wi-Fi | On cellular with fresh availability evidence for a previously used network. With Wi-Fi off, allow one place deliberately saved while connected. Offer help on an active cellular session at that place only with credible place evidence. | **Turn on Wi-Fi / Keep mobile data** with “You usually use Wi-Fi here” for the saved place. Let the OS handle credentials and reconnect. Use native Network Settings when direct enablement is unavailable. Respect the owner's choice and suppress when the OS is connected or reconnecting. |
| Stuck navigation | Two distinct unusual signs in the same episode, such as repeated Back **and** a screen cycle, compared to the owner's routine. | **Go to Home / Keep going**. A slow pause, repeated accessibility events representing one action, or ordinary browsing stays quiet. |
| Scam check | Manual **Check this screen** in a real browser first. Automatic checks are opt-in, foreground-only, and run after new content settles. Require multiple distinct content cues. | Offer a safe next step, e.g. verify a payment request through the organization's known channel. Read accessible text first. Only request one permitted local OCR capture for an eligible changed screen with insufficient text. Skip protected/locked/off surfaces, cancel stale requests, deduplicate, and respect native warnings. Verify browser, WhatsApp and Gmail independently. |
| Accidental family-call decline | A confirmed **explicit local rejection** of the selected family contact plus independent credible mistouch/unusual-action evidence. | Offer **Call back / Dismiss** and open the native Phone path on tap. A missed call, remote hang-up, ordinary intentional decline or ambiguous disconnect stays quiet. Require target proof of the rejection reason before enabling the live feature. |

## One owner profile and one card

Use deterministic on-device points with conservative hand-set priors. Compare the current context with minimal aggregates of clearly intended actions. Return an intent, score, reason codes and supported response. These scores rank alerts. For scam checks, personal history can suppress a repeat, while content supplies the risk evidence. Adjust weights within bounds only when the owner explicitly says the prediction was right or wrong. Timeout, generic dismissal and ambiguous outcomes leave weights alone.

Offer five independent toggles and **Reset learning** under Settings → Senior Mode when supported. Use the supported system Accessibility entry when required. Identify app-local controls as such during development. Turning a protection off cancels its timers, prompts, and pending native action. Reset removes learned aggregates and restores priors while retaining the owner's toggles, contacts and saved place. Screen text and pixels exist only during the local check. Store neither raw screen history nor network credentials.

Render one accessible card at a time using plain fixed wording. Verify visible focus, large controls, scalable text, contrast, screen-reader operation and the effects of the target's Senior Mode. After a call answers, remove pending automatic action and ensure stale UI cannot execute it. Duplicate system warnings, missing permissions, stale observations and ambiguous call identity must all have quiet or advisory paths.

## How the components fit together

The platform adapter turns an OS event into a versioned observation with the target, an opaque incident ID, the consent generation, monotonic time and categorical facts. The profile combines facts with local aggregates and returns the intended action, reason codes and allowable choices. The warning presenter acknowledges when controls become operable and returns explicit feedback. The platform adapter revalidates consent, event identity, current state and capability at execution. The scam extractor supplies coarse evidence to the profile and discards raw input. Each workstream can substitute the shared fixtures at these boundaries.

## Integration and evidence

[Four work packages and owners](../README.md) · [Shared model, fixtures and individual test commands](CalmGuard/README.md) · [Build and target guide](docs/build-and-demo.md)

| Sponsor criterion | Evidence the team will deliver |
| --- | --- |
| Innovation, ambition and usefulness · 25% | Show the same observation with two different owners and why their intended actions differ. Demonstrate an ordinary action that stays quiet, plus an older adult's recovery in the app they use. |
| Demonstration · 25% | Short recording of the installable feature running, including a usable warning over a separate screen. Label the image, adopted OS behavior, simulated inputs, advisory paths and blocked capabilities. |
| Technical execution and platform use · 25% | Five positive/quiet pairs on both targets where supported. Include answer-at-expiry, wrong-call and missing-permission tests. Report latency, CPU, OCR count and matched enabled/disabled energy measurements on hardware. |
| Reproducibility and transparency · 25% | Public code and instructions, versioned HAP, second-person install, architecture summary, platform issues and successes, and AI workflow. Compare learned versus initial decisions on identical labeled replays, including misses and unnecessary warnings. |

The sponsor accepts a compatible device or emulator. Our team targets the Oniro OEM emulator first and the Pura 70 for hardware evidence. Verify API 20 minimum where applicable, compatible build SDK, package signature, accepted permissions and a clean launch for each target. A synthetic race, an accepted API request or a staged full-screen activity proves only its recorded behavior. Record a capability result per target with its revision and evidence before enabling a native action.

The four workstreams build toward the MVP. Track runtime proofs and the final deliverables on [#3](https://github.com/RuoyaoYan/Hackatum2026/issues/3). The workshop covers installation on slide 13, submissions on slides 16–17 and scoring on slide 18. [Official brief](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/huawei-challenge.md) · [Workshop PDF](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/presentation/Huawei%20Challenge%20Workshop.pdf)

## Earlier references

The idea gallery documents kickoff research. The earlier bill and in-call Wi-Fi issues #9–16 and their historical revisions describe a previous design. This page and the four current issues replace those requirements. The early root `guardrails-plan.md` proposed a helper PIN, wider device controls and a stretch scam reader. The owner controls, five protections and on-device screen check above supersede it. First Contact is a separate feasibility experiment.
