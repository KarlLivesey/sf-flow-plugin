# summary

List every Flow affected by changing a field or Apex class.

# description

Find Flows whose metadata refers to a field or Apex class, then every parent Flow that calls one of them, directly or through other Flows. References are "confirmed" when the metadata identifies the object, and "possible" when it cannot, such as a field reached through a relationship. References built at run time and whole records passed to Apex cannot be detected. Parents are found among the Flows scanned, so the whole org or directory is always read.

# flags.field.summary

Field to look for, written as Object.Field.

# flags.apex-class.summary

Apex class to look for. Include the namespace for a packaged class.

# flags.source-dir.summary

Read Flow XML files recursively from a local directory instead of an org.

# flags.fail-on-match.summary

Return exit status 1 if any Flows are affected and keep the full report.

# examples

- List active Flows affected by a field:

  <%= config.bin %> <%= command.id %> --field Account.Status\_\_c --target-org MySandbox

- Check local source for an Apex class before deleting it:

  <%= config.bin %> <%= command.id %> --apex-class OrderAction --source-dir force-app/main/default/flows --fail-on-match

# info.title

%s: %s direct and %s parent Flows affected, from %s scanned
