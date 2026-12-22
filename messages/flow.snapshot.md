# summary

Export selected Flow versions with a reviewable snapshot manifest.

# description

Select repeatable API names or all definitions, optionally within a namespace. Versions default to latest. XML retains its source status for faithful comparison: it is not a Draft deployment bundle and does not include dependencies. Snapshot reads are not an atomic org-wide transaction. Any missing selected version fails the snapshot unless --skip-inactive leaves out Flows that have no active version; existing files are never overwritten.

# examples

- sf flow snapshot --api-name My_Flow --output-dir snapshots/review
- sf flow snapshot --flow-version active --skip-inactive --output-dir snapshots/before-release

# flags.output-dir.summary

Destination for snapshot.json and Flow XML; existing files are never overwritten.

# flags.skip-inactive.summary

Leave out Flows with no active version instead of failing. Requires --flow-version active. The manifest lists them.

# errors.skip-inactive

--skip-inactive only applies to --flow-version active.

# info.inactive

Flows left out because no version is active: %s. They are listed in inactiveFlows in snapshot.json.
