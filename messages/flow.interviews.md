# summary

Show which Flow versions still have paused or failed interviews.

# description

An interview is one saved run of a Flow. Salesforce refuses to delete a Flow version while any interview remains on it, so use this command before "sf flow prune" or "sf flow delete-version". It lists every Flow unless you name some with "--api-name". Only interviews that your user can see are counted, so run it as a user who can see everyone's interviews.

# flags.flow-version.summary

Flow version to inspect. Needs exactly one "--api-name". Repeat the flag to inspect several versions.

# flags.older-than.summary

Show only interviews that last changed more than this many days ago.

# flags.details.summary

Also list each interview with its ID, the element it stopped at, its pause reason and its owner.

# examples

- Show every Flow version in the default org that has interviews:

  <%= config.bin %> <%= command.id %>

- List each paused interview for one Flow:

  <%= config.bin %> <%= command.id %> --api-name Order_Processing --status Paused --details

- Find interviews that failed more than 90 days ago:

  <%= config.bin %> <%= command.id %> --status Error --older-than 90

# info.title

%s interviews on %s Flow versions

# info.none

No Flow interviews matched.
