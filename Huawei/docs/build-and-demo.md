# Huawei build and demo checklist

## First build

1. Record the agreed user journey, native capability, selected platform and minimum API on [issue #3](https://github.com/RuoyaoYan/Hackatum2026/issues/3). Verify that the capability is exposed to an installable app or component on the target, and identify the permissions and device requirements.
2. Install an SDK and tooling compatible with the selected platform. The sponsor's suggested application toolchain is DevEco Studio, SDK Manager, hvigor, HDC, signing and an emulator or a compatible device. Use the versions that work for the chosen platform and record them with the project. [Sponsor technical requirements](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/huawei-challenge.md#technical-requirements)
3. Produce an installable `.hap` for the selected target. Record the source revision, exact build steps, package location and signing setup needed by a teammate. Keep private signing material local.
4. Install on a clean compatible emulator or device, launch, and walk through the intended user journey and one relevant failure case. Record the OS, API, device or emulator model, revision, package and observed result. Ask another teammate to reproduce the build, install and launch from the README.

## Submission handoff

- Provide a publicly accessible source link and reproducible setup, build, installation and launch instructions. Record the SDK and tooling versions, relevant configuration, platform issues encountered and what worked well.
- Provide a working `.hap`, a short architecture and implementation description, and a brief recording of the actual core flow. Label mocked services, simulated sensor data and hardware interactions beyond the tested environment.
- Publish the completed `AI_WORKFLOW.md` alongside the app source when AI contributed to development or the feature uses AI. For an AI feature, include the model or service, inference flow, data handling, privacy, validation and limitations. [AI workflow starter](../AI_WORKFLOW.md)
- Link the approved source, package, demo and verification evidence from [issue #3](https://github.com/RuoyaoYan/Hackatum2026/issues/3) for the teammate coordinating the Devpost submission. Review public material for credentials and personal data before sharing.
