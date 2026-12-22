# summary

Reactivate the Flow versions that a snapshot recorded as active.

# description

Return Flows to the versions that were active when a snapshot was taken. Every selected Flow is checked before any is changed: the snapshot must come from the same org, it must have recorded the version as active, and that version must still exist with the same metadata. Each activation is verified afterwards. Take the snapshot before a release with "sf flow snapshot --flow-version active". Rolling back several Flows is not a single transaction; if one fails, the error lists those already rolled back.

# flags.snapshot.summary

Path to the saved snapshot.json manifest.

# flags.api-name.summary

API name of a captured Flow to roll back. Repeat to select several.

# flags.all.summary

Roll back every Flow that the snapshot recorded as active.

# flags.deactivate-new.summary

Also turn off Flows that are active now but were not when the snapshot was taken, whoever activated them. Requires a snapshot of every active Flow. Check the list with --dry-run first.

# flags.if-active-version.summary

Roll back only if this version is active now. Applies to a single Flow.

# flags.dry-run.summary

Check and report the rollback without changing Salesforce.

# examples

- Check a rollback without changing anything:

  <%= config.bin %> <%= command.id %> --snapshot snapshots/before-release/snapshot.json --api-name Order_Processing --target-org MySandbox --dry-run

- Roll back every captured Flow:

  <%= config.bin %> <%= command.id %> --snapshot snapshots/before-release/snapshot.json --all --target-org MySandbox

- Also preview turning off Flows activated since the snapshot:

  <%= config.bin %> <%= command.id %> --snapshot snapshots/before-release/snapshot.json --all --deactivate-new --target-org MySandbox --dry-run

# info.title

Flow rollback

# info.dry-run

Flow rollback (dry run, nothing changed)

# info.reactivated

Reactivated and verified

# info.planned

Would reactivate

# info.deactivated

Deactivated and verified

# info.planned-deactivation

Would deactivate

# info.unchanged

Already active

# warnings.skipped

Left alone because the snapshot did not record them as active: %s
