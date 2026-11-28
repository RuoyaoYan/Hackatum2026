# HarmonyOS System Feature Ideas

System features and prototype ideas for the [hackaTUM Huawei challenge](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/huawei-challenge.md).

## Existing capabilities

The inventory below covers documented Huawei device, app, and developer capabilities across software generations. Availability varies by model, OS version, and app integration. OpenHarmony and Oniro support should be checked on the chosen target.

| Capability | What Huawei already provides | See it in action |
| --- | --- | --- |
| **Gesture-based Air Transfer (隔空传送)** | Grab and release to send a file or link between devices. | [Video · Grab a file on one screen and release it on another](https://www.youtube.com/watch?v=LcgkSkVNzro) · [User guide](https://consumer.huawei.com/cn/support/content/zh-cn16090787/) · [Developer guide](https://developer.huawei.com/consumer/cn/doc/doccenter-advanced-features/bpta-application-gesture-share) |
| **App Continuation** | Resume the same app task on another device. | [Video · Follow a Snake game across three Huawei devices](https://www.bilibili.com/video/BV1VdTTzCEPP/) · [Huawei support](https://consumer.huawei.com/cn/support/content/zh-cn16075495/) |
| **Cross-device clipboard** | Copy on one device and paste on another. | [Video at 3:38 · Cross-device copy and paste](https://www.youtube.com/watch?v=ZcmhPdep48Q&t=218s) · [Huawei device guide (PDF)](https://mkp-res.hc-cdn.com/marketplace/public/appv2/attachment/D91/8BE/AF1/0000000000D918BEAF1.20250616084450.ab63b0d01a6f428cb2908efb9e72cb0f.pdf) |
| **System sharing and SuperHub (超级中转站)** | Share items with apps or collect them in SuperHub. | [Huawei video · Drag an item into SuperHub and share it](https://www.youtube.com/watch?v=nEC_jb0M7Zg) · [Share Kit](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-guides/share-introduction/) · [Huawei Smart Office](https://consumer.huawei.com/cn/smart-office/) |
| **Home-screen service cards and Live View (实况窗)** | See shortcuts on cards and ongoing activities in Live View. | [Huawei visual tour · Scroll to 实况窗 to see live updates](https://consumer.huawei.com/cn/harmonyos-4/#:~:text=通过实况窗) · [Home screen](https://consumer.huawei.com/cn/support/content/zh-cn16075491/) · [Live View](https://consumer.huawei.com/cn/support/content/zh-cn16053206/) |
| **Celia memory and screen-aware assistance (小艺)** | Recall saved information, summarize screens, and extract to-dos. | [Huawei illustrated guide · Save a page to Celia memory](https://consumer.huawei.com/cn/support/content/zh-cn16091809/) · [Memory](https://consumer.huawei.com/cn/support/content/zh-cn16010214/) · [Screen-aware assistance](https://consumer.huawei.com/cn/support/content/zh-cn16094008/) |
| **Do Not Disturb and focus modes** | Silence calls and notifications during selected activities. | [Huawei illustrated guide · Choose a mode and set its triggers](https://consumer.huawei.com/cn/support/content/zh-cn16058287/) · [Huawei support](https://consumer.huawei.com/cn/support/content/zh-cn16084382/) |
| **Privacy controls for sharing** | Remove photo metadata or mask identifying details in chat screenshots. | [Video · Mask identifying details in a chat screenshot](https://www.bilibili.com/video/BV1Lh411i7bC/) · [Gallery sharing](https://consumer.huawei.com/cn/support/content/zh-cn15964922/) · [Screenshot redaction](https://consumer.huawei.com/cn/support/content/zh-cn16069989/) |
| **Clipboard history in Celia Keyboard** | Select and paste a previously copied item. | [Pick a copied item](https://consumer.huawei.com/cn/support/content/zh-cn16087385/) |
| **Wireless reverse charging** | Charge another device from the back of the phone. | [Position the two devices](https://consumer.huawei.com/cn/support/content/zh-cn00459997/) |
| **Camera text recognition and homework lookup** | Scan text into a field or photograph a math problem for help. | [Scan text or a math problem](https://consumer.huawei.com/cn/support/content/zh-cn16106500/) |
| **Scrolling screenshots** | Capture a scrolling page as one long image. | [Scrollshot guide and limitations](https://consumer.huawei.com/cn/support/content/zh-cn15933160/) |
| **Huawei Mirror** | Use the front camera as a mirror. | [Open the mirror tutorial](https://consumer.huawei.com/cn/support/content/zh-cn15824547/) |
| **PrivateSpace** | Keep private apps and files in a separately unlocked space. | [Set up and enter PrivateSpace](https://consumer.huawei.com/en/support/content/en-us15834600/) |
| **Subject cutout** | Long-press an image subject to lift it from its background. | [Find the cutout gesture](https://consumer.huawei.com/cn/support/content/zh-cn16017476/) |
| **Live translated captions** | Caption and translate supported video audio in real time. | [Enable AI subtitles](https://consumer.huawei.com/cn/support/content/zh-cn15893974/) |
| **Voice shutter** | Take a photo with a spoken command. | [Set a camera command](https://consumer.huawei.com/cn/support/content/zh-cn16052492/) |
| **Touchless air gestures** | Scroll or capture the screen with a midair gesture. | [See air-scroll and screenshot gestures](https://consumer.huawei.com/cn/support/content/zh-cn16037282/) |
| **Document perspective correction** | Straighten a photographed page during scanning. | [Find document correction](https://consumer.huawei.com/cn/support/content/zh-cn16017747/) |
| **App Lock** | Require authentication to open selected apps. | [Lock an app](https://consumer.huawei.com/cn/support/content/zh-cn16090743/) |
| **Camera translation** | Translate signs or menus through the camera. | [Translate a sign](https://consumer.huawei.com/cn/support/content/zh-cn15983679/) |
| **Huawei Share** | Send files wirelessly to nearby devices. | [Send a file to a nearby device](https://consumer.huawei.com/cn/support/content/zh-cn16119794/) |
| **Screen-off quick capture** | Double-press Volume Down to launch Camera or take a shot. | [Set up quick capture](https://consumer.huawei.com/cn/support/content/zh-cn16075822/) |
| **Dual-view video** | Record two camera perspectives at once. | [Record a dual-view clip](https://consumer.huawei.com/en/support/content/en-us15870905/) |
| **Split-screen mode** | Use two apps side by side. | [Drag an app into split screen](https://consumer.huawei.com/cn/support/content/zh-cn16001660/) |
| **Find a nearby phone by voice** | Ask the nearby phone to respond audibly. | [Use voice to locate the phone](https://consumer.huawei.com/cn/support/content/zh-cn15974490/) |
| **AI passerby removal** | Erase a selected person from a photo. | [Select and erase a subject](https://consumer.huawei.com/cn/support/content/zh-cn16105403/) |
| **Emergency SOS** | Send a location alert to configured contacts after enabling SOS. | [Review SOS settings and emergency calling](https://consumer.huawei.com/cn/support/content/zh-cn16069332/) |
| **Document scanning and table extraction** | Scan paper to text. Huawei's developer OCR also extracts table cells. | [See how table recognition works](https://developer.huawei.com/consumer/cn/doc/hiai-guides/table-ocr-introduction-0000001054398275/) · [document scanner](https://consumer.huawei.com/cn/support/content/zh-cn15964860/) |
| **App Twin** | Run a second account in a supported app. | [Enable a twin app](https://consumer.huawei.com/cn/support/content/zh-cn16093655/) |
| **Pinned screenshot** | Keep a captured region visible above other windows with InSnap. | [InSnap feature tour](https://insnap.cn/) |
| **Spam and fraud call screening** | Identify or block unwanted calls and flag suspected fraud. | [Huawei call filtering](https://consumer.huawei.com/cn/support/content/zh-cn16070789/) · [Fraud warning](https://consumer.huawei.com/cn/support/content/zh-cn16053285/) |
| **Celia voice control** | Use spoken requests to open apps and perform supported tasks. | [Huawei voice control scope](https://consumer.huawei.com/cn/support/content/zh-cn16013044/) |
| **Find devices and share locations** | Locate a device or share a location. Supported devices also offer friend finding in MeeTime. | [Huawei location sharing](https://consumer.huawei.com/cn/support/content/zh-cn16035495/) · [MeeTime friend finding](https://consumer.huawei.com/cn/support/content/zh-cn16076245/) |

## Current ideas

### 1. Compare two selections across apps

![Highlight a mismatched character and confirm the correction](idea-demos/compare.gif)

A user copies a registration number from an email into a form. Both numbers look right at a glance. Select the original, then select the entered value in the other app. Highlight the exact mismatch in both strings, such as **B** versus **8** in the seventh position.

**Demo:** Correct the character and repeat the comparison to see a match. Check which apps expose a text-selection or sharing entry point.

### 2. Find My for HarmonyOS

![Share locations and identify the same visual signal](idea-demos/find-my.gif)

Two friends agree to meet at a festival. They want to share their locations for the meetup, see each other on a map, and recognise each other once both reach the same crowded entrance.

**Demo:** One person invites the other to a temporary session. Both see the meeting point and each other's location. At close range, they can display a matching symbol, then end sharing once they meet. Huawei already documents device finding, location sharing, and friend finding on supported devices. Test the crowded-entrance interaction against those existing options. [Location sharing](https://consumer.huawei.com/cn/support/content/zh-cn16035495/) · [MeeTime friend finding](https://consumer.huawei.com/cn/support/content/zh-cn16076245/)

### 3. Point, swipe, and circle on a shared image

![Circle an entrance and trace a route on both phones](idea-demos/trace.gif)

Two people are looking at the same floor plan. “Use the entrance on the left” is ambiguous once one person zooms in. A circle can identify the door and a finger stroke can show the route.

**Demo:** Circle an entrance, trace the corridor, and circle the destination. The other person sees each stroke as it happens and can circle a spot to ask a question. Zoom one phone in and check that both sets of marks still land on the same features.

### 4. Flag an outdated handout

![See an update on a saved shift sheet and open the revision](idea-demos/handout.gif)

Keep this as a secondary candidate. A volunteer saves a shift sheet before the organiser changes the meeting point. The next time the volunteer opens the saved handout, they need to know which version to trust.

**Demo:** Issue a revised sheet. When the volunteer reopens the old one through the prototype, show the changed meeting point and offer the current copy. Offline, show when the saved copy was last checked.

### 5. Screen unwanted calls with context

A user is expecting a courier or a clinic to call from an unfamiliar number. Blocking every unknown caller risks missing that call. They want to understand a warning and review a blocked call.

![Review a suspicious call and keep an expected caller reachable](idea-demos/call-screening.gif)

**Demo:** Show a simulated incoming call marked as likely unwanted, then an expected but unknown caller that can still ring. Explain each decision and let the user review or undo a block.

**Existing overlap:** Huawei already identifies unknown numbers, blocks nuisance and suspected fraud calls, and can show fraud risk warnings. Test whether user controlled exceptions and clear explanations help. Label simulated calls and classifications in the demo. [Huawei call filtering](https://consumer.huawei.com/cn/support/content/zh-cn16070789/) · [Fraud warning](https://consumer.huawei.com/cn/support/content/zh-cn16053285/)

### 6. Complete everyday phone tasks by voice

An older adult wants to book an appointment, find a message, or call a family member without navigating several apps and menus. They describe the goal in everyday speech, hear the proposed action, and confirm it before anything consequential happens.

![Speak a goal, confirm an action, and complete a phone task](idea-demos/voice-control.gif)

**Demo:** Say “Call my daughter.” The phone identifies the saved contact, reads back who it will call, and places the call after confirmation. Then try “Find the clinic message” to show how the same interaction can work across tasks. Include a clear cancel action and show what happens when a name is ambiguous. The animation uses illustrative names and simulated responses.

**Existing overlap:** Huawei's Celia already opens apps and handles supported voice tasks. Its support page describes limits on deeper in-app control for some workflows and versions. Validate the chosen tasks and accessibility benefit on the target build before promising complete control of every app. [Huawei Celia scope](https://consumer.huawei.com/cn/support/content/zh-cn16013044/) · [Continuous conversation](https://consumer.huawei.com/cn/support/content/zh-cn16013466/)

### Additional idea · Crop and pin at the top of the screen

![Pin a cropped detail while switching to a chat](idea-demos/pin.gif)
Convert image diagrams/text/symbols to elementes on an editable file (math symbols e.g.) such that you can rearrange them, rewrite them etc comfortably

A user wants to keep one small part of an email, image, or document in sight while working in another app. Let them crop that region and pin it as a compact widget at the top edge of the screen until they dismiss it.

**Demo:** Crop the room and time from an event poster, switch to a chat, and type a message while looking at the pinned snippet. Test whether the card stays readable when the keyboard opens and whether the target device permits the overlay across apps. InSnap already offers foreground screenshot pinning on HarmonyOS, so compare the proposed top-edge interaction with it. [InSnap](https://insnap.cn/)

## Can a phone be the webcam for a computer meeting?

**Yes.** Apple supports iPhone as a Mac webcam through Continuity Camera. Windows 11 also lets PC camera apps select a linked Android 10+ phone with a compatible Link to Windows app. [Apple guide](https://support.apple.com/en-euro/guide/mac-help/mchl77879b8a/27/mac/27) · [Microsoft guide](https://support.microsoft.com/en-gb/windows/apps/phonelink/use-your-mobile-device-s-camera)

**Huawei scope.** Huawei documents borrowing another phone or tablet camera in supported camera, livestreaming, and video-chat apps. This confirms mobile multi-camera support. I could not verify system-wide webcam selection for a specific HarmonyOS PC and meeting app from Huawei documentation. No hardware test was performed. [Huawei multi-camera guide](https://consumer.huawei.com/cn/support/content/zh-cn15893161/)


