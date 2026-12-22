# summary

Delete paused or failed Flow interviews.

# description

An interview is one saved run of a Flow. Deleting a paused interview abandons that run: the steps after the pause never happen, and this command cannot bring it back. Deleting the interviews on an old version lets you delete the version itself.

The command only plans the deletion unless you add "--no-dry-run". Interviews on the active version are left alone unless you name that version with "--flow-version", and running interviews are left alone unless you add "--status Running". Interviews named with "--interview-id" are always included. Deleting interviews needs the "Manage Flow" permission.

# flags.api-name.summary

API name of the Flow whose interviews to delete.

# flags.interview-id.summary

ID of an interview to delete. Repeat the flag to delete several.

# flags.flow-version.summary

Flow version whose interviews to delete. Repeat the flag for several versions. Without it, every version except the active one is included.

# flags.older-than.summary

Delete only interviews that last changed more than this many days ago.

# flags.dry-run.summary

Plan without deleting interviews. Enabled by default; use `--no-dry-run` to delete.

# examples

- Preview deleting the interviews on every inactive version of a Flow:

  <%= config.bin %> <%= command.id %> --api-name Order_Processing

- Delete the failed interviews on version 4:

  <%= config.bin %> <%= command.id %> --api-name Order_Processing --flow-version 4 --status Error --no-dry-run

- Delete one interview by its ID:

  <%= config.bin %> <%= command.id %> --interview-id 0Fo000000000001AAA --no-dry-run

# info.none

No Flow interviews to delete.

# info.dry-run

Dry run: %s interviews would be deleted. Add --no-dry-run to delete them.

# info.deleted

Deleted %s of %s interviews and confirmed that they are gone.

# info.already-gone

%s interviews had already finished or been deleted.

# warnings.active

Left %s interviews on the active version alone. Name the version with --flow-version to include them.

# warnings.running

Left %s running interviews alone. Add --status Running to include them.

# warnings.failed

Interview %s was not deleted: %s
