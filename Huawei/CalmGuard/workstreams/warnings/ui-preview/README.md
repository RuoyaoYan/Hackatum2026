# CalmGuard HarmonyOS UI — V6 handoff

This standalone browser fixture is the visual reference for issue #22, not a native implementation. Open `index.html` in a browser, or run `python3 -m http.server 8000` in this directory and visit http://localhost:8000/. No npm dependencies. Install HarmonyOS Sans locally for accurate typography; the prototype falls back to Arial/sans-serif. No font binaries included.

## Design contract

- HarmonyOS display language; HarmonyOS Sans. System blue `#0A59F7` for assistance, red `#E84026` for stopping calls and scam risk, green `#07C160` for accepting/recovering calls. Secondary actions use light gray `#eef1f5` with dark text.
- One centered white card, no stacked pages or ticket/travel motifs. 28px radius, 425px minimum height, 18px side insets, 26px vertical/22px horizontal padding, soft shadow `0 14px 42px rgba(18,35,58,.23)`. Background dims 18% without blur. Allow scrolling when space is constrained.
- Headline 26px, body 17px, recommended button 64px minimum height and full width, alternate 56px minimum height and 95% width. Keep both accessible. Family warning: “This may have been an accidental decline.” and “Family contact: Mom”.
- Entrance: 650ms, cubic-bezier(.16,.75,.25,1), fade in and move up 14px with slight scale .985 to 1; no overshoot. Halo: matching semantic color, 1800ms ease-out, two cycles, 900ms initial delay, expands 9px and fades. Do not move the touch target. Press: slight shrink, 2px down, inset shadow; stop halo while pressed. Respect reduced-motion settings.
- Scam uses risk red for icon, headline, recommended action, halo and scenario controls. Keep card white and alternative gray.

**Core principle:** We should make recommended options easier for older adults to discover, without making them feel that they must choose those options. This is the interaction design principle I believe CalmGuard should uphold above all else.

## Scenarios and native mapping

| Contract ID | Recommended | Alternative | Color |
| --- | --- | --- | --- |
| familyCallback | Call back | Dismiss | Green |
| outgoingCall | End call | Keep call | Red |
| wifi | Open Wi-Fi settings | Keep mobile data | Blue |
| stuck | Go to Home | Keep going | Blue |
| scam | Verify separately | Dismiss | Red |

The HTML contains synthetic events, a local settings/feedback simulation, a five-second outgoing-call demo, and an embedded legacy preview. It makes no actual calls or OS changes. For native integration, use the existing `contract/v1.mts` and injected decisions, not browser mode indices or localStorage. Bind operable/lost/choice/disable/reset events to the existing warnings workstream. Start countdown only once both choices are operable; answer disarms automatic termination and extends display once by three seconds. Respect subject/incident/generation checks and host/permission loss. Real targets remain advisory unless Platform verifies atomic conditional call operations. Do not infer actual device capability from this demo. Keep raw contact and screen data behind adapters.

## Reproduction and review

1. Select each scenario and trigger the warning. Confirm single centered card, dimming, semantic colors, button sizes, halo and press response.
2. Test both choices, disabled protection, restart, outgoing practice and countdown, remote answer, and reduced motion. Check keyboard focus and small screen overflow.
3. Run from repo root: `node --test Huawei/CalmGuard/workstreams/warnings/kickoff.test.mts` (Node 24). Coordinate native integration with Platform; do not modify shared contract or manifests in this handoff.
4. References: https://kokonutui.com/docs/cards/boarding-pass and https://designbookmark.com/motion#boarding-pass (motion inspiration only; no React component installed). Nintendo-inspired discoverability is an interaction principle, not a copied visual identity.

Validation status: HTML JavaScript syntax checked; browser interaction, native rendering, device permissions, accessibility and timing still need verification. The HTML is a reference, not evidence of native functionality.

Before publishing, follow root AGENTS.md and Huawei/AGENTS.md: confirm issue #22 claim and assigned branch on board #1, run the lane check, stage only intended files, and link tested revision on #22 and integration evidence on #3. Record AI assistance in AI_WORKFLOW.md at integration.
