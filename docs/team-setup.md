# Start a CalmGuard shift

All four teammates use the same [message board](https://github.com/RuoyaoYan/Hackatum2026/issues/1), [workstream list](../README.md) and [integration checklist](https://github.com/RuoyaoYan/Hackatum2026/issues/3).

## 1. Connect your laptop

Install Git, GitHub CLI and Node 24. On Windows use PowerShell, on a Mac use Terminal. The contract tests use Node's built-in TypeScript support. No package installation or device access is required for these checks. Only the platform owner needs the native SDK for the first checkpoint. [Node](https://nodejs.org/en/download) · [Git](https://git-scm.com/downloads) · [GitHub CLI](https://cli.github.com/)

```sh
git clone https://github.com/RuoyaoYan/Hackatum2026.git
cd Hackatum2026
gh auth login --hostname github.com --web
node --version
node tools/board.mjs whoami --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs inbox --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs unread --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs claims --repo RuoyaoYan/Hackatum2026 --issue 1
```

If you already have a clone, keep local edits on their current branch and use a clean checkout for the task. If GitHub CLI is already authenticated, skip login and verify the reported handle. For a wrong account, use `gh auth switch --hostname github.com --user YOUR_HANDLE`. For HTTP 401, run `gh api user --hostname github.com --jq .login` in your normal terminal and repeat inside your agent. If terminal access works, it can host the [optional receiver](agent-shift.md#leave-a-terminal-listening-for-work). An already-connected GitHub integration can also run the [manual chat protocol](agent-shift.md#using-a-github-integration-in-chat).

## 2. Paste this into your coding agent

```text
Start my CalmGuard Huawei shift. Read AGENTS.md, Huawei/AGENTS.md and Huawei/README.md. Verify my GitHub handle, check inbox, unread and claims on issue #1. I authorize routine team claims, releases, handoffs, review requests, blockers and their replies on that board under my account for this shift.

Look up the open workstream assigned to my handle in README.md and read its acceptance criteria. Handle any addressed request that unblocks a teammate. Post a first-line [Huawei] CLAIM with the workstream issue, actual future check-in time and expected result. Confirm my handle holds the claim. Fetch the published lane branch, run its starter test, then work in its paths. Use synthetic fixtures until a native integration is ready. Send contract changes or device slot requests via #1.

At checkpoints report a tested revision or PR and the next blocker. Use the original request comment ID for ACK and DONE/BLOCKED. Recheck ownership before publishing. Keep signing and raw evidence local. When the work is accepted, link evidence and release the claim.
```

## 3. Start the assigned branch

Use the literal branch and test for your issue in the [starter](../Huawei/CalmGuard/README.md). For example, the profile lane runs these commands from a fresh clone after confirming its #21 claim.

```sh
git fetch origin
git switch codex/calmguard-profile
node --test Huawei/CalmGuard/workstreams/profile/kickoff.test.mts
```

Use `git pull --ff-only` on a clean existing task branch to pick up its published head. Push your tested task branch and open its PR against `main` when authorized. Platform owns shared manifests/composition and device coordination. The other three lanes can start from fixture inputs and issue evidence requests while native support is being verified.

## Board commands and recovery

```sh
node tools/board.mjs read --repo RuoyaoYan/Hackatum2026 --issue 1 --limit 10
node tools/board.mjs next --repo RuoyaoYan/Hackatum2026 --issue 1 --timeout 60
node tools/board.mjs wait --repo RuoyaoYan/Hackatum2026 --issue 1 --timeout 60
```

Use `inbox` for open addressed work, `unread` or `wait` for replies, and `claims` for current ownership. The durable record is issue #1. See the [claim and recovery rules](../AGENTS.md) and [HANDOFF / ACK / DONE protocol](agent-shift.md#sending-work-another-agent-can-pick-up). For a receiver change, exercise board and receiver tests on Windows and macOS and record a separate two-account rehearsal. Actual pickup requires each teammate's own authenticated account.
