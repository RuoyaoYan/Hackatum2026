# Huawei build and demo

CalmGuard leads with **Intelligence**. Demonstrate a personalized recovery decision for an older phone owner, then show the native signal or system action that supports it. The sponsor accepts HarmonyOS, OpenHarmony or Oniro on API 20 or later, with API 20 declared as the minimum where applicable. An installable system feature goes on a compatible image without modifying the system. A real working platform capability is required. [Challenge statement](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/huawei-challenge.md#technical-requirements) · [Workshop slides 9 and 13](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/presentation/Huawei%20Challenge%20Workshop.pdf)

## Start a workstream

1. Follow [team setup](../../docs/team-setup.md), read [Huawei instructions](../AGENTS.md), and record the agreed journey and accountable operator on [issue #3](https://github.com/RuoyaoYan/Hackatum2026/issues/3). Use the [CalmGuard workstream handoff](../CalmGuard/README.md) to start in your lane.
2. Start work against the shared fixture contract. The platform integration owner builds [the native starter](../CalmGuard/native/README.md) in a fresh private directory and checks install and launch on the selected emulator. That starter has a separate bundle ID and declares zero permissions.
3. Name one probe and target for each native capability you need. Record the SDK signature or requirement, expected access level, approved profile, OS-reported grant, and runtime behavior. Check [target evidence](target-evidence.md) before treating a capability as available.
4. Report evidence from the exact revision and HAP. A second teammate needs to reproduce the documented build, install and launch, including one denial or missing-capability case.

## Choose the target and package

| Target | Starter and ordinary app path | System probe path |
| --- | --- | --- |
| Oniro OEM emulator, OpenHarmony 7.0.0.39, API 26 | Use the [verified Oniro commands](../CalmGuard/native/README.md) and the matching OpenHarmony SDK. Local probes and the starter compiled with API 20. Use the isolated OEM instance for privileged fixtures and the confirmed application target for the recorded demo. | Reuse the two-bundle observer/target design. The device operator verifies the fixture-specific signed HAP and its narrow permissions before installing. With the matching Full SDK, the local development signing path can issue a system profile and the extension privilege where required. |
| Huawei Pura 70, ADY-AL00, OpenHarmony 6.1.0.105, API 23 over USB | First verify that model and runtime. The same starter built for Oniro installed here after the approved Full SDK workflow added the device's required code signature to the unsigned HAP. The stock Oniro HAP failed code-signature verification. For a separate commercial HarmonyOS image, use a compatible DevEco HarmonyOS project and an approved AppGallery Connect debug profile for its bundle and registered handset. | The lab handset previously accepted a compatible OpenHarmony Full API 20 HAP with a trusted development chain for narrow system probes. Verify the image and privileges with the owner for every new system package. Commercial or retail images require their own approved trust and entitlements. |

For the lab Pura 70, the operator starts with the unsigned API 20 HAP and the approved Full SDK release profile and certificate chain for this image. Enable package code signing (`hap-sign-tool sign-app` with `-compatibleVersion 20 -signCode 1`). Verify the resulting HAP and its embedded profile separately. The ordinary starter must show `normal`, `hos_normal_app`, an empty ACL, no extension privilege and zero requested permissions. Verify installed identity with Bundle Manager. AppBuilder's ordinary emulator signing completed successfully offline but still failed the phone's code-signature check with error `9568393`. Use the distinct verified package for each target.

Use the verified build tools listed in the native README. The local Windows command-line tools contain a commercial API 24 SDK. The verified OpenHarmony probes use Full SDK **6.0.0.47** at API 20. The separately installed WSL HarmonyOS API 18 SDK and older API 18 artifacts are compatibility references and do not meet the challenge minimum. API 23 is the workshop's practical compile recommendation. Compile with a compatible SDK and record your actual API declarations. [Sponsor workshop slide 9](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/presentation/Huawei%20Challenge%20Workshop.pdf) · [Sponsor setup defaults](https://github.com/onirodeveloper/hackatum2026-challenge#3-create-a-project-from-the-hackathon-template)

For an approved fixture package, the following commands apply to the team's selected target. Obtain the signer's confirmation for the target and select the exact device. `app verify` checks the file signature and profile offline. Bundle Manager and a narrow runtime probe establish the installed identity and actual access.

~~~powershell
oniro-app devices
$device = '<selected target from device inventory>'
$hap = '<path to the approved signed HAP>'
$bundle = '<the approved bundle name>'
$ability = '<the approved entry ability>'
hdc -t $device shell echo hdc-ready
hdc -t $device shell param get const.product.model
hdc -t $device shell param get const.ohos.fullname
hdc -t $device shell param get const.ohos.apiversion
oniro-app app verify $hap
oniro-app app install $hap --device $device
hdc -t $device shell bm dump -n $bundle
oniro-app app launch --bundle $bundle --ability $ability --device $device
~~~

Stop at the first failing command. An install changes the selected device, so check whether the bundle is already present and whether replacing it would invalidate probe evidence. Use distinct observer and target bundles. For a signing mismatch, use the approved compatible signing profile or a fresh test instance. Keep private profiles, trust materials and permission grants with the device operator. On a locked test guest, unlock normally and retry launch. [Oniro signing](https://github.com/eclipse-oniro4openharmony/oniro-app-builder/blob/main/packages/cli/README.md#signing-apps-that-need-system-permissions)

## Prepare the recorded demo

- Start with one clean open-and-launch on the chosen compatible target. Show the actual core interaction end to end. Show the same fixture on two profiles and explain which familiar behavior changed the decision. Include the negative case where CalmGuard stays quiet.
- Mark every result as native, advisory, fixture, or blocked using the definitions in [target evidence](target-evidence.md). A staged probe, notification shade, and foreground app page each need their own description. Claim a real overlay only after an independent target screen remains visible and the card is operable on top.
- Keep the recording short. Record simulated calls, clocks, sensor values and app histories as fixtures. Confirm genuine phone tests with the operator and consenting test participants and use synthetic emergency cases. Record only test content and redacted evidence.
- Record the source revision, HAP digest, runtime version, minimum/target SDK, signing and grant state, case, expected and observed outcome, and a sanitized evidence reference. For the activity budget, compare matched enabled and disabled phone sessions and report the active, unchanged, locked and screen-off intervals separately.

## Submission handoff

The four criteria each count **25%**. [Sponsor criteria](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/huawei-challenge.md#evaluation-criteria) · [Workshop slides 18 and 20](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/presentation/Huawei%20Challenge%20Workshop.pdf)

| Criterion | Evidence to hand over |
| --- | --- |
| Innovation, ambition and usefulness | One concrete older-adult scenario, why it matters, and an observable personalized decision in the Intelligence theme. |
| Quality of demonstration | A brief recording of a complete interaction running on an emulator or compatible device, with simulated components labelled. |
| Technical execution and platform use | The native signal or action, reproducible checks, a missing-capability case, and evidence for each claim. |
| Reproducibility and transparency | Public source and repeatable setup, build, install and launch, with exact tool versions, platform issues and what worked, and a record of AI assistance. |

Hand the submission owner the public source link, reproducible commands, approved working HAP, recording, concise architecture and implementation description, per-target results, and [AI workflow](../AI_WORKFLOW.md). For the on-device model, document inference, local state, validation, privacy and limitations. Keep private signing materials, raw probe artifacts and device identifiers in the team's authorized lab. Publish the final runnable package through the approved submission route. [Required deliverables](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/huawei-challenge.md#required-deliverables)