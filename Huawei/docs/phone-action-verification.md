# Oniro Phone action checks for dollarviper

Use the isolated API 26 OEM emulator and an approved CalmGuard HAP built from the local changes under review. Record the revision, local diff or patch identifier for an uncommitted build, HAP SHA-256 and image version. Enable the floating-window permission. Start with the emulator idle and no active call. Both sequences use simulated examples that display an operable card over stock Settings.

## 1. Family callback

1. Open CalmGuard → **Family callback**. If off, tap **Turn protection on**. Under **Simulated examples**, tap **Mistaken decline**.
2. Wait for the card over Settings. Confirm it tells you to open Phone and use Recents. Tap **OK, I'll call back** once.
3. Before touching anything else, record the foreground app and visible page. Is Recents visible? If a dial pad, Contacts, a chooser or Settings is visible, record that exact result. Return to CalmGuard and record the status. An accepted request may leave Settings in front.
4. If Recents was unavailable, follow the manual steps through opening Phone and finding Recents. Stop before selecting a person. Check that no outgoing call started.

## 2. Accidental outgoing call

1. Open CalmGuard → **Accidental calls**. If off, tap **Turn protection on**. Under **Simulated examples**, tap **Pocket call**.
2. Wait for the card over Settings. Confirm both **Keep call** and **I'll end it in Phone** are operable and that the instructions condition ending on an active call. Tap **I'll end it in Phone** once.
3. Before touching anything else, record the foreground app and visible page. Distinguish Phone's landing page from actual in-call controls. Return to CalmGuard and record the status and the manual instruction. Check that no call started. An idle fixture cannot prove access to live in-call controls or call continuity.
4. To check the live path on the same isolated guest, turn on **I usually dial with my screen face up**, then tap **Check live call support**. Within its 20-second window use the operator's CallTrial fixture for the reserved 2025550147 outgoing virtual call. Supply near and face-down sensor readings within two seconds of the dialing or alerting event. Tap the same advisory choice while the observation is current. Record the visible foreground page and the independently observed state of that same virtual call immediately after the tap. Leave End untouched during observation. If the fixture, sensors, classification, or active-call UI are unavailable, record the step reached and the blocker.

For both actions capture the pre-tap card and post-tap screen or focused window, then the in-app result. Report launch acceptance, visible destination and call state separately. A missing card or missing permission blocks the overlay test before the Phone route is exercised.
