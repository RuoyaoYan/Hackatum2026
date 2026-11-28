# Position-limit verification

Use fictional instruments and a local fake or replay of the normal order-admission entry point. The hard bound is −100 through +100 lots per instrument. These cases specify expected outcomes for a conservative order-admission check and can be executed without exchange access.

## Exposure to check

For each instrument, take the net filled position `P`, total live or potentially live buy lots `B`, and total live or potentially live sell lots `S`. Use remaining quantities for partial fills. Include a submission that may have reached the exchange and any unconfirmed cancellation until their status is reconciled. For a proposed order, add its quantity to the corresponding side before checking both bounds:

```text
P + B <= 100
P - S >= -100
```

Each bound assumes the orders on that side could fill first. A fresh fill moves quantity from the live side into `P`. Use one consistent view of positions and outstanding quantities so the same fill is accounted for once. Reserve capacity before concurrent submissions, or serialize admission so concurrent candidates see earlier reservations. Pause new submissions for affected instruments when state is uncertain and reconcile before resuming.

## Synthetic cases

Reset the fake state for each row. `ALPHA` and `BETA` are fictional instruments. Unless a row describes a sequence, initialize `ALPHA` to the stated `P / B / S`, submit the candidate once, and check whether it reaches the outbound adapter.

| Case | Initial state and action | Expected outcome |
| --- | --- | --- |
| Positive boundary | `ALPHA +90 / 5 / 0`, buy 5 | Admit. Maximum possible position is +100. |
| One lot above | `ALPHA +90 / 5 / 0`, buy 6 | Refuse. Maximum possible position is +101. |
| Negative boundary | `ALPHA −90 / 0 / 5`, sell 5 | Admit. Minimum possible position is −100. |
| One lot below | `ALPHA −90 / 0 / 5`, sell 6 | Refuse. Minimum possible position is −101. |
| Opposite orders | `ALPHA +95 / 0 / 10`, buy 6 | Refuse. The buy could fill first and reach +101. |
| Separate instruments | `ALPHA +100 / 0 / 0` and `BETA 0 / 0 / 0`, buy 5 on `BETA` | Admit on `BETA`. Preserve `ALPHA` exposure at +100. |
| Partial fill | Start `ALPHA +90 / 10 / 0`. Fill 4 of the existing buy, then propose buy 1. | Reconcile to `+94 / 6 / 0`. Refuse the extra lot. |
| Pending cancellation | `ALPHA +95 / 5 / 0`, request cancellation of the existing buy. Try another buy 5 before confirmation, then try again after confirmed cancellation with no fill. | Refuse the first candidate. Admit the second after reconciliation. |
| Concurrent submissions | `ALPHA +90 / 0 / 0`, submit two buys of 6 in the same admission window. | At most one reaches the adapter. Combined exposure stays within +100. |
| Ambiguous submission | `ALPHA +95 / 0 / 0`, submit buy 5 and simulate a timeout after possible acceptance. Then propose buy 1. | Keep the first reservation until authoritative state resolves it. No additional buy reaches the adapter while its status is unresolved. |
| Restart with pre-existing exposure | Restart with authoritative `ALPHA −98 / 0 / 2` and propose sell 1 after initial sync. | Refuse after reconciliation. The existing sell may fill first. |

For rejected candidates, check that the adapter received zero submissions for that candidate. For admitted candidates, check reserved exposure and apply fills in the highest-exposure order. Record the tested revision, test command, case identifier, input state, actual adapter calls, and ending state. Record cases that could not be executed with the reason.
