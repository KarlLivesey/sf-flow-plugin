# summary

List the Flows that run in system context.

# description

Read each Flow's stored run mode and report the context it implies. By default the command lists Flows that run in system context, where a Flow can read and change records the running user cannot. Record-triggered, schedule-triggered and platform event-triggered Flows run in system context without sharing unless they set a mode. Any other Flow without a mode is reported as launch-dependent, because its context comes from whatever launches it. A Flow started by a caller in system context can inherit that access.

# flags.context.summary

Context to list. Repeat to list several. Defaults to both system contexts and any unrecognised mode.

# flags.explicit-only.summary

List only Flows that set a run mode, leaving out those that use the Salesforce default.

# flags.fail-on-match.summary

Return exit status 1 if any Flows are listed and keep the full report.

# examples

- List active Flows that run in system context:

  <%= config.bin %> <%= command.id %> --target-org MySandbox

- List only Flows where someone chose system context without sharing:

  <%= config.bin %> <%= command.id %> --context system-without-sharing --explicit-only

- Fail a pull request that contains one, without an org:

  <%= config.bin %> <%= command.id %> --source-dir force-app/main/default/flows --context system-without-sharing --explicit-only --fail-on-match

# info.title

Run modes: %s of %s Flows listed
