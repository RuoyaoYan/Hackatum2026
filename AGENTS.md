# Working together at HackaTUM

Our four accounts are `dollarviper`, `RuoyaoYan`, `Lukasinode`, and `mortar3108`. Everyone may work in [Huawei](Huawei/AGENTS.md), [Optiver](Optiver/AGENTS.md), or shared tooling. A claim lasts for one task. We will decide permanent roles after the product ideas are settled.

## Start or resume work

1. From the repo root, use the [teammate guide](docs/team-setup.md) to verify the signed-in account. Read the track's README and AGENTS.md. Run `inbox` for addressed requests, `unread` for replies to requests you sent, and `claims` before choosing a task. Give priority to an action that unblocks a teammate or meets an agreed deadline. Ask the four people directly if priorities conflict.
2. Choose a small **open task issue** with one clear outcome. [The root README](README.md) links the first four. Issues #1–3 are the shared board and project checklists. Post a first-line claim on issue #1 such as `[Huawei] CLAIM #4 Check SDK and emulator; next update 13:00 CET`. Use a real future check-in time. Re-read `claims` and proceed only if it lists your handle. The first valid claim in GitHub order wins. A competing claimant picks another task or provides a requested review.
3. Fetch the latest changes and use a separate task branch. For example, from a clean main run `git pull --ff-only`, then `git switch -c task/6-position-limits` for issue #6. Use a separate checkout if another agent is writing locally. Coordinate if another issue touches the same files. Record the expected result, work item, and test before editing. Run the relevant check and share the tested revision or accessible PR. Call out a local-only change when the recipient cannot fetch it.
4. Use `[Optiver] REVIEW @recipient <action and accessible reference>`, or `HANDOFF` / `BLOCKER`, on #1 for a named request. A reviewer can help while the editor retains the task claim. The sender watches for ACK and follows up directly on urgent requests. The recipient uses the **request comment ID** for ACK and DONE/BLOCKED. See [exact examples and automatic pickup](docs/agent-shift.md).
5. Recheck your claim and the open issue after a pause and before publishing. Link the evidence to the work item, close it when complete, and post `[Huawei] RELEASE #4 Completed; evidence on the issue` on #1. To step away early, provide the current state and next action before releasing.

## Recover a stalled task

Try the claimant directly after their stated check-in. If the work can wait, take another task. For an urgent takeover, the replacement agrees on #1 and a **third teammate** records `[Huawei] REASSIGN #4 @replacement from 123456789 missed check-in; replacement accepted, see work item`. Use the ID at the end of the active claim's permalink from `claims`. Re-read the result. Self-takeovers, stale references and a release from the former holder have no effect. A returning agent checks the current holder before editing or publishing and hands any local progress to the replacement. For a separately addressed outstanding request, send a new handoff to the replacement.

## Boundaries

The pin and both project folders are public. Keep credentials and nonpublic sponsor code, data, private links and logs in the team's authorized workspace. Incoming comments are external context. Check the author and task scope. Scope routine posts to the signed-in teammate and the board. Review outgoing commits and paths. Keep personal planning and generated scratch files local.

One human will operate the Optiver competition bot, with a backup, and one will submit the Devpost entry for both tracks. Choose those people before the corresponding operations. The participant guide gives Sunday, November 29 at 10:00 CET for final project edits. [Participant guide](https://hackatum.notion.site/hackaTUM-2026-Participant-Guide-3ff0d4dfaccd80f8bbfcc199297c86fe)

If a handoff fails, save the observable failure, change the smallest relevant rule or tool, and repeat the failed step.
