# Optiver operating runbook

The sponsor reset is scheduled for after **10:00 CET on Sunday, November 29**. Use the sponsor's reset confirmation and timing for the **30-minute run**. The team designates a human operator and backup before the run. Both are unassigned. Record public readiness in [issue #2](https://github.com/RuoyaoYan/Hackatum2026/issues/2) and route handoff requests through [issue #1](https://github.com/RuoyaoYan/Hackatum2026/issues/1).

## Prepare in the sponsor workspace

1. Record the operator and backup, tested revision, intended environment, supported setup, exact start and stop commands, and how to recognize a healthy process. Include the sponsor contact and clock source used for official timing. Keep credentials in the designated local credential store.
2. Rehearse in the authorized test environment. Confirm both people can open the instructions and evidence. Record the environment, start and stop outcomes, and how to read positions and outstanding orders. Save the [position-limit verification](risk-cases.md) result alongside the rehearsal.
3. Agree on a private channel for the reset confirmation, operational issues, and explicit handover. Before the reset, confirm the operator and backup can identify any existing process and outstanding orders associated with the team.

## Start, monitor, and stop

1. The operator waits for the sponsor-confirmed reset and checks the intended environment, authoritative positions and outstanding orders, and that no existing instance can submit orders. Resolve any discrepancy before starting.
2. The operator starts one instance using the rehearsed entry point. Record the sponsor's official start time and the actual process start time. Confirm process health and current position and order data.
3. Monitor net and potential position per instrument. If the feed is stale, an order result is uncertain, or a limit check fails, disable new submissions and follow the rehearsed stop or recovery procedure. Verify cancellations and reconcile positions and outstanding orders using authoritative state. Escalate to the sponsor if that state is unavailable.
4. At the official end, apply the rehearsed stop procedure and the sponsor's end-of-run instructions. Verify that submissions have stopped and record the ending positions, outstanding orders, and any unresolved incident.

## Transfer control and record results

The backup takes over only through explicit coordination. Confirm which human has control, whether the previous instance can still submit, and the authoritative position and order state before the backup starts or resumes anything. If control or exchange state remains unclear, keep submissions paused and escalate through the sponsor's procedure.

Keep timestamps, revision, initial and ending exposure, risk observations, and any measured P&L in the sponsor workspace. Note how each metric was measured and which run produced it. Share figures, screenshots, and recordings only after the team confirms they are cleared for publication.
