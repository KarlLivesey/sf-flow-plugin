# summary

Show which record-triggered Flows run on an object, and in what order.

# description

Group record-triggered Flows by object, event and whether they run before or after the save, then list each group in the order Salesforce runs it. Trigger order values from 1 to 1000 run first, then Flows without a value, then values from 1001 to 2000. Flows that share a value run in API name order. When several Flows in a group have no value, Salesforce runs them by activation date, which Flow metadata does not store, so their position is shown as unknown. The report covers Flows only, not Apex triggers, processes or other automation on the object, and does not evaluate entry conditions.

# flags.object.summary

API name of an object to show. Repeat to show several. Defaults to every object.

# flags.event.summary

Record event to show. Repeat to show several. Defaults to all events.

# flags.fail-on-unordered.summary

Return exit status 1 if any group has two or more Flows without a trigger order, and keep the full report.

# examples

- Show the order of active Flows on Account:

  <%= config.bin %> <%= command.id %> --object Account --target-org MySandbox

- Show only what runs when an Account is created:

  <%= config.bin %> <%= command.id %> --object Account --event create --target-org MySandbox

- Fail a pull request that leaves the order undecided, without an org:

  <%= config.bin %> <%= command.id %> --source-dir force-app/main/default/flows --fail-on-unordered

# info.title

Trigger order: %s record-triggered Flows of %s read

# info.trigger-order

Trigger order

# info.api-name

API name (shared value)

# info.activation-date

Activation date (no value)

# info.later-paths

Not in this order (runs later)

# warnings.unordered

Groups with two or more Flows that have no trigger order: %s. Set a trigger order on those Flows to control which runs first.

# warnings.unrecognised

Left out because the object or event could not be read: %s.
