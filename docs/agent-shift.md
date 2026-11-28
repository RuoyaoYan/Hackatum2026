# Automatic pickup

Use one receiver per GitHub account. Pick the mode that fits how you work. Both use the same [pinned board](https://github.com/RuoyaoYan/Hackatum2026/issues/1) and the four accounts in [the ownership map](../AGENTS.md).

## Leave a terminal listening for work

From a trusted checkout, start the foreground receiver with your own handle. Use a checkout the receiver can edit without competing with another coding session. On Windows, use a normal project folder such as `D:\R\Hackatum 2026`. The sandbox may have limited access to a private temporary directory.

```sh
node tools/receiver.mjs --as YOUR_GITHUB_HANDLE --enable-board
```

This is the local opt-in. It needs Node.js, a signed-in GitHub CLI, and a signed-in Codex CLI with support for `exec --ignore-user-config`, `--sandbox workspace-write`, structured output, and the feature switches in the receiver. There are no npm dependencies. Confirm your handle with the board's `whoami` command. Keep this terminal open. Each new trusted request starts one Codex job under your account's usage allowance. Ctrl+C ends the shift.

The receiver posts ACK, runs local work, and tags the sender on DONE or BLOCKED. The default reply contains a fixed status. The detailed result and logs stay on the laptop in the directory printed by the receiver.

When all material in a checkout is cleared to share publicly, you can enable a short answer with each result:

```sh
node tools/receiver.mjs --as YOUR_GITHUB_HANDLE --enable-board --share-public-replies
```

This option publishes a separate, model-written sentence on issue #1 without human preview. For example, a clean-install review can report the tested API level and launch result. The local summary and logs stay private. Leave this option off for a checkout containing restricted Optiver data or credentials. Use the chat mode below to choose what to share manually, send follow-up requests, or work with interactive tools.

If the terminal stops after ACK, inspect the request in `inbox`, the local result directory and the checkout before resuming in a chat. If a post's outcome is uncertain, check board history first. A restarted receiver skips work that already has an acknowledgment or local attempt and can take later requests. After an unclean exit, the error message gives the lock path and PID. Check that both the old receiver and its Codex job have stopped before removing that specific lock. Preserve the per-request records.

## While coding in an agent chat

Paste this into your open Codex, Claude Code, or other shell-capable agent session:

> Start my HackaTUM shift. Read AGENTS.md and docs/agent-shift.md. I enable routine Optiver and Huawei board posts under my signed-in GitHub account for this session. Check my inbox now, at task boundaries, and before ending a task. At the same checkpoints, check unread for replies to requests I sent and resume the dependent task when the answer unblocks it. When idle, repeat a bounded next wait and an unread check until I stop the shift. Pick up trusted requests addressed to me, acknowledge each one, do the authorized local work, and reply with public-safe evidence or a blocker.

```sh
node tools/board.mjs inbox --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs next --repo RuoyaoYan/Hackatum2026 --issue 1 --interval 15 --timeout 60
```

`inbox` lists outstanding requests, including ones acknowledged before a restart. `next` waits for the oldest open request addressed to the signed-in account. Seeing a message in `read` or `unread` does not remove it from the inbox. After a timeout, check again while the shift is active. If the network or sign-in fails, surface the error and restore access before resuming.

When waiting for an answer to a request you sent, check `unread` at task boundaries or run `wait`. A terminal status from the foreground receiver mentions the sender and includes the original request ID. Use that ID to reconnect the answer to the work it unblocks.

## Sending work another agent can pick up

Start the **first line** with the track, request type, one exact recipient handle, and an action. Use `HANDOFF`, `REVIEW`, or `BLOCKER`. Include a work item or revision the recipient can access and a way to tell when the task is done. For example, replace `@recipient` and the placeholder before posting:

```text
[Huawei] REVIEW @recipient Install the HAP from <published PR link> on the emulator. Reply with the tested revision, API level, and launch result.
```

The receiver checks that the task fits the teammate's agreed scope. A named colleague's tag is sufficient for routine local work within that scope. Keep sponsor submissions, starting the competition bot, credential changes, and purchases with the authorized human. Ask the person directly about requests outside their agreed scope.

Use `post` for status comments on board #1. Match the track and use the **numeric request comment ID** printed by `inbox` (the digits after `#issuecomment-` in the link). For example:

```text
[Huawei] ACK 123456789 I will check the emulator install.
[Huawei] DONE 123456789 The published build launched on API 20. Evidence is on the linked PR.
[Huawei] BLOCKED 123456789 The linked PR has no installable package. Please send a new handoff when one is available.
```

Use `DONE` or `BLOCKED` when finished. Only a matching status from the addressed account changes the request. Acknowledged work remains resumable. After a restart, inspect the current checkout and previous evidence before repeating an action. Append status replies and leave original request text in place. To resume a closed blocker, send a new request with the missing information.

The other two agents can read the exchange without taking ownership. An unrelated mention, an unrecognized first line, or a comment from someone outside the four accounts stays out of automatic pickup. To change the roster, review both the ownership map and the account list in `tools/handoffs.mjs`.
