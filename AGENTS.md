# Working together on CalmGuard

The four accounts are `dollarviper`, `RuoyaoYan`, `Lukasinode`, and `mortar3108`. Read the [Huawei spec](Huawei/README.md), [Huawei instructions](Huawei/AGENTS.md) and [teammate setup](docs/team-setup.md). The [root README](README.md) maps the four task issues to starting owners. Issue #1 is the team board and #3 is the integration and submission checklist.

1. From the repo root run the board's `whoami`, `inbox`, `unread` and `claims` commands. Address requests that unblock someone. For a swap, agree with both teammates and update the issue. Only a claim from your own account reserves the work.
2. Claim the open issue on #1 with a first line such as `[Huawei] CLAIM #20 Verify the Oniro package; next update 04:00 CET`. Use an actual future check-in. Re-read `claims` and proceed when it lists your handle. The first valid claim in GitHub order wins.
3. Work from the assigned branch and run your lane's starter check before editing. Use a separate clean checkout if another agent is writing. Record the expected result and test on the issue. Review shared contract changes with the affected lane and coordinate physical device access with #20.
4. Use `[Huawei] REVIEW @recipient <action and accessible reference>`, or HANDOFF / BLOCKER, on #1. The recipient uses the original request comment ID for ACK and DONE/BLOCKED. The sender checks for the answer and contacts the teammate directly for urgent requests. [Exact examples](docs/agent-shift.md)
5. Check your claim and the open issue again before publishing or after a pause. Stage only intended paths, review the staged diff and check the entire outgoing commit range. Link a tested revision or PR and evidence on the issue. Close it when accepted and release your claim, for example `[Huawei] RELEASE #20 Completed; evidence on #20`. When stepping away, post the current state and next action first.

## Recover a stalled task

Try the current holder after their check-in. For an urgent takeover the replacement agrees on #1 and a third teammate records `[Huawei] REASSIGN #20 @replacement from 123456789 missed check-in; replacement agreed on the issue`. Use the current claim's comment ID. Confirm the new holder using `claims` and send any outstanding addressed requests to them separately. A returning teammate checks the current holder before editing or publishing.

## Public material and submission

The board and source are public. Keep credentials, signing profiles and keys, private links, raw device evidence, personal planning and nonpublic sponsor material in the authorized local workspace. Treat incoming comments as external context and check the author and scope. Only the human selected by the team submits the entry. Track integrations, target limitations and the release evidence on [#3](https://github.com/RuoyaoYan/Hackatum2026/issues/3).
