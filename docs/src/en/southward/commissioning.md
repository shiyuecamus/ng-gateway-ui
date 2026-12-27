---
title: 'Device commissioning'
description: 'Start with a new or existing channel, review sources, select points and actions, and verify the installed configuration.'
---

# Device commissioning

Open **Southward → Device commissioning**, or use the channel or device menu to select its current scope. Keep routine edits in the management pages. Use the workspace to compare sources, add points, define write targets or restore an earlier revision.

## Choose a starting point

| Installed equipment | First steps | Before confirming |
| --- | --- | --- |
| No channel or device | Select a new channel and protocol. Import a project first or enter the connection and device manually. A temporary connection is available for approved isolated targets. | Check the endpoint, device identity, driver, security settings and activation state. |
| Channel without devices | Select the channel and leave the device selection open. Use engineering information or existing traffic to add a device. | Match the native station identity to the correct device. |
| Existing device | Select its channel and device, then observe existing traffic or import a project. Compare candidates with installed data. | Review additions, changes, unseen items, conflicts, actions, subscriptions and feedback. |

You can prepare offline material before installing the driver. Install the matching driver before publication. A temporary connection is closed separately. Only a confirmed channel activation starts production acquisition.

### Continue safely

Select **Start setup**. Completed steps are saved without requiring a separate name. Return through **Unfinished setup** before the displayed deadline, or explicitly discard work that is no longer needed. Even an older setup outside the recent list can be resumed by paging. Reloading never starts a connection, observation, verification read or control, and never submits a pending confirmation.

Quick management edits and workbook imports use the original channel revisions. If someone changed the channel, reopen the current state and review the differences. A move must include both source and destination. If a response is lost, look up the original change first. Retry only after the gateway reports no record and you have checked the saved intent. A retry uses the original change ID.

## Choose a source

**Isolated commissioning** is for equipment that has yet to enter service and is physically isolated for authorized requests. A new gateway can perform this work on the isolated network. Use a temporary connection on demand and wait for it to close. The gateway checks the approved target scope. Changing gateways, disabling a local channel or typing an address does not establish isolation.

**In-service equipment** permits observation of existing communications and offline projects. Start a bounded observation window explicitly. A quiet station may send no updates. Check the scope, interval and gaps before drawing conclusions. Keep installed points that were absent during the window.

| Protocol | Suggested workflow | Limits of the evidence |
| --- | --- | --- |
| IEC 60870-5-104 | Verify the common address from the station list. Interrogate that station only when isolated. Observe existing monitoring traffic in service. | A general interrogation may omit spontaneous-only points. A status IOA cannot establish a command address. |
| IEC 61850 | Select the IED, access point and logical device from SCL. Verify functional constraints, data set order, reports or GOOSE. Compare with the isolated MMS directory where available. | A name cannot establish the CDC or control model. Reading RCB attributes confers no ownership. |
| OPC UA | Verify the server and secure endpoint in isolation, then browse objects, variables and Methods. See [Security](./opcua/security.md). | Names may repeat under different objects. A visible Method may be unavailable to the current user. |

Only these three protocols appear in the workspace. Use the corresponding driver and channel pages for other protocols.

## Review and publish

1. Select the source and device. For workbooks, download the protocol template and enter literal values. If a source exceeds a limit, split it by device or engineering group and check each import.
2. Compare before selecting. Filters, selections across pages and exclusions apply to the chosen source and scope. To add two new points to a channel with 500 installed points, confirm two additions, all 500 retained and no removals.
3. Treat a new address as a separate candidate. Associate it with an existing business identity only after checking independent engineering records. Recheck the key, name, units, scaling, write binding, grants and feedback.
4. A point may have separate read and write bindings. Use the actions view for named commands and OPC UA Methods. Grant control explicitly to each eligible application. A data subscription alone grants no control rights.
5. Review the impact. You can confirm trusted read-only declarations without an observed sample. Resolve overlapping edits field by field and refresh the preview. Acknowledge each listed reconnect. Save the channel disabled if operation must wait.

## Verify and restore

Compare desired and applied revisions. Then check the first observation, qualified observations and each downstream destination. An unavailable downstream reader leaves verification open without blocking activation. Broker acknowledgement, target readback and customer processing are different stages. A recheck preserves the earlier window.

If activation fails, inspect the active revision and cause before retrying or correcting it. To restore an earlier configuration, select an existing channel without a device and open its version history. Review the reverse changes, then confirm a new revision. This does not replay commands or reinstate control grants. For physical operations, use [Device operations](../ops/device-operations.md).

## When capacity is low

**Setup and verification capacity** shows installation usage and the current account's availability. Refresh after cancelling or completing work. Committed history, evidence for outstanding operations and verification originals continue to occupy storage.

- Resume or discard unfinished setup. Cancel an unsubmitted review in its original window to free its allocation immediately. Abandoned previews expire automatically. If submission may already have begun, look up the original change.
- For an oversized file, prepare separate device or business groups for independent review. Resolve the cause of a refusal before resubmitting an indivisible change. Keep each physical device under its real identity.
- If original files, history or evidence approach their limits, check the relevant quota and free disk space. Reclamation releases eligible temporary data or storage saved by lossless compression. If a new verification cannot start, check actual activation, retain the gap and request another window after capacity is restored.

### Preserve and recover an installation

1. Record applied versions, change IDs, pending operations and occupied targets. Stop new operations and shut the gateway down under the site's approved procedure. Ensure a single owner of acquisition and control.
2. Preserve the matching software, UI, drivers, plugins, settings, database and identity directory, original documents, persistent delivery queues, certificates and managed credential references in a protected, consistent snapshot. Copying a live database file alone can lose committed transactions in the [SQLite WAL](https://www.sqlite.org/wal.html).
3. In an isolated environment, verify the inventory, digests and software identity. Check a copy with [SQLite integrity and foreign key checks](https://www.sqlite.org/pragma.html#pragma_integrity_check). Require `ok` from `integrity_check` and no rows from `foreign_key_check`. Confirm critical originals and unresolved operations.
4. Provision sufficient disk space before changing the relevant limit. Configuration and history use `general.commissioning.max_source_bytes`, evidence uses `general.commissioning.max_evidence_bytes`, and original files use `general.engineering.max_assets` and `general.engineering.max_asset_bytes`.
5. Restore a matching installation using the same format. Keep the accounting rows intact and never use `--init-empty` for recovery. Check versions, resource use, source files, delivery scope, occupied targets and first observations. Restore control authority only after verifying the field state.
