# Start here · four teammates, two projects

All four of us work on either project. A task issue says what to deliver. A temporary claim tells everyone who is editing it. A tagged request asks one teammate to help, even if they are working on the other track.

## 1. Connect your laptop

1. Sign in to GitHub with your own account. Open [the public team board, issue #1](https://github.com/RuoyaoYan/Hackatum2026/issues/1), and confirm you can open the issue or PR for your first task.
2. Install [Node.js 24 LTS](https://nodejs.org/en/download), Git and [GitHub CLI](https://cli.github.com/) if missing. **Windows (Georgi and the other Windows teammate):** use PowerShell; install Git with `winget install --id Git.Git --exact` and GitHub CLI with `winget install --id GitHub.cli --exact`, then reopen PowerShell. **Both Macs:** use Terminal; `git --version` can prompt to install Apple's command-line tools. For GitHub CLI use `brew install gh` if Homebrew is available, or the macOS download on the GitHub CLI page. The remaining steps are identical.
3. If you need the coordination checkout, run `git clone https://github.com/RuoyaoYan/Hackatum2026.git`. Open it in Codex, Claude Code, or any other shell-capable agent. If you already cloned the repo, update a clean main branch with `git pull --ff-only`. After cloning, run `cd Hackatum2026` in that terminal. Use the same startup prompt below for all four teammates.
4. From the checkout root, run `gh auth login --hostname github.com --web` if needed. Run `node tools/board.mjs whoami --repo RuoyaoYan/Hackatum2026 --issue 1` and check that it reports **your** GitHub handle. If the CLI selected another saved account, use `gh auth switch --hostname github.com --user YOUR_GITHUB_HANDLE` and repeat the check. If you want Codex to pick up work while your chat is idle, use [the optional terminal receiver](agent-shift.md#leave-a-terminal-listening-for-work) in its own checkout. End the chat shift before starting the receiver; stop the receiver before resuming pickup in chat.

**If sign-in opens a browser but the board reports HTTP 401**, open PowerShell on Windows or Terminal on macOS under your own user account. From the repo run:

```sh
gh auth login --hostname github.com --web
gh api user --hostname github.com --jq .login
node tools/board.mjs inbox --repo RuoyaoYan/Hackatum2026 --issue 1
```

Your handle and an inbox result (even an empty inbox) confirm access from that terminal. Repeat the identity and inbox checks inside your coding agent. If only the terminal succeeds, use it for board commands or [run the Codex receiver there](agent-shift.md#leave-a-terminal-listening-for-work). The receiver handles GitHub access for its local jobs. Keep sign-in credentials in your own account's credential store.

**Already using a GitHub integration in your agent?** If the shell login fails, an integration that can identify your signed-in GitHub user, read issue comments and post as that same user can run a shift in an open chat. Follow the [GitHub integration steps](agent-shift.md#using-a-github-integration-in-chat). A person can also use the pinned issue in their browser for a manual handoff.

## 2. Paste this into your coding agent

```text
Start my HackaTUM shift at the repo root. Read AGENTS.md, verify my GitHub handle, and check inbox, unread and claims on board #1. If my shell cannot sign in, use my already-connected GitHub integration as described in docs/agent-shift.md if it supports this workflow. I enable routine task claims, releases, handoffs, blockers, review requests and their replies on that board under my account for this session.

Pick up an actionable request addressed to me; otherwise choose one unclaimed starter issue from README.md on either track. Read that track's README.md and AGENTS.md. Post a claim with a check-in time and confirm I hold it before editing. Use a separate task branch. Test the result and share evidence that another teammate can open.

Tag one teammate when help is needed. Acknowledge requests, report DONE or BLOCKED with the request comment ID, and watch for replies that unblock my work. Recheck my claim after interruptions and before publishing. Release it when finished. While my shift is open, alternate bounded waits and unread checks when idle. Ask me if access or a human decision is needed.
```

## 3. Choose a first task

| Project | Available starting points |
| --- | --- |
| [Huawei](../Huawei/README.md) | [Check SDK and emulator access (#4)](https://github.com/RuoyaoYan/Hackatum2026/issues/4) · [Shortlist a demo journey (#5)](https://github.com/RuoyaoYan/Hackatum2026/issues/5) |
| [Optiver](../Optiver/README.md) | [Check synthetic position limits (#6)](https://github.com/RuoyaoYan/Hackatum2026/issues/6) · [Rehearse the reset on paper (#7)](https://github.com/RuoyaoYan/Hackatum2026/issues/7) |

For example, post `[Optiver] CLAIM #6 Verify exposure with resting orders; next update 13:00 CET` using your actual check-in time. Check `claims` before starting. Any of the other three can review the result. For help, use the [HANDOFF and REVIEW examples](agent-shift.md#sending-work-another-agent-can-pick-up). No permanent roles or agent plugins are required.

<details>
<summary>Board commands, two-laptop check and optional verification skills</summary>

## Board commands

```sh
node tools/board.mjs whoami --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs read --repo RuoyaoYan/Hackatum2026 --issue 1 --limit 10
node tools/board.mjs unread --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs inbox --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs claims --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs wait --repo RuoyaoYan/Hackatum2026 --issue 1 --timeout 120 --interval 15
```

Use `read` for recent context and `unread` to see comments the CLI has yet to deliver for your account. The first check can include older comments. The bounded `wait` command checks every 15 seconds for up to 120 seconds and exits when it finds new comments from other accounts or reaches the timeout. Open the issue in GitHub if the terminal is unavailable.

To enable routine Optiver and Huawei handoffs, acknowledgments, blockers, and review requests from your account on issue #1, tell your agent `Enable routine HackaTUM board comments as my GitHub account for this session.` Within that scope, the agent can post without asking again. For an authorized comment, use `--body` for one line or `--body-file` for a saved multiline message.

```sh
node tools/board.mjs post --repo RuoyaoYan/Hackatum2026 --issue 1 --body "[Huawei] ACK 123456789 I picked up the clean-install check."
node tools/board.mjs post --repo RuoyaoYan/Hackatum2026 --issue 1 --body-file handoff.md
```

Replace the sample ID with the actual request comment ID. Other outbound messages need explicit authorization. Keep credentials, private links, and restricted sponsor material out of board comments. Review the outgoing commits and paths before pushing.

## Try a handoff

Use two laptops and accounts. Agree on a recipient and an accessible work item before sending real comments. The recipient starts a fresh session, finds the request and acknowledges it. The other two teammates can read the exchange and open the same reference.

Use the [request and status examples](agent-shift.md#sending-work-another-agent-can-pick-up). Send one actual request to the agreed recipient. Confirm that the other two accounts see it in board history and have no corresponding inbox item. Restart the recipient after ACK. The request should still appear as acknowledged. Complete the check and post DONE with the same ID; the request should leave the inbox.

## Optional Codex verification skills

For changes to the board or receiver itself, run `node --test tools/board.test.mjs tools/receiver.test.mjs` from the checkout root. The tests simulate all four accounts offline. Repeat the two-laptop rehearsal after changing delivery, acknowledgment or recovery behavior.

If your agent uses Codex, check whether `$create-verification-skill` and `$maintain-verification-skill` are available. The reviewed Codex copies on the setup laptop include their MIT notices. For the same behavior, obtain those two folders from the setup teammate, stage them outside any skills directory, run `skillspector scan <staged-folder> --no-llm` on each, and review the complete files before copying the approved folders into your Codex skills directory. Use a new chat to check discovery. The [pinned pstack source](https://github.com/cursor/plugins/tree/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills) is the reference for the upstream instructions. The local adaptations use Codex paths and invocation syntax.

| When | What to ask Codex |
| --- | --- |
| A teammate can run the first end-to-end feature | `$create-verification-skill` — identify the actual entry point, map 3–5 user journeys, and exercise one with saved evidence. |
| A PR changes a mapped journey | Invoke the generated project skill, `$verify-<app>`, for that journey. Replace the placeholder with its generated name. Attach shareable evidence to the relevant work item. |
| Interfaces, setup, or expected behavior change, or the demo is approaching | `$maintain-verification-skill` — check the map against source, drive each mapped feature, correct outdated verification instructions, and report product failures or missing access. |

Keep verification inside the project workspace authorized for that sponsor. Keep raw logs or recordings there unless approved for sharing.

</details>
