---
title: 'Device operations'
description: 'Execute point writes, named actions and OPC UA Methods on an active revision. Check field feedback and resolve outstanding operations.'
---

# Device operations

**Maintenance → Device operations** sends actual instructions to an installed device. For source files, directory browsing or passive observation, open [Device commissioning](../southward/commissioning.md). Discovery of an in-service device uses existing communication only.

## Identify the equipment

1. Select the channel and device. Check that the desired revision is active and the association is available.
2. Have an authorized engineer verify the physical identity and access route. Bind different routes to the same equipment only when independent records support that decision. A shared label, address or value cannot establish identity.
3. Check the business target and the physical write location. A point may have distinct read and write bindings. Verify each command, its parameters and its scope. Subscribing to data grants no control rights. Grant access to each authorized application explicitly.
4. Verify any feedback rule. Check the observed point, expected value, stability period, tolerance and timeout. Revisit stale permissions and rules after changing an address, external identifier, type, unit, transformation or limit.

Resolve authorization or occupancy errors before proceeding. An alternate route, alias or reconnection cannot be used to bypass an outstanding operation.

## Confirm a single operation

| Operation | What to check |
| --- | --- |
| Point write | Supply one business value. Check the write type, allowed limits and inverse conversion. Both `false` and `0` are explicit values. |
| Named action | Follow the parameter declarations. Check required fields, defaults and the driver's command mode. |
| OPC UA Method | Check the owning object, Method node, positional arguments, dimensions, data type definitions and effect scope. A zero-input Method needs no placeholder. Optional inputs may be omitted only from the end. |

Use exact decimal text for wide integers. Quote 64-bit integers inside structured JSON. A matrix requires `dimensions` and `values`. An empty string `""` differs from `null`.

Review the target and inputs before selecting **Confirm execution**. The gateway checks the selected OPC UA object, Method signature and user permissions immediately before invoking the Method. If the declaration, parameter order or access has changed, review the binding in Device commissioning first.

## Interpret the evidence

| Status | Meaning |
| --- | --- |
| Request accepted | Keep the operation ID and business request identity. Follow dispatch, response and final status. |
| Protocol complete or partially complete | Inspect individual results, diagnostics and Method outputs. Some items may fail independently. |
| Already met | The target was satisfied before dispatch. There is no evidence of a change caused by this operation. |
| Target observed | Fresh production samples met the rule during its window. Other factors may have changed the equipment. |
| Incomplete evidence or unknown result | Preserve the original record and outstanding claim. Check field records and the physical equipment. A matching value or a reconnect cannot prove what happened. |

## Recover a missing response

- Look up the operation by ID or the original business request identity. A lookup does not dispatch a control. For a deliberate retry of the same request, preserve its identity, inputs and revision. A different intention requires a new confirmation.
- If the Session ends, the result of an [OPC UA Call](https://reference.opcfoundation.org/specs/OPC-10000-4/5.12.2.1) may be lost. A timeout does not establish that the command failed to execute. Startup must never replay it.
- Before requesting cancellation, verify the original target and fingerprint and state a reason. A selection needs a correlated cancellation response on its original association. Cancellation cannot undo an Operate already sent. Check the result and the outstanding selection separately.
- If the protocol cannot resolve an uncertain operation, an authorized operator can record the field evidence and release the claim. The original uncertain result remains in history.

If the equipment has reached the intended state but a downstream system lacks confirmation, inspect that application's delivery evidence in Device commissioning. A verification request does not resend the control.
