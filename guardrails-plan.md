## Starting weights: you understood correctly

There are two stages:
1. **Before launch, on a laptop.** Instead of us guessing "face-down = +2", the computer looks at the made-up users' month and finds the point values that best separate mistakes from intended actions. Those become everyone's starting points.
2. **On each phone.** Everyone starts from those numbers. Then each person's answers nudge them, within the limits, exactly as we discussed.

| Sign | Now (hand-picked) | If trained (example numbers) | After Helga's answers (example) |
|---|---|---|---|
| Face-down / in pocket | +2 | +2.4 | +1.8 (she often uses the phone lying flat) |
| Tap within 1 s of waking | +1 | +0.8 | +0.8 |
| Never at this hour | +2 | +1.6 | +1.9 |

Since you're skipping the trained model, nothing changes. The starting points stay hand-picked, the threshold is still tuned on the made-up month, and the phone still learns from each answer. Training the starting weights is an optional later improvement.

# The plan (updated)

## Where we stand
- The Full SDK and command-line tools are installed, so the system-only functions are available to build against.
- A phone with system privileges is available, so Track A can run on real hardware.
- **Not confirmed yet:** whether the accessibility service actually receives events. Test that first.

## Decided
- **Product:** a safety layer for older people, and the story stays from their perspective.
- **Where it runs:** everything stays on the phone. No cloud.
- **How it decides:** the points system with self-adjusting weights. No separate trained model for now.
- **Two types of situation:** fixed rules (A) and learned habits (B).
- **Settings:** every protection is a setting, with defaults and presets.
- **Warning text:** fixed, never generated.
- **Pocket calls:** we ask before dialling, including to ICE contacts (only pocket signs count for them). Emergency numbers are never touched.
- **LLM:** not in the MVP. The scam reader is the first stretch goal; the "what's wrong" helper comes later.
- **Dropped:** the networking idea.

## 1. Goal and positioning
- **What it does:** an invisible safety layer that steps in only when something looks like a mistake *for this person*. It prefers offering an undo over blocking.
- **What Huawei already covers:** big text and icons, pocket protection while the screen is locked, scam-number blocking, remote help from family (China only).
- **What we add:**
  - mistakes made while the phone is unlocked
  - an instant undo the person can use themselves
  - noticing when someone is lost
  - judging by the person's own habits
  - all of this on OpenHarmony/Oniro
- **Prepared answer if the jury asks "why only older people?":** "The engine doesn't depend on age, only the defaults do. Older people are where mistakes hurt most, so we started there. Presets for everyone or for children are just a settings change."

## 2. How it decides
```
action ─► 1. Fixed rules (type A) ── match ──► act as planned
            │ no match
            ▼
         2. Points (type B): warning signs × learned weights ── below threshold ──► stay silent, learn
            │ threshold reached
            ▼
         3. Settings decide: note / offer undo / ask first / block ──► person's answer ──► learn
```

## 3. Type A: fixed rules (never learn)
| Rule | Action |
|---|---|
| Emergency number (112 etc.) | Always allowed, never touched |
| ICE contact | Never blocked. Ask first only when the pocket signs add up (face-down or in pocket, plus a tap right after the screen woke). |
| One-time code on screen during a call with an unknown number | Hold |
| Installing an app, granting a permission, screen sharing or a money transfer during a call with an unknown number | Hold |
| Turning off protection, factory reset | Needs the helper's PIN |

## 4. Type B: points
| Warning sign | Starting points |
|---|---|
| Phone face-down or in a pocket at the moment of the tap | +2 |
| Tap within 1 second of the screen waking | +1 |
| Frantic back presses (4 or more in 5 seconds) | +1 |
| Hopping between screens (5 or more in 20 seconds) | +1 |
| Long pause (30 seconds or more) on an unfamiliar screen | +1 |
| This action at this time of day: rare / never | +1 / +2 |
| This contact, setting or app: rare / never | +1 / +2 |
| *(Stretch goal)* LLM scam reader: the text looks like a scam | +2 |

**Rules:**
1. At least two different signs are needed. Time of day alone never triggers anything.
2. The threshold starts at 3. We tune it on the made-up month to get at most about one needless prompt a week. The sensitivity setting moves it by 1.
3. Every prompt explains itself in plain words.

## 5. Learning
- **What's normal (habits):**
  - Every relevant action is recorded on the phone.
  - Only intended actions count as habits. Left out: calls ended within about 3 seconds, actions answered "Stop", and anything during a call with an unknown number.
  - Counts are kept per contact, setting or app, for each time of day. Older weeks fade, halving roughly every 30 days.
  - "I meant it" counts double.
- **How much each sign matters (learned weights):**
  - After "Stop", the signs that were present gain a little weight. After "I meant it", they lose a little.
  - A missed mistake counts as a "Stop", e.g. a call ended within 3 seconds with no prompt shown.
  - Each weight stays between half and double its starting points.
  - Type A rules never change, and nothing is learned during calls with unknown numbers.
- **Starting out:** setup asks for sleeping hours and the 3–5 people called most. In the first week, habit points count for less.
- **"What I've learned" screen:** lists habits and adjusted signs in plain words, with a reset button.
- **Privacy:** the helper only sees summaries, and there's a "Delete my history" button.

## 6. Mistakes we catch (★ = build tonight)
| Mistake | Type | What we do | Default |
|---|---|---|---|
| ★ Accidental call | B (ICE: A) | End it at once and ask "Call Maria?" | Ask first, only when unusual |
| ★ Phone muted / Do Not Disturb | B | Offer undo, or turn sound back on after 2 hours | Offer undo + auto-restore |
| ★ Airplane mode, Wi-Fi or Bluetooth off | B | Offer undo and say what it breaks | Offer undo, only when unusual |
| ★ Lost / stuck | B | "Take me home / Call Anna / What is this screen?" | Offer help, only when unusual |
| ★ Code, install, permission or screen sharing during an unknown call | A | Hold: "Hang up and call Anna" | Block |
| Declined a family call by mistake | B | "Call Anna back?" | Offer undo |
| Text size changed | B | One-tap undo | Offer undo |
| Opened something by accident | B | "Back to WhatsApp" button | Offer undo, only when unusual |
| Uninstalling an app | B | Explain what's lost, cancel unless confirmed | Ask first, every time |
| Unusual money transfer | B | Pause, ask, tell the helper | Ask first, only when unusual |
| Money transfer during an unknown call | A | Hold | Block |
| Turning off protection, factory reset | A | Needs the helper's PIN | Block |

## 7. Settings
- **Two sections:**
  - **"Always on"** (type A): ask first or block. Turning one off needs the helper's PIN.
  - **"Learns your habits"** (type B): off, note it, offer undo, ask first, or block. Plus "only when it's unusual" or "every time", and sensitivity.
- **Presets:** Light, Balanced (default) and Strong.
- **Each row:** plain words with an example, and a "Tell my helper" switch.
- **Setup together with the helper:** consent, ICE contacts, choosing the helper, sleeping hours, top contacts.
- **Weakening protection:** needs the helper's PIN, and is never possible during an unknown call.
- **"What happened" and "What I've learned"** screens, plus an optional weekly summary for the helper.
- The settings screen is generated from the list of mistakes.

## 8. AI
- **MVP:** the self-learning points system.
- **At build time:** made-up users with a month of behaviour each. They're used to tune the threshold and as demo history, and labelled as made-up.
- **Huawei extra:** warnings are read aloud on real Huawei phones (Core Speech Kit), detected at start-up and skipped if unavailable.
- **Stretch goal:** the LLM scam reader. It runs on a home computer, behind an on/off switch, with keyword rules as the fallback. Start it only once the five ★ items work.
- **Later:**
  - starting weights trained from data
  - the "what's wrong" helper
  - recognising payment screens
  - small models running on the phone

## 9. Tracks
1. **First, test on the privileged phone.** Run runbook steps 11–24. With the Full SDK you can use the real system types instead of the loose ones. It passes if events arrive from other apps with readable labels.
2. **If it passes:** Track A is the main build, demoed on the privileged phone. Keep the Oniro emulator as a backup device, in case you lose access to the phone before recording.
3. **If it fails:** Track B instead:
   - a Safe Home screen and widget that ask before `call.makeCall`
   - the lost helper on our own screens
   - "Is this safe?" for messages shared to the app
4. **Either way:** the app's own screens (settings, "What I've learned", help button) are needed.

## 10. Architecture
- **`MistakeCatalog`** (data) feeds **`ProtectionSettings`** (presets, custom changes, PIN).
- **`FixedRules`** (type A) · **`HabitStore` + `HabitLearner`** · **`WeightLearner`**.
- **`RiskScorer`** (weights × signs plus the rules) feeds **`PolicyResolver`** (score + settings → note / undo / ask / block).
- **`TextSensor` interface:** keyword version now, LLM version as the stretch goal.
- **Event sources:** accessibility (Track A, using the real system types `AccessibilityEventInfo`, `getRootInActiveWindow`, `executeAction`), the Safe Home screen (Track B), and a simulator for tests.
- **Outputs:** the warning sheet with two big buttons, fixed wording, undo actions, the activity log, "What I've learned".
- **Tests:** one per sign and per rule, scenario tests, and a replay of the made-up month that reports needless prompts per week and mistakes caught.

## 11. Who does what, until 10:00
- **Person 1:** the test on the privileged phone, then the accessibility part and the undo actions.
- **Person 2:** scorer, fixed rules, both learners, tests, replay numbers.
- **Person 3:** UI (warning sheet, settings, "What I've learned", help button; Safe Home only if Track B is needed).
- **Person 4:** made-up data, README (including how to sign as a system app and which devices accept it), AI_WORKFLOW.md, demo script and recording.

**Timeline:**
- **Next hour:** the phone test, skeletons of the engine and UI, made-up data.
- **Checkpoint:** decide the track.
- **Until about 6:00:** the five ★ items working end to end, plus settings and learning.
- **6:00–8:00:** polish, then record the demo.
- **8:00–10:00:** README, AI_WORKFLOW.md, buffer.

## 12. Demo (under 2 minutes, on the privileged phone, real sensors and calls)
1. A normal call to her daughter: nothing happens.
2. A 2 AM call to Peter with the phone face-down: stopped and asked.
3. She answers "I meant it" twice, and the third time it stays silent. "What I've learned" now shows the change.
4. A pocket call to her daughter (an ICE contact): a big "Call Anna" prompt.
5. Airplane mode turned on by accident: undo offered.
6. An unknown caller plus an SMS with a code: hold.

Say on screen that the phone has system privileges and was provided by Huawei for testing, and label the made-up history.

## 13. Deliverables
- A public repo with real commit history, the `.hap`, the demo video and an architecture description.
- **README:** setup, build, install and launch steps, plus a section on platform issues. Explain that the full feature needs system-app signing with the Full SDK, and a device or emulator that accepts system apps. The Oniro emulator is the path anyone can reproduce.
- **AI_WORKFLOW.md:** the AI tools and prompts used, how the learning works, the replay numbers, limits and privacy.

## 14. Still open
- **The phone test:** do events from other apps, with readable labels, arrive? This decides the track.
- **Hanging up before it rings:** now testable, if the privileged phone has a SIM and someone can call it.
- **Volume key:** can the service see it and swallow it while the phone is in a pocket? (After the phone test.)