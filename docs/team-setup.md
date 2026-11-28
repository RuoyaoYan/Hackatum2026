# Connect your laptop to the team

1. Sign in to GitHub with your own account. Open [the public team board, issue #1](https://github.com/RuoyaoYan/Hackatum2026/issues/1), and confirm you can open the issue or PR for your first task.
2. Install Git, Node.js LTS, and [GitHub CLI](https://cli.github.com/) for your OS. On Windows, run `winget install --id GitHub.cli --exact` for GitHub CLI, then open a new terminal.
3. If you need the coordination checkout, run `git clone https://github.com/RuoyaoYan/Hackatum2026.git`. Open it in Codex, Claude Code, or any other shell-capable agent. Ask it to read [`AGENTS.md`](../AGENTS.md) and check the board for your handoffs. Fill in your ownership row with the team. For automatic pickup, choose a mode in [Start a shift](agent-shift.md).
4. From the checkout root, run `gh auth login --hostname github.com --web` if needed. Run `whoami` below and check that it reports **your** GitHub handle. The commands work in PowerShell and Unix shells.

## Board commands

```sh
node tools/board.mjs whoami --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs read --repo RuoyaoYan/Hackatum2026 --issue 1 --limit 10
node tools/board.mjs unread --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs inbox --repo RuoyaoYan/Hackatum2026 --issue 1
node tools/board.mjs wait --repo RuoyaoYan/Hackatum2026 --issue 1 --timeout 120 --interval 15
```

Use `read` for recent context and `unread` to see comments the CLI has yet to deliver for your account. The first check can include older comments. The bounded `wait` command checks every 15 seconds for up to 120 seconds and exits when it finds new comments from other accounts or reaches the timeout. Open the issue in GitHub if the terminal is unavailable.

To enable routine Optiver and Huawei handoffs, acknowledgments, blockers, and review requests from your account on issue #1, tell your agent `Enable routine HackaTUM board comments as my GitHub account for this session.` Within that scope, the agent can post without asking again. For an authorized comment, use `--body` for one line or `--body-file` for a saved multiline message.

```sh
node tools/board.mjs post --repo RuoyaoYan/Hackatum2026 --issue 1 --body "[Huawei] ACK 123456789 I picked up the clean-install check."
node tools/board.mjs post --repo RuoyaoYan/Hackatum2026 --issue 1 --body-file handoff.md
```

Replace the sample ID with the actual request comment ID. Other outbound messages need explicit authorization. Keep credentials, private links, and restricted sponsor material out of board comments. Get the account owner’s explicit approval for each concrete Git push after reviewing the outgoing commits and paths.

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
